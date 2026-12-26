/* Autosave: the project (edits) and media references live in IndexedDB on this device.
   The media itself is never copied into memory: we keep a file handle (when the browser gives one)
   and/or a copy in OPFS (the browser's private disk), written as a stream. */
const DB = 'edizor', ST = 'kv';
let dbp = null;
function db() {
  if (!dbp) dbp = new Promise((ok, no) => { const r = indexedDB.open(DB, 1); r.onupgradeneeded = () => r.result.createObjectStore(ST); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error) });
  return dbp;
}
export async function get(k) { const d = await db(); return new Promise((ok, no) => { const r = d.transaction(ST).objectStore(ST).get(k); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error) }) }
export async function set(k, v) { const d = await db(); return new Promise((ok, no) => { const t = d.transaction(ST, 'readwrite'); t.objectStore(ST).put(v, k); t.oncomplete = () => ok(); t.onerror = () => no(t.error) }) }
export async function del(k) { const d = await db(); return new Promise((ok, no) => { const t = d.transaction(ST, 'readwrite'); t.objectStore(ST).delete(k); t.oncomplete = () => ok(); t.onerror = () => no(t.error) }) }

// ── OPFS ──
export const hasOPFS = !!(navigator.storage && navigator.storage.getDirectory);
async function dir(name) { const root = await navigator.storage.getDirectory(); return root.getDirectoryHandle(name, { create: true }) }
export async function opfsWrite(folder, name, file, onp) {
  const d = await dir(folder), h = await d.getFileHandle(name, { create: true }), w = await h.createWritable();
  let done = 0; const total = file.size || 1;
  const prog = new TransformStream({ transform(ch, ctl) { done += ch.byteLength; onp && onp(done / total); ctl.enqueue(ch) } });
  await file.stream().pipeThrough(prog).pipeTo(w);
  return name;
}
export async function opfsFile(folder, name) { try { const d = await dir(folder); const h = await d.getFileHandle(name); return await h.getFile() } catch (e) { return null } }
export async function opfsHandle(folder, name) { const d = await dir(folder); return d.getFileHandle(name, { create: true }) }
export async function opfsRemove(folder, name) { try { const d = await dir(folder); await d.removeEntry(name) } catch (e) { } }
export async function opfsList(folder) { const out = []; try { const d = await dir(folder); for await (const [n, h] of d.entries()) out.push(n) } catch (e) { } return out }
export async function room() { try { const e = await navigator.storage.estimate(); return (e.quota || 0) - (e.usage || 0) } catch (e) { return 0 } }
export async function persist() { try { if (navigator.storage && navigator.storage.persist) await navigator.storage.persist() } catch (e) { } }
