/**
 * The AutoApply desktop app. Starts the local service (database + web server + job pull,
 * scripts/autoapply.ts --service), shows the UI in a native window, and hosts job sites as
 * tabs inside that same window. Closing the window stops everything.
 *
 * Job sites run in their own sandboxed session ("persist:apply") with no access to the app.
 * The form filler (scripts/apply.ts) finds their tabs through a random local debugging port.
 */
const { app, BrowserWindow, WebContentsView, Menu, clipboard, dialog, ipcMain, session, shell } = require('electron');
const { collectJobs } = require('./collect.cjs');
const { addressFor, searchFor, zoomStep } = require('./browser.cjs');
const { spawn } = require('node:child_process');
const { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync, createWriteStream } = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const DATA_DIR = path.join(ROOT, '.app-window', 'desktop');
const ARTIFACTS = path.join(ROOT, '.apply-artifacts');
const STATE_FILE = path.join(DATA_DIR, 'window.json');
/** Chromium writes its port here, and would again if you open AutoApply a second time. Ours is a copy that stays put. */
const CHROMIUM_PORT = path.join(DATA_DIR, 'DevToolsActivePort');
const CDP_FILE = path.join(DATA_DIR, 'filler-port');
/** One small file per "Fill this page": which tab the form filler should use (scripts/apply.ts). */
const FILL_DIR = path.join(DATA_DIR, 'fill');
const OFFSCREEN = -20000;
const TITLE_BAR = { color: '#181818', symbolColor: '#cccccc', height: 35 };

mkdirSync(DATA_DIR, { recursive: true });
mkdirSync(ARTIFACTS, { recursive: true });
app.setName('AutoApply');
app.setPath('userData', DATA_DIR);
app.setAppUserModelId('AutoApply.Desktop');
// Port 0 = a random one, on this computer only.
app.commandLine.appendSwitch('remote-debugging-port', '0');
// No video calls here (WebRTC). It would listen on the local network, which makes Windows Firewall
// ask about AutoApply, and it lets sites see this computer's local address.
app.commandLine.appendSwitch('disable-features', 'WebRtcHideLocalIpsWithMdns');
app.on('web-contents-created', (_e, wc) => wc.setWebRTCIPHandlingPolicy('disable_non_proxied_udp'));
// Job sites don't need to know which app this is.
app.userAgentFallback = app.userAgentFallback.replace(/\sautoapply\/\S+/i, '');

/** @type {BrowserWindow | null} */ let win = null;
/** @type {import('node:child_process').ChildProcess | null} */ let service = null;
let appOrigin = '';
let quitting = false;
let failure = '';

if (!app.requestSingleInstanceLock()) app.quit();
else {
    rmSync(CDP_FILE, { force: true });
    rmSync(CHROMIUM_PORT, { force: true });
    rmSync(FILL_DIR, { recursive: true, force: true });
    app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.show(); win.focus(); } });
    app.whenReady().then(start);
    app.on('window-all-closed', () => { if (!quitting) void quit(); });
}

function start() {
    Menu.setApplicationMenu(null);
    let saved = {};
    try { saved = JSON.parse(readFileSync(STATE_FILE, 'utf8')); } catch { /* first run */ }
    win = new BrowserWindow({
        width: 1440, height: 900, ...saved.bounds, minWidth: 980, minHeight: 600, show: false,
        backgroundColor: '#1f1f1f', title: 'AutoApply', icon: path.join(ROOT, 'public', 'autoapply.ico'),
        titleBarStyle: 'hidden', titleBarOverlay: TITLE_BAR,
        webPreferences: { preload: path.join(__dirname, 'preload.cjs'), sandbox: true, contextIsolation: true, spellcheck: true },
    });
    if (saved.maximized) win.maximize();
    win.once('ready-to-show', () => win.show());
    win.loadFile(path.join(__dirname, 'splash.html'));
    guard(win.webContents);
    editMenu(win.webContents);
    win.on('close', onClose);
    win.webContents.on('did-finish-load', () => { for (const id of [...tabs.keys()]) closeTab(id); });

    const jobs = session.fromPartition('persist:apply');
    // Sites may copy to the clipboard and go full screen when you click, and nothing else: no camera, location or notifications.
    const harmless = new Set(['clipboard-sanitized-write', 'fullscreen']);
    jobs.setPermissionRequestHandler((_wc, permission, done) => done(harmless.has(permission)));
    jobs.setPermissionCheckHandler((_wc, permission) => harmless.has(permission));
    jobs.on('will-download', (_e, item) => {
        // You choose where each file goes; canceling the box cancels the download.
        item.setSaveDialogOptions({ defaultPath: path.join(app.getPath('downloads'), item.getFilename()) });
        item.once('done', (_ev, state) => { if (state === 'completed') send('notice', { text: `Saved ${path.basename(item.getSavePath())}`, file: item.getSavePath() }); else if (state === 'interrupted') send('notice', { text: `${item.getFilename()} didn’t download.` }); });
    });
    // The side buttons on a mouse, wherever the pointer is.
    win.on('app-command', (e, command) => {
        const dir = command === 'browser-backward' ? 'back' : command === 'browser-forward' ? 'forward' : null;
        if (!dir) return;
        e.preventDefault();
        if (active) navigate(active, dir); else send('shortcut', { key: dir, shift: false });
    });
    void portReady().then(startService);
}

