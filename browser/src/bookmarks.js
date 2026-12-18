// Bookmarks as a tree: two roots ("bar" = Bookmarks bar, "other" = Other bookmarks), folders can nest.
// Stored in bookmark-tree.json. The old flat bookmarks.json (1.0.1 and earlier) is migrated once into the
// bar root and left on disk untouched, so going back to an older Prism still finds its bookmarks.
const fs = require('fs');
const path = require('path');
const { JsonStore } = require('./store');

const ROOTS = { bar: 'Bookmarks bar', other: 'Other bookmarks' };
let seq = 0;
const newId = p => p + Date.now().toString(36) + (++seq).toString(36) + Math.random().toString(36).slice(2, 6);
const clean = (s, max = 300) => String(s == null ? '' : s).replace(/[\r\n\t]+/g, ' ').trim().slice(0, max);

class BookmarkTree {
  constructor(dir) {
    const existed = fs.existsSync(path.join(dir, 'bookmark-tree.json'));
    this.store = new JsonStore(dir, 'bookmark-tree', { version: 1, bar: [], other: [] });
    const d = this.store.data;
    if (!Array.isArray(d.bar)) d.bar = [];
    if (!Array.isArray(d.other)) d.other = [];
    this.migrated = 0;
    if (!existed) {
      // One-time migration: every old flat bookmark goes to the bookmarks bar root, in order.
      const old = new JsonStore(dir, 'bookmarks', []);
      for (const b of old.data) {
        if (!b || typeof b.url !== 'string' || this.findByUrl(b.url)) continue;
        d.bar.push({ id: newId('b'), url: b.url, title: clean(b.title) || b.url, added: b.added || Date.now() });
        this.migrated++;
      }
      this.store.flush();
    }
  }
  get data() { return this.store.data; }
  reset(bar = [], other = []) { this.store.data = { version: 1, bar, other }; this.store.save(); }
  save() { this.store.save(); }
  flush() { this.store.flush(); }

  // Walk every node: cb(node, parentArray, parentId, depth)
  walk(cb) {
    const go = (arr, pid, depth) => {
      for (const n of arr) {
        if (cb(n, arr, pid, depth) === false) return false;
        if (n.folder && go(n.children, n.id, depth + 1) === false) return false;
      }
    };
    go(this.data.bar, 'bar', 0);
    go(this.data.other, 'other', 0);
  }
  find(id) {
    let hit = null;
    this.walk((n, arr, pid) => { if (n.id === id) { hit = { node: n, arr, parent: pid }; return false; } });
    return hit;
  }
  findByUrl(url) {
    let hit = null;
    this.walk((n, arr, pid) => { if (!n.folder && n.url === url) { hit = { node: n, arr, parent: pid }; return false; } });
    return hit;
  }
  childrenOf(parent) {
    if (parent === 'bar' || parent === 'other' || !parent) return this.data[parent || 'bar'];
    const f = this.find(parent);
    return f && f.node.folder ? f.node.children : null;
  }
  flat() { const out = []; this.walk(n => { if (!n.folder) out.push(n); }); return out; }
  folders() {
    const out = [];
    const go = (arr, depth) => { for (const n of arr) if (n.folder) { out.push({ id: n.id, title: n.title, depth }); go(n.children, depth + 1); } };
    for (const r of ['bar', 'other']) { out.push({ id: r, title: ROOTS[r], depth: 0, root: true }); go(this.data[r], 1); }
    return out;
  }
  pathOf(id) {
    if (ROOTS[id]) return ROOTS[id];
    const names = [];
    let cur = this.find(id);
    while (cur) {
      names.unshift(cur.node.title);
      if (ROOTS[cur.parent]) { names.unshift(ROOTS[cur.parent]); break; }
      cur = this.find(cur.parent);
    }
    return names.join(' › ');
  }

  add({ url, title, parent = 'bar', index }) {
    const arr = this.childrenOf(parent);
    if (!arr || !url) return null;
    const node = { id: newId('b'), url: String(url), title: clean(title) || String(url), added: Date.now() };
    if (index == null || index < 0 || index > arr.length) arr.push(node); else arr.splice(index, 0, node);
    this.save();
    return node;
  }
  addFolder({ title, parent = 'bar', index }) {
    const arr = this.childrenOf(parent);
    if (!arr) return null;
    const node = { id: newId('f'), folder: true, title: clean(title, 120) || 'New folder', children: [], added: Date.now() };
    if (index == null || index < 0 || index > arr.length) arr.push(node); else arr.splice(index, 0, node);
    this.save();
    return node;
  }
  update(id, { title, url } = {}) {
    const f = this.find(id);
    if (!f) return null;
    if (title !== undefined) f.node.title = clean(title, f.node.folder ? 120 : 300) || (f.node.folder ? 'New folder' : f.node.url);
    if (url !== undefined && !f.node.folder && url) f.node.url = String(url);
    this.save();
    return f.node;
  }
  remove(id) {
    const f = this.find(id);
    if (!f) return false;
    f.arr.splice(f.arr.indexOf(f.node), 1);
    this.save();
    return true;
  }
  removeUrl(url) {
    let any = false, f;
    while ((f = this.findByUrl(url))) { f.arr.splice(f.arr.indexOf(f.node), 1); any = true; }
    if (any) this.save();
    return any;
  }
  // Move a node into parent (root id or folder id) at index (default: end). Refuses to move a folder into itself.
  move(id, parent = 'bar', index) {
    const f = this.find(id);
    const dest = this.childrenOf(parent);
    if (!f || !dest) return false;
    if (f.node.folder) {
      if (parent === id) return false;
      let inside = false;
      const scan = arr => { for (const n of arr) { if (n.id === parent) inside = true; if (n.folder) scan(n.children); } };
      scan(f.node.children);
      if (inside) return false;
    }
    const from = f.arr.indexOf(f.node);
    f.arr.splice(from, 1);
    let i = index == null || index < 0 ? dest.length : Math.min(index, dest.length);
    if (dest === f.arr && index != null && from < index) i = Math.max(0, i - 1);
    dest.splice(i, 0, f.node);
    this.save();
    return true;
  }
  // Compact view of the bar for the browser chrome.
  barView(limit = 80) {
    const view = n => n.folder ? { id: n.id, folder: true, title: n.title, n: n.children.length } : { id: n.id, url: n.url, title: n.title };
    return this.data.bar.slice(0, limit).map(view);
  }
  tree() { return { roots: ROOTS, bar: this.data.bar, other: this.data.other, folders: this.folders() }; }
}

module.exports = { BookmarkTree, ROOTS };
