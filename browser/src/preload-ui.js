// Preload for Prism's own browser chrome (tabs, toolbar, sidebar).
const { contextBridge, ipcRenderer } = require('electron');
const listeners = new Map();
ipcRenderer.on('ui:event', (e, channel, payload) => {
  for (const cb of listeners.get(channel) || []) { try { cb(payload); } catch (err) { console.error(err); } }
});
contextBridge.exposeInMainWorld('prism', {
  action: (type, data = {}) => ipcRenderer.send('ui:action', Object.assign({ type }, data)),
  invoke: (what, arg) => ipcRenderer.invoke('ui:invoke', what, arg),
  aiSend: req => ipcRenderer.send('ai:send', req),
  aiStop: id => ipcRenderer.send('ai:stop', id),
  on: (channel, cb) => { if (!listeners.has(channel)) listeners.set(channel, []); listeners.get(channel).push(cb); }
});