async function portReady() {
    for (let i = 0; i < 50; i++) {
        try { const port = readFileSync(CHROMIUM_PORT, 'utf8'); if (/^\d+/.test(port)) return writeFileSync(CDP_FILE, port); } catch { /* not yet */ }
        await new Promise(r => setTimeout(r, 100));
    }
}

// ---------------------------------------------------------------------------- service

function startService() {
    const log = createWriteStream(path.join(ARTIFACTS, 'desktop-console.log'), { flags: 'a' });
    service = spawn('node', ['--import', 'tsx', path.join(ROOT, 'scripts', 'autoapply.ts'), '--service'], {
        cwd: ROOT, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe', 'ipc'],
        env: { ...process.env, AUTOAPPLY_CDP_FILE: CDP_FILE },
    });
    service.stdout.pipe(log); service.stderr.pipe(log);
    service.on('message', m => {
        if (m.type === 'progress') splash(m.text);
        if (m.type === 'failed') { failure = m.text; splash(m.text, true); }
        if (m.type === 'ready') {
            appOrigin = new URL(m.url).origin;
            win?.loadURL(`${appOrigin}/today`).catch(err => splash(String(err.message), true));
        }
    });
    service.on('error', err => splash(`Couldn't start Node.js: ${err.message}`, true));
    service.on('exit', () => {
        service = null;
        if (quitting) return;
        if (appOrigin) win?.loadFile(path.join(__dirname, 'splash.html')).then(() => splash('AutoApply stopped unexpectedly. Close this window and open it again. Details are in .apply-artifacts\\autoapply.log', true));
        else splash(failure || 'AutoApply could not start. Details are in .apply-artifacts\\autoapply.log', true);
    });
}

function splash(text, failed = false) {
    win?.webContents.executeJavaScript(`window.setStatus && setStatus(${JSON.stringify(text)}, ${failed})`).catch(() => {});
}

function onClose(e) {
    if (quitting) return;
    e.preventDefault();
    const open = [...tabs.values()].filter(t => t.fill).length;
    if (open) {
        const choice = dialog.showMessageBoxSync(win, {
            type: 'question', buttons: ['Close AutoApply', 'Keep working'], defaultId: 1, cancelId: 1, title: 'AutoApply',
            message: open === 1 ? 'An application is still open.' : `${open} applications are still open.`,
            detail: 'Anything you typed in them that isn’t submitted will be lost. They stay listed under Applications.',
        });
        if (choice === 1) return;
    }
    void quit();
}

async function quit() {
    if (quitting) return;
    quitting = true;
    if (win && !win.isDestroyed()) {
        writeFileSync(STATE_FILE, JSON.stringify({ bounds: win.getNormalBounds(), maximized: win.isMaximized() }));
        win.hide();
    }
    if (service) {
        const gone = new Promise(r => service.once('exit', r));
        try { service.send('quit'); } catch { service.kill(); }
        await Promise.race([gone, new Promise(r => setTimeout(r, 15_000))]);
        service?.kill();
    }
    app.exit(0);
}

// ---------------------------------------------------------------------------- job tabs

/** @type {Map<string, { view: WebContentsView, fill: boolean }>} */
const tabs = new Map();
let active = null;
let area = { x: 0, y: 0, width: 900, height: 700 };
let linkCount = 0;

const isWeb = url => /^https?:\/\//i.test(url);
const markerFor = id => `about:blank#aa-job=${encodeURIComponent(id)}`;

