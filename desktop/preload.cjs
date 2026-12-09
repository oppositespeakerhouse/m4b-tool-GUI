const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('desktopStudio', {
  isDesktop: true,
  pickDirectory: () => ipcRenderer.invoke('desktop:pick-directory'),
  revealPath: (targetPath) => ipcRenderer.invoke('desktop:reveal-path', String(targetPath || '')),
});
