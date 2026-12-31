// Bridge between the window's UI (ui/) and the main process. Pages opened in tabs
// do NOT get this: they run sandboxed with no access to the app.

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('aa', {
  layout: (rect) => ipcRenderer.send('layout', rect),
  newTab: (url) => ipcRenderer.send('tab:new', url),
  closeTab: (id) => ipcRenderer.send('tab:close', id),
  activateTab: (id) => ipcRenderer.send('tab:activate', id),
  go: (input) => ipcRenderer.send('nav:go', input),
  back: () => ipcRenderer.send('nav:back'),
  forward: () => ipcRenderer.send('nav:forward'),
  reload: () => ipcRenderer.send('nav:reload'),
  openJobs: () => ipcRenderer.send('open:jobs'),
  onTabs: (fn) => ipcRenderer.on('tabs', (_e, state) => fn(state)),
  onFocusAddress: (fn) => ipcRenderer.on('focus-address', fn),
  onTogglePanel: (fn) => ipcRenderer.on('toggle-panel', fn),

  getSettings: () => ipcRenderer.invoke('settings:get'),
  saveSettings: (values) => ipcRenderer.invoke('settings:save', values),
  connect: () => ipcRenderer.invoke('assistant:connect'),
  scan: () => ipcRenderer.invoke('assistant:scan'),
  draft: (field) => ipcRenderer.invoke('assistant:draft', field),
  fill: (fields) => ipcRenderer.invoke('assistant:fill', fields),
  saveAnswers: (pairs) => ipcRenderer.invoke('assistant:save', pairs),
});