function openTab(id, { url, fill }) {
    let tab = tabs.get(id);
    if (!tab) {
        if (tabs.size >= 40) return send('notice', { text: 'That’s a lot of tabs. Close a few first.' });
        const view = new WebContentsView({ webPreferences: { partition: 'persist:apply', sandbox: true, contextIsolation: true, nodeIntegration: false, backgroundThrottling: false, spellcheck: true } });
        tab = { view, fill: !!fill };
        tabs.set(id, tab);
        win.contentView.addChildView(view);
        view.setBackgroundColor('#ffffff');
        watchTab(id, view.webContents);
        layout();
    }
    tab.fill = !!fill;
    // The form filler looks for this address to know which tab belongs to which job.
    const target = fill ? markerFor(id) : url;
    return tab.view.webContents.loadURL(target).catch(() => {});
}

function watchTab(id, wc) {
    const report = () => {
        if (wc.isDestroyed()) return;
        const url = wc.getURL();
        send('tab', { id, url: url.startsWith('about:') ? '' : url, title: wc.getTitle(), loading: wc.isLoading(), back: wc.navigationHistory.canGoBack(), forward: wc.navigationHistory.canGoForward() });
    };
    for (const ev of ['did-start-loading', 'did-stop-loading', 'did-navigate', 'did-navigate-in-page', 'page-title-updated']) wc.on(ev, report);
    wc.on('did-fail-load', (_e, code, text, _url, main) => { if (main && code !== -3) send('tab', { id, error: text || `Error ${code}`, loading: false }); });
    wc.on('will-navigate', e => { if (!isWeb(e.url) && !e.url.startsWith('about:')) { e.preventDefault(); if (e.url.startsWith('mailto:')) void shell.openExternal(e.url); } });
    wc.setWindowOpenHandler(({ url, disposition }) => {
        if (!isWeb(url) && url !== 'about:blank' && url !== '') return { action: 'deny' };
        // Small sign-in popups need a real popup window; ordinary links become another tab here.
        if (disposition === 'new-window' || !isWeb(url)) {
            return { action: 'allow', overrideBrowserWindowOptions: { parent: win, autoHideMenuBar: true, icon: path.join(ROOT, 'public', 'autoapply.ico'), webPreferences: { partition: 'persist:apply', sandbox: true, contextIsolation: true, nodeIntegration: false } } };
        }
        openLink(url, { background: disposition === 'background-tab', from: id });
        return { action: 'deny' };
    });
    wc.on('before-input-event', (e, input) => {
        if (input.type !== 'keyDown') return;
        const key = input.key.toLowerCase();
        const done = fn => { e.preventDefault(); fn(); };
        if (input.alt && !input.control) { if (key === 'arrowleft') done(() => navigate(id, 'back')); else if (key === 'arrowright') done(() => navigate(id, 'forward')); return; }
        if (key === 'f5' || (input.control && key === 'r')) return done(() => navigate(id, 'reload'));
        if (!input.control || input.alt) return;
        if (key === '=' || key === '+') return done(() => navigate(id, 'zoom-in'));
        if (key === '-') return done(() => navigate(id, 'zoom-out'));
        if (key === '0') return done(() => navigate(id, 'zoom-reset'));
        if ((key === 't' && input.shift) || (['k', 'w', 'tab', 'b', 't', 'l', 'f'].includes(key) && !input.shift) || (key === 'tab')) { e.preventDefault(); win.webContents.focus(); send('shortcut', { key, shift: input.shift }); }
    });
    wc.on('found-in-page', (_e, r) => send('found', { id, at: r.activeMatchOrdinal, of: r.matches }));
    wc.on('context-menu', (_e, p) => pageMenu(id, wc, p));
}

/** Opens a link in a new tab here, next to the one it came from. */
function openLink(url, { background = false, from } = {}) {
    if (!isWeb(url)) return;
    const id = `link-${++linkCount}`;
    void openTab(id, { url, fill: false });
    send('tab-opened', { id, url, background, from });
}

function navigate(id, action, value) {
    const wc = tabs.get(id)?.view.webContents;
    if (!wc) return;
    if (action === 'back') wc.navigationHistory.goBack();
    else if (action === 'forward') wc.navigationHistory.goForward();
    else if (action === 'reload') wc.reload();
    else if (action === 'stop') wc.stop();
    else if (action === 'go') { const url = addressFor(value); if (url) { wc.loadURL(url).catch(() => {}); wc.focus(); } }
    else if (action === 'find') { if (value) wc.findInPage(String(value)); else wc.stopFindInPage('clearSelection'); }
    else if (action === 'find-next' && value) wc.findInPage(String(value), { findNext: false });
    else if (action === 'zoom-in' || action === 'zoom-out' || action === 'zoom-reset') {
        wc.setZoomFactor(zoomStep(wc.getZoomFactor(), action === 'zoom-in' ? 1 : action === 'zoom-out' ? -1 : 0));
        send('notice', { text: `Zoom ${Math.round(wc.getZoomFactor() * 100)}%` });
    }
}

