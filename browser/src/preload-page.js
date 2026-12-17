// Preload for every tab. Only Prism's internal pages (cueprism://) get an API.
const { contextBridge, ipcRenderer } = require('electron');
if (location.protocol === 'cueprism:') {
  const listeners = new Map();
  ipcRenderer.on('cue:event', (e, channel, payload) => {
    for (const cb of listeners.get(channel) || []) { try { cb(payload); } catch (err) { console.error(err); } }
  });
  contextBridge.exposeInMainWorld('cue', {
    invoke: (what, arg) => ipcRenderer.invoke('cue:invoke', what, arg),
    on: (channel, cb) => { if (!listeners.has(channel)) listeners.set(channel, []); listeners.get(channel).push(cb); }
  });
}
