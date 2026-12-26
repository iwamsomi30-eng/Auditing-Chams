const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('desktop', { gimis: (name, variables, token) => ipcRenderer.invoke('gimis', name, variables, token) });
