/* In-memory stand-ins for the Google services, so the real backend files run unchanged in Node. */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const crypto = require('crypto');

const FILES = ['Config', 'Content_seed', 'Logic', 'Store', 'Api', 'Legacy', 'Render', 'Overflow', 'Menu'];
const stored = v => (typeof v === 'string' && v.startsWith("'") ? v.slice(1) : v);
const iterator = list => { let i = 0; return { hasNext: () => i < list.length, next: () => list[i++] }; };

class Sheet {
  constructor(name) { this.name = name; this.cells = []; this.maxRows = 1000; this.maxCols = 26; this.frozen = 0; this.boxes = new Set(); }
  getName() { return this.name; }
  getLastRow() { let n = this.cells.length; while (n && !(this.cells[n - 1] || []).some(v => v !== '' && v !== undefined)) n--; return n; }
  getLastColumn() {
    return this.cells.reduce((m, r) => { let n = (r || []).length; while (n && (r[n - 1] === '' || r[n - 1] === undefined)) n--; return Math.max(m, n); }, 0);
  }
  getMaxRows() { return this.maxRows; }
  getMaxColumns() { return this.maxCols; }
  getFrozenRows() { return this.frozen; }
  setFrozenRows(n) { this.frozen = n; }
  insertRowsAfter(_, n) { this.maxRows += n; }
  insertColumnsAfter(_, n) { this.maxCols += n; }
  appendRow(values) {
    if (values.length > this.maxCols) this.maxCols = values.length;
    const r = this.getLastRow();
    this.cells[r] = values.map(stored);
    if (r + 1 > this.maxRows) this.maxRows = r + 1;
  }
  deleteRow(r) { this.deleteRows(r, 1); }
  deleteRows(r, n) {
    if (this.frozen && n >= this.maxRows - this.frozen) throw new Error('Cannot delete all non-frozen rows');
    this.cells.splice(r - 1, n); this.maxRows -= n;
  }
  getFilter() { return null; }
  getActiveRangeList() { return this.selection || null; }
  getRange(row, col, numRows = 1, numCols = 1) {
    const sheet = this;
    if (row < 1 || col < 1 || col + numCols - 1 > this.maxCols || row + numRows - 1 > this.maxRows) {
      throw new Error(`Range outside sheet ${this.name}: ${row},${col},${numRows},${numCols}`);
    }
    const range = {
      getValues: () => Array.from({ length: numRows }, (_, i) =>
        Array.from({ length: numCols }, (_, j) => { const v = (sheet.cells[row - 1 + i] || [])[col - 1 + j]; return v === undefined ? '' : v; })),
      setValues: values => {
        values.forEach((line, i) => {
          const r = sheet.cells[row - 1 + i] || (sheet.cells[row - 1 + i] = []);
          line.forEach((v, j) => { r[col - 1 + j] = stored(v); });
        });
        return range;
      },
      setValue: v => range.setValues([[v]]),
      setFontWeight: () => range,
      setDataValidation: () => range,
      createFilter: () => ({ setColumnFilterCriteria: () => {} }),
      getSheet: () => sheet, getRow: () => row, getNumRows: () => numRows
    };
    return range;
  }
  objects() {
    const [head, ...rest] = this.cells.slice(0, this.getLastRow());
    return rest.map(r => Object.fromEntries(head.map((h, i) => [h, r[i] === undefined ? '' : r[i]])));
  }
}

