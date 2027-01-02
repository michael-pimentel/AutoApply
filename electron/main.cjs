/**
 * The AutoApply desktop app. Starts the local service (database + web server + job pull,
 * scripts/autoapply.ts --service), shows the UI in a native window, and hosts job sites as
 * tabs inside that same window. Closing the window stops everything.
 *
 * Job sites run in their own sandboxed session ("persist:apply") with no access to the app.
 * The form filler (scripts/apply.ts) finds their tabs through a random local debugging port.
 */
const { app, BrowserWindow, WebContentsView, Menu, dialog, ipcMain, session, shell } = require('electron');
const { spawn } = require('node:child_process');
const { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync, createWriteStream } = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const DATA_DIR = path.join(ROOT, '.app-window', 'desktop');
const ARTIFACTS = path.join(ROOT, '.apply-artifacts');
const STATE_FILE = path.join(DATA_DIR, 'window.json');
const CDP_FILE = path.join(DATA_DIR, 'DevToolsActivePort');
const OFFSCREEN = -20000;
const TITLE_BAR = { color: '#181818', symbolColor: '#cccccc', height: 35 };

mkdirSync(DATA_DIR, { recursive: true });
mkdirSync(ARTIFACTS, { recursive: true });
app.setName('AutoApply');
app.setPath('userData', DATA_DIR);
app.setAppUserModelId('AutoApply.Desktop');
// Port 0 = a random one, on this computer only.
app.commandLine.appendSwitch('remote-debugging-port', '0');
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
    jobs.setPermissionRequestHandler((_wc, _permission, done) => done(false));
    jobs.setPermissionCheckHandler(() => false);
    startService();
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
        const linkId = `link-${++linkCount}`;
        void openTab(linkId, { url, fill: false });
        send('tab-opened', { id: linkId, url });
        return { action: 'deny' };
    });
    wc.on('before-input-event', (e, input) => {
        if (input.type !== 'keyDown' || !input.control || input.alt) return;
        const key = input.key.toLowerCase();
        if (['k', 'w', 'tab', 'b'].includes(key) && !(key === 'b' && input.shift)) { e.preventDefault(); win.webContents.focus(); send('shortcut', { key, shift: input.shift }); }
    });
    editMenu(wc);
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
    active = typeof id === 'string' && tabs.has(id) ? id : null;
    if (rect) area = { x: Math.round(rect.x), y: Math.round(rect.y), width: Math.max(1, Math.round(rect.width)), height: Math.max(1, Math.round(rect.height)) };
    layout();
});
handle('tabs:close', id => closeTab(id));
handle('tabs:nav', (id, action) => {
    const wc = tabs.get(id)?.view.webContents;
    if (!wc) return;
    if (action === 'back') wc.navigationHistory.goBack();
    else if (action === 'forward') wc.navigationHistory.goForward();
    else if (action === 'reload') wc.reload();
});
/** Scroll the form to one question and put the cursor in it. */
handle('tabs:jump', async (id, field) => {
    const wc = tabs.get(id)?.view.webContents;
    if (!wc || !/^[\w-]+$/.test(String(field))) return false;
    for (const frame of wc.mainFrame.framesInSubtree) {
        const found = await frame.executeJavaScript(`(() => {
            const el = document.querySelector('[data-aa="${field}"]');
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

function editMenu(wc) {
    wc.on('context-menu', (_e, p) => {
        const items = [];
        for (const s of p.dictionarySuggestions.slice(0, 4)) items.push({ label: s, click: () => wc.replaceMisspelling(s) });
        if (items.length) items.push({ type: 'separator' });
        if (p.isEditable) items.push({ role: 'cut', enabled: p.editFlags.canCut }, { role: 'copy', enabled: p.editFlags.canCopy }, { role: 'paste', enabled: p.editFlags.canPaste }, { type: 'separator' }, { role: 'selectAll' });
        else if (p.selectionText.trim()) items.push({ role: 'copy' });
        if (items.length) Menu.buildFromTemplate(items).popup();
    });
}