/** The right-click menu on web pages. */
function pageMenu(id, wc, p) {
    const link = isWeb(p.linkURL) ? p.linkURL : '';
    const text = p.selectionText.trim();
    const groups = [];
    if (link) groups.push([
        { label: 'Open link in new tab', click: () => openLink(link, { background: true, from: id }) },
        { label: 'Open link in your browser', click: () => void shell.openExternal(link) },
        { label: 'Copy link', click: () => clipboard.writeText(link) },
    ]);
    if (p.mediaType === 'image' && isWeb(p.srcURL)) groups.push([
        { label: 'Open image in new tab', click: () => openLink(p.srcURL, { background: true, from: id }) },
        { label: 'Copy image', click: () => wc.copyImageAt(p.x, p.y) },
        { label: 'Save image as…', click: () => wc.downloadURL(p.srcURL) },
    ]);
    if (p.isEditable) groups.push(...editItems(wc, p));
    else if (text) groups.push([
        { role: 'copy' },
        { label: `Search the web for “${text.length > 30 ? `${text.slice(0, 30)}…` : text}”`, click: () => openLink(searchFor(text), { from: id }) },
    ]);
    if (!link && !text && p.mediaType === 'none') groups.push([
        { label: 'Back', accelerator: 'Alt+Left', enabled: wc.navigationHistory.canGoBack(), click: () => navigate(id, 'back') },
        { label: 'Forward', accelerator: 'Alt+Right', enabled: wc.navigationHistory.canGoForward(), click: () => navigate(id, 'forward') },
        { label: 'Reload', accelerator: 'Ctrl+R', click: () => navigate(id, 'reload') },
    ]);
    groups.push([
        { label: 'Fill in this page', click: () => send('page-action', { id, action: 'fill' }) },
        { label: 'Add this job to my list', click: () => send('page-action', { id, action: 'add' }) },
        { label: 'Copy page address', click: () => clipboard.writeText(wc.getURL()) },
        { label: 'Open page in your browser', click: () => { if (isWeb(wc.getURL())) void shell.openExternal(wc.getURL()); } },
    ]);
    popup(groups);
}

function popup(groups) {
    const items = groups.filter(g => g.length).flatMap((g, i) => (i ? [{ type: 'separator' }, ...g] : g));
    if (items.length) Menu.buildFromTemplate(items).popup({ window: win });
}

/** Inactive tabs sit outside the window rather than hidden: hidden pages pause, and forms still need to fill in there. */
function layout() {
    for (const [id, t] of tabs) t.view.setBounds(id === active ? area : { ...area, x: OFFSCREEN });
}

function closeTab(id) {
    const tab = tabs.get(id);
    if (!tab) return;
    tabs.delete(id);
    if (active === id) active = null;
    if (win && !win.isDestroyed()) win.contentView.removeChildView(tab.view);
    tab.view.webContents.close();
}

function send(channel, data) { if (win && !win.isDestroyed()) win.webContents.send(channel, data); }

/** Only the app's own page may use these. */
function handle(channel, fn) {
    ipcMain.handle(channel, (e, ...args) => {
        if (!appOrigin || e.sender !== win?.webContents || new URL(e.senderFrame.url).origin !== appOrigin) throw new Error('Not allowed');
        return fn(...args);
    });
}

