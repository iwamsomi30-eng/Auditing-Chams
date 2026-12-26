const { contextBridge, ipcRenderer } = require('electron');
// Only our own local page gets the bridge, never the GIMIS website.
if (location.protocol === 'file:') contextBridge.exposeInMainWorld('desktop', {
  gimis: (name, variables) => ipcRenderer.invoke('gimis', name, variables),
  logout: () => ipcRenderer.invoke('logout'),
});
