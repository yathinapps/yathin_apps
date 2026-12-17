// Tiny JSON stores in the per-user app data folder (app.getPath('userData')).
const fs = require('fs');
const path = require('path');

class JsonStore {
  constructor(dir, name, defaults) {
    this.file = path.join(dir, name + '.json');
    this.defaults = defaults;
    this.timer = null;
    try {
      const raw = JSON.parse(fs.readFileSync(this.file, 'utf8'));
      this.data = Array.isArray(defaults) ? (Array.isArray(raw) ? raw : []) : Object.assign({}, defaults, raw);
    } catch (e) {
      this.data = Array.isArray(defaults) ? [] : Object.assign({}, defaults);
    }
  }
  save() {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.flush(), 400);
  }
  flush() {
    clearTimeout(this.timer);
    try {
      fs.mkdirSync(path.dirname(this.file), { recursive: true });
      fs.writeFileSync(this.file + '.tmp', JSON.stringify(this.data));
      fs.renameSync(this.file + '.tmp', this.file);
    } catch (e) { console.error('store save failed', this.file, e.message); }
  }
}

module.exports = { JsonStore };
