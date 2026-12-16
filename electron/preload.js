const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('optodeckDesktop', {
  isDesktop: true,
  platform: process.platform,
  setTheme: (theme) => ipcRenderer.send('desktop:set-theme', theme),
  saveMedia: (payload) => ipcRenderer.invoke('media:save', payload),
  readMediaText: (fileName) => ipcRenderer.invoke('media:readText', fileName),
  readMediaBinary: (fileName) => ipcRenderer.invoke('media:readBinary', fileName),
  deleteMedia: (fileName) => ipcRenderer.invoke('media:delete', fileName),
  openMedia: (fileName) => ipcRenderer.invoke('media:open', fileName),
  exportPdf: (payload) => ipcRenderer.invoke('report:exportPdf', payload),
});
