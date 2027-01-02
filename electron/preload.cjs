/** The only things the app's page can ask the desktop window to do. */
const { contextBridge, ipcRenderer } = require('electron');

const on = channel => fn => {
    const listener = (_e, data) => fn(data);
    ipcRenderer.on(channel, listener);
    return () => ipcRenderer.removeListener(channel, listener);
};

if (location.protocol === 'http:') {
    contextBridge.exposeInMainWorld('desktop', {
        openTab: (id, opts) => ipcRenderer.invoke('tabs:open', id, opts),
        showTab: (id, rect) => ipcRenderer.invoke('tabs:show', id, rect),
        closeTab: id => ipcRenderer.invoke('tabs:close', id),
        nav: (id, action, value) => ipcRenderer.invoke('tabs:nav', id, action, value),
        fillTab: (id, jobId) => ipcRenderer.invoke('tabs:fill', id, jobId),
        readTab: id => ipcRenderer.invoke('tabs:read', id),
        menu: items => ipcRenderer.invoke('menu', items),
        copy: text => ipcRenderer.invoke('copy', text),
        showFile: file => ipcRenderer.invoke('show-file', file),
        jump: (id, field) => ipcRenderer.invoke('tabs:jump', id, field),
        openExternal: url => ipcRenderer.invoke('open-external', url),
        pull: () => ipcRenderer.invoke('pull'),
        onTab: on('tab'),
        onTabOpened: on('tab-opened'),
        onShortcut: on('shortcut'),
        onNotice: on('notice'),
        onFound: on('found'),
        onPageAction: on('page-action'),
    });
}
