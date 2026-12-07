const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('MuseLoomDesktop', {
  getUpdateContext: () => ipcRenderer.invoke('muse-loom:update-context'),
  installUpdate: (request) => ipcRenderer.invoke('muse-loom:install-update', request),
});