handle('tabs:open', (id, opts) => {
    if (typeof id !== 'string' || !(opts?.fill || isWeb(String(opts?.url)))) throw new Error('Bad tab');
    void openTab(id, { url: String(opts.url ?? ''), fill: !!opts.fill });
});
handle('tabs:show', (id, rect) => {
    const was = active;
    active = typeof id === 'string' && tabs.has(id) ? id : null;
    if (rect) area = { x: Math.round(rect.x), y: Math.round(rect.y), width: Math.max(1, Math.round(rect.width)), height: Math.max(1, Math.round(rect.height)) };
    layout();
    if (active && active !== was) tabs.get(active).view.webContents.focus();
});
handle('tabs:close', id => closeTab(id));
handle('tabs:nav', (id, action, value) => {
    navigate(id, action, value);
});
/** Lets the form filler work on a tab as it stands. */
handle('tabs:fill', async (id, jobId) => {
    const wc = tabs.get(id)?.view.webContents;
    if (!wc || typeof jobId !== 'string' || !/^[\w-]{1,64}$/.test(jobId)) return false;
    const mine = !wc.debugger.isAttached();
    if (mine) wc.debugger.attach();
    try {
        const { targetInfo } = await wc.debugger.sendCommand('Target.getTargetInfo');
        mkdirSync(FILL_DIR, { recursive: true });
        writeFileSync(path.join(FILL_DIR, jobId), targetInfo.targetId);
    } finally { if (mine) wc.debugger.detach(); }
    return true;
});
/** What the page in a tab says, for adding jobs from it. Only when you ask, and only the page you have open. */
handle('tabs:read', async id => {
    const wc = tabs.get(id)?.view.webContents;
    if (!wc || !isWeb(wc.getURL())) return null;
    return wc.executeJavaScript(`(${collectJobs})()`);
});
/** A right-click menu for the app's own lists. Resolves to the picked item's id. */
handle('menu', items => new Promise(done => {
    let picked = null;
    const safe = (Array.isArray(items) ? items : []).slice(0, 30).map(i => (i?.label ? { label: String(i.label).slice(0, 90), enabled: i.enabled !== false, accelerator: i.keys, registerAccelerator: false, click: () => { picked = String(i.id); } } : { type: 'separator' }));
    Menu.buildFromTemplate(safe).popup({ window: win, callback: () => setTimeout(() => done(picked), 0) });
}));
handle('copy', text => clipboard.writeText(String(text).slice(0, 20_000)));
handle('show-file', file => shell.showItemInFolder(path.normalize(String(file))));
/** Scroll the form to one question and put the cursor in it. */
handle('tabs:jump', async (id, field) => {
    const wc = tabs.get(id)?.view.webContents;
    if (!wc || !/^[\w-]+$/.test(String(field))) return false;
    for (const frame of wc.mainFrame.framesInSubtree) {
        const found = await frame.executeJavaScript(`(() => {
            const look = root => { const hit = root.querySelector('[data-aa="${field}"]'); if (hit) return hit; for (const e of root.querySelectorAll('*')) { const inner = e.shadowRoot && look(e.shadowRoot); if (inner) return inner; } return null; };
            const el = look(document);
            if (!el) return false;
            const box = el.closest('[class*="select__control"], fieldset') || el;
            box.scrollIntoView({ block: 'center', behavior: 'smooth' });
            el.focus({ preventScroll: true });
            box.animate([{ boxShadow: '0 0 0 6px rgba(0,120,212,.55)' }, { boxShadow: '0 0 0 6px rgba(0,120,212,0)' }], 1400);
            return true;
        })()`).catch(() => false);
        if (found) { wc.focus(); return true; }
    }
    return false;
});
handle('open-external', url => { if (isWeb(String(url))) return shell.openExternal(String(url)); });
handle('pull', () => { service?.send('pull'); });

// ---------------------------------------------------------------------------- helpers

/** The app window only ever shows the app; any other link opens in your normal browser. */
function guard(wc) {
    wc.on('will-navigate', e => {
        if (appOrigin && new URL(e.url).origin === appOrigin) return;
        e.preventDefault();
        if (isWeb(e.url)) void shell.openExternal(e.url);
    });
    wc.setWindowOpenHandler(({ url }) => {
        if (appOrigin && url.startsWith(`${appOrigin}/`)) return { action: 'allow', overrideBrowserWindowOptions: { parent: win, autoHideMenuBar: true, titleBarStyle: 'default' } };
        if (isWeb(url)) void shell.openExternal(url);
        return { action: 'deny' };
    });
}

/** Spelling suggestions and cut, copy, paste. */
function editItems(wc, p) {
    return [
        p.dictionarySuggestions.slice(0, 4).map(s => ({ label: s, click: () => wc.replaceMisspelling(s) })),
        [{ role: 'undo', enabled: p.editFlags.canUndo }, { role: 'cut', enabled: p.editFlags.canCut }, { role: 'copy', enabled: p.editFlags.canCopy }, { role: 'paste', enabled: p.editFlags.canPaste }, { role: 'selectAll' }],
    ];
}

/** Right-click in the app itself. */
function editMenu(wc) {
    wc.on('context-menu', (_e, p) => {
        const text = p.selectionText.trim();
        if (p.isEditable) popup(editItems(wc, p));
        else if (text) popup([[{ role: 'copy' }, { label: `Search the web for “${text.length > 30 ? `${text.slice(0, 30)}…` : text}”`, click: () => openLink(searchFor(text)) }]]);
    });
}
