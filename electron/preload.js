const { contextBridge, ipcRenderer } = require('electron');

async function backup(channel, id) {
  const result = await ipcRenderer.invoke(channel, id);
  if (!result.ok) throw new Error(result.reason);
  return result.value;
}

contextBridge.exposeInMainWorld('optodeckDesktop', {
  isDesktop: true,
  localOptions: ipcRenderer.sendSync('desktop:options'),
  updatesReady: () => ipcRenderer.invoke('update:ready'),
  checkUpdates: () => ipcRenderer.invoke('update:check'),
  cancelUpdate: () => ipcRenderer.invoke('update:cancel'),
  installUpdate: version => backup('update:install', version),
  onUpdateProgress: fn => {
    const listener = (_, data) => fn(data);
    ipcRenderer.on('update:progress', listener);
    return () => ipcRenderer.removeListener('update:progress', listener);
  },
  listBackups: () => ipcRenderer.invoke('backup:list'),
  createBackup: () => backup('backup:create'),
  verifyBackup: id => backup('backup:verify', id),
  restoreBackup: id => backup('backup:restore', id),
  openBackups: () => ipcRenderer.invoke('backup:open'),
  platform: process.platform,
  setTheme: (theme) => ipcRenderer.send('desktop:set-theme', theme),
  saveMedia: (payload) => ipcRenderer.invoke('media:save', payload),
  readMediaText: (fileName) => ipcRenderer.invoke('media:readText', fileName),
  readMediaBinary: (fileName) => ipcRenderer.invoke('media:readBinary', fileName),
  deleteMedia: (fileName) => ipcRenderer.invoke('media:delete', fileName),
  openMedia: (fileName) => ipcRenderer.invoke('media:open', fileName),
  saveExport: (payload) => ipcRenderer.invoke('export:save', payload),
  revealExport: (id) => ipcRenderer.invoke('export:reveal', id),
  exportPdf: (payload) => ipcRenderer.invoke('report:exportPdf', payload),
});
