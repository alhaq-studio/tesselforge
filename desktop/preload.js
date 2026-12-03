const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('tesselforgeDesktop', {
    getSettings: () => ipcRenderer.invoke('tesselforge:getSettings'),
    saveSettings: (settings) => ipcRenderer.invoke('tesselforge:saveSettings', settings),
    testProvider: (provider) => ipcRenderer.invoke('tesselforge:testProvider', provider),
    generateModel: (payload) => ipcRenderer.invoke('tesselforge:generateModel', payload),
    refineModel: (payload) => ipcRenderer.invoke('tesselforge:refineModel', payload),
    optimizeModel: (payload) => ipcRenderer.invoke('tesselforge:optimizeModel', payload),
    listAssets: () => ipcRenderer.invoke('tesselforge:listAssets'),
    saveFile: (payload) => ipcRenderer.invoke('tesselforge:saveFile', payload)
});