function makeEnv(options = {}) {
  const sheets = [new Sheet('Sheet1')];
  const spreadsheet = {
    getSheets: () => sheets,
    getSheetByName: n => sheets.find(s => s.name === n) || null,
    insertSheet: (n, i) => { const s = new Sheet(n); sheets.splice(i === undefined ? sheets.length : i, 0, s); return s; },
    getName: () => 'Test', toast: () => {}, getActiveSheet: () => env.activeSheet, setActiveSheet: s => { env.activeSheet = s; }
  };
  const files = new Map(), folders = new Map();
  class File {
    constructor(name, bytes, type, parent) {
      Object.assign(this, { id: 'file-' + crypto.randomUUID(), name, bytes: Buffer.from(bytes), type, parent, trashed: false });
      files.set(this.id, this);
    }
    getId() { return this.id; }
    getName() { return this.name; }
    setTrashed(v) { this.trashed = v; }
    isTrashed() { return this.trashed || (this.parent ? this.parent.isTrashed() : false); }
    setContent(s) { this.bytes = Buffer.from(s); }
    getBlob() { return { getDataAsString: () => this.bytes.toString('utf8'), getBytes: () => this.bytes, getContentType: () => this.type }; }
  }
  class Folder {
    constructor(name, parent) {
      Object.assign(this, { id: 'folder-' + crypto.randomUUID(), name, parent, trashed: false });
      folders.set(this.id, this);
    }
    getId() { return this.id; }
    setTrashed(v) { this.trashed = v; }
    isTrashed() { return this.trashed || (this.parent ? this.parent.isTrashed() : false); }
    createFolder(name) { return new Folder(name, this); }
    createFile(a, content, type) {
      return typeof a === 'string' ? new File(a, content, type, this) : new File(a.name, a.bytes, a.type, this);
    }
    getFoldersByName(n) { return iterator([...folders.values()].filter(f => f.parent === this && f.name === n && !f.trashed)); }
    getFilesByName(n) { return iterator([...files.values()].filter(f => f.parent === this && f.name === n && !f.trashed)); }
    path() { return (this.parent ? this.parent.path() + '/' : '') + this.name; }
  }
  const properties = new Map(Object.entries(options.properties || {}));
  const fetched = [];
  const pad = n => String(n).padStart(2, '0');
  const MONTHS = 'January February March April May June July August September October November December'.split(' ');
  const builder = { requireCheckbox: () => builder, requireValueInList: () => builder, build: () => ({}) };

  const env = {
    sheets, files, folders, properties, fetched, activeSheet: null, githubStatus: 204,
    sheet: n => spreadsheet.getSheetByName(n)
  };
  const globals = {
    console: { log: () => {}, error: (...a) => { if (options.verbose) console.error(...a); } },
    SpreadsheetApp: {
      getActiveSpreadsheet: () => spreadsheet, flush: () => {}, newDataValidation: () => builder,
      newFilterCriteria: () => ({ whenCellEmpty: () => ({ build: () => ({}) }) })
    },
    LockService: { getScriptLock: () => ({ waitLock: () => {}, releaseLock: () => {} }) },
    PropertiesService: {
      getScriptProperties: () => ({
        getProperty: k => (properties.has(k) ? properties.get(k) : null),
        setProperty: (k, v) => properties.set(k, v),
        deleteProperty: k => properties.delete(k)
      })
    },
    DriveApp: {
      createFolder: n => new Folder(n, null),
      getRootFolder: () => ({ getName: () => 'root' }),
      getFolderById: id => { if (!folders.has(id)) throw new Error('no folder'); return folders.get(id); },
      getFileById: id => { if (!files.has(id)) throw new Error('no file'); return files.get(id); }
    },
    ContentService: { MimeType: { JSON: 'json' }, createTextOutput: s => ({ setMimeType: () => ({ content: s }) }) },
    Utilities: {
      getUuid: () => crypto.randomUUID(),
      base64EncodeWebSafe: b => Buffer.from(b).toString('base64').replace(/\+/g, '-').replace(/\//g, '_'),
      computeRsaSha256Signature: (s, k) => crypto.sign('sha256', Buffer.from(s), k),
      base64Decode: s => Buffer.from(s, 'base64'),
      base64Encode: b => Buffer.from(b).toString('base64'),
      newBlob: (bytes, type, name) => ({ bytes, type, name }),
      formatDate: (d, tz, fmt) => fmt
        .replace('yyyy', d.getFullYear()).replace('MMMM', MONTHS[d.getMonth()]).replace('MM', pad(d.getMonth() + 1))
        .replace('dd', pad(d.getDate())).replace(/\bd\b/, d.getDate())
        .replace('HH', pad(d.getHours())).replace('mm', pad(d.getMinutes()))
    },
    Session: { getScriptTimeZone: () => 'Asia/Dubai', getActiveUser: () => ({ getEmail: () => 'staff@example.com' }) },
    UrlFetchApp: {
      fetch: (url, opts) => { fetched.push({ url, opts }); if (env.fetchHandler) return env.fetchHandler(url, opts); return { getResponseCode: () => env.githubStatus }; },
      getRequest: () => ({})
    },
    MimeType: { MICROSOFT_WORD: 'docx' }
  };
  const context = vm.createContext(globals);
  const dir = path.join(__dirname, '..');
  FILES.forEach(f => vm.runInContext(fs.readFileSync(path.join(dir, f + '.js'), 'utf8'), context, { filename: f + '.js' }));

  env.run = code => vm.runInContext(code, context);
  env.call = (fn, ...args) => {
    context.__args = args;
    const out = vm.runInContext(`${fn}(...__args)`, context);
    return out === undefined ? out : JSON.parse(JSON.stringify(out));
  };
  env.post = body => JSON.parse(context.doPost({ postData: { contents: typeof body === 'string' ? body : JSON.stringify(body) } }).content);
  return env;
}

module.exports = { makeEnv };
