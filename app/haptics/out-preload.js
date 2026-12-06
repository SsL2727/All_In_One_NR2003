'use strict';
// Preload for the hidden haptics output window: only the two channels it needs.
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('hapticsOut', {
  on: (cb) => ipcRenderer.on('haptics-out', (e, kind, data) => cb(kind, data)),
  reply: (msg) => ipcRenderer.send('haptics-out-reply', msg),
});
