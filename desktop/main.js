// AutoApply desktop: one window, a tabbed browser on the left, the application
// assistant on the right. Every page (job postings, Gmail, search) opens as a
// tab in this window; links that would open a new window open a new tab instead.

const path = require('node:path');
const { app, BrowserWindow, WebContentsView, ipcMain, session, Menu, shell } = require('electron');
const settings = require('./settings');
const assistant = require('./assistant');

const PARTITION = 'persist:autoapply-browser'; // keeps logins (Gmail, LinkedIn...) between launches
const HOME_SEARCH = 'https://www.google.com/search?q=';

// Sites like Google refuse sign-in from browsers that announce "Electron".
function chromeUserAgent() {
  return session.defaultSession.getUserAgent()
    .replace(/\sElectron\/\S+/, '')
    .replace(/\sautoapply-desktop\/\S+/, '');
}

let win;
let tabs = [];          // { id, view }
let activeId = null;
let nextId = 1;
let viewport = { x: 0, y: 0, width: 800, height: 600 };

function toUrl(input) {
  const text = input.trim();
  if (!text) return null;
  if (/^[a-z]+:\/\//i.test(text) || text.startsWith('about:')) return text;
  if (/^localhost(:\d+)?(\/|$)/.test(text)) return `http://${text}`;
  if (!/\s/.test(text) && /\.[a-z]{2,}(:\d+)?(\/|$)/i.test(text)) return `https://${text}`;
  return HOME_SEARCH + encodeURIComponent(text);
}

function tabState(t) {
  const wc = t.view.webContents;
  return {
    id: t.id,
    title: wc.getTitle() || wc.getURL() || 'New tab',
    url: wc.getURL(),
    loading: wc.isLoading(),
    canGoBack: wc.navigationHistory.canGoBack(),
    canGoForward: wc.navigationHistory.canGoForward(),
    favicon: t.favicon || null,
  };
}

function sendTabs() {
  if (!win || win.isDestroyed()) return;
  win.webContents.send('tabs', { tabs: tabs.map(tabState), activeId });
}

function layout() {
  for (const t of tabs) {
    if (t.id === activeId) t.view.setBounds(viewport);
    else t.view.setBounds({ x: 0, y: 0, width: 0, height: 0 });
  }
}

function createTab(url, { activate = true } = {}) {
  const view = new WebContentsView({
    webPreferences: { partition: PARTITION, contextIsolation: true, sandbox: true },
  });
  const tab = { id: nextId++, view, favicon: null };
  tabs.push(tab);
  win.contentView.addChildView(view);
  const wc = view.webContents;
  wc.setUserAgent(chromeUserAgent());

  // No pop-up windows: anything that asks for one becomes a tab here.
  wc.setWindowOpenHandler(({ url: target }) => {
    if (target && target !== 'about:blank') createTab(target);
    return { action: 'deny' };
  });
  for (const ev of ['did-navigate', 'did-navigate-in-page', 'page-title-updated', 'did-start-loading', 'did-stop-loading']) {
    wc.on(ev, sendTabs);
  }
  wc.on('page-favicon-updated', (_e, icons) => { tab.favicon = icons[0] || null; sendTabs(); });
  wc.loadURL(toUrl(url) || 'https://www.google.com');
  if (activate) activate_(tab.id); else layout();
  sendTabs();
  return tab;
}

function activate_(id) {
  activeId = id;
  const t = tabs.find((x) => x.id === id);
  if (t) win.contentView.addChildView(t.view); // bring to front
  layout();
  sendTabs();
}

function closeTab(id) {
  const i = tabs.findIndex((t) => t.id === id);
  if (i < 0) return;
  const [t] = tabs.splice(i, 1);
  win.contentView.removeChildView(t.view);
  t.view.webContents.close();
  if (!tabs.length) createTab(settings.get().serverUrl || 'https://www.google.com');
  else if (activeId === id) activate_(tabs[Math.min(i, tabs.length - 1)].id);
  sendTabs();
}

const active = () => tabs.find((t) => t.id === activeId);

function buildMenu() {
  const isMac = process.platform === 'darwin';
  const template = [
    ...(isMac ? [{ role: 'appMenu' }] : []),
    {
      label: 'File',
      submenu: [
        { label: 'New Tab', accelerator: 'CmdOrCtrl+T', click: () => createTab('https://www.google.com') },
        { label: 'Close Tab', accelerator: 'CmdOrCtrl+W', click: () => activeId && closeTab(activeId) },
        { label: 'Focus Address Bar', accelerator: 'CmdOrCtrl+L', click: () => win.webContents.send('focus-address') },
        { type: 'separator' },
        isMac ? { role: 'close' } : { role: 'quit' },
      ],
    },
    { role: 'editMenu' },
    {
      label: 'View',
      submenu: [
        { label: 'Reload', accelerator: 'CmdOrCtrl+R', click: () => active()?.view.webContents.reload() },
        { label: 'Back', accelerator: 'Alt+Left', click: () => active()?.view.webContents.navigationHistory.goBack() },
        { label: 'Forward', accelerator: 'Alt+Right', click: () => active()?.view.webContents.navigationHistory.goForward() },
        { label: 'Toggle Assistant', accelerator: 'CmdOrCtrl+J', click: () => win.webContents.send('toggle-panel') },
        { type: 'separator' },
        { label: 'Developer Tools (page)', accelerator: 'CmdOrCtrl+Alt+I', click: () => active()?.view.webContents.openDevTools({ mode: 'detach' }) },
      ],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

function createWindow() {
  win = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 900,
    minHeight: 600,
    title: 'AutoApply',
    backgroundColor: '#0b0b0c',
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: false },
  });
  win.loadFile(path.join(__dirname, 'ui', 'index.html'));
  win.webContents.setWindowOpenHandler(({ url }) => { createTab(url); return { action: 'deny' }; });
  win.webContents.once('did-finish-load', () => {
    const { serverUrl } = settings.get();
    createTab(serverUrl || 'https://www.google.com');
  });
}

// ---- IPC from the window's own UI ----
ipcMain.on('layout', (_e, rect) => {
  viewport = {
    x: Math.round(rect.x), y: Math.round(rect.y),
    width: Math.max(0, Math.round(rect.width)), height: Math.max(0, Math.round(rect.height)),
  };
  layout();
});
ipcMain.on('tab:new', (_e, url) => createTab(url || 'https://www.google.com'));
ipcMain.on('tab:close', (_e, id) => closeTab(id));
ipcMain.on('tab:activate', (_e, id) => activate_(id));
ipcMain.on('nav:go', (_e, input) => { const u = toUrl(input); if (u) active()?.view.webContents.loadURL(u); });
ipcMain.on('nav:back', () => active()?.view.webContents.navigationHistory.goBack());
ipcMain.on('nav:forward', () => active()?.view.webContents.navigationHistory.goForward());
ipcMain.on('nav:reload', () => active()?.view.webContents.reload());
ipcMain.on('open:jobs', () => {
  const { serverUrl } = settings.get();
  if (!serverUrl) return;
  const existing = tabs.find((t) => t.view.webContents.getURL().startsWith(serverUrl));
  if (existing) activate_(existing.id); else createTab(serverUrl);
});

ipcMain.handle('settings:get', () => settings.publicView());
ipcMain.handle('settings:save', (_e, values) => { settings.save(values); return settings.publicView(); });
ipcMain.handle('assistant:connect', () => assistant.connect(settings.get()));
ipcMain.handle('assistant:scan', async () => {
  const t = active();
  if (!t) throw new Error('No open tab');
  return assistant.scan(t.view.webContents, settings.get());
});
ipcMain.handle('assistant:draft', async (_e, field) => {
  const t = active();
  return assistant.draft(field, t ? t.view.webContents.getURL() : undefined, settings.get());
});
ipcMain.handle('assistant:fill', async (_e, fields) => {
  const t = active();
  if (!t) throw new Error('No open tab');
  return assistant.fill(t.view.webContents, fields, settings.get());
});
ipcMain.handle('assistant:save', (_e, pairs) => assistant.saveAnswers(pairs, settings.get()));
ipcMain.handle('open:external', (_e, url) => shell.openExternal(url));

// For the automated tests (test/run.js) only.
if (process.env.AUTOAPPLY_TEST) {
  global.__aa = { tabs: () => tabs, active, createTab, activate_, assistant, settings };
}

app.whenReady().then(() => {
  buildMenu();
  createWindow();
});
app.on('window-all-closed', () => app.quit());
