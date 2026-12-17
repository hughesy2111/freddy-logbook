/* Just enough of Google's Apps Script to run Code.gs on a laptop. */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

class Sheet {
  constructor(name) { this.name = name; this.d = []; this.f = {}; this.maxR = 1000; this.maxC = 26; }
  getName() { return this.name; }
  getMaxRows() { return this.maxR; }
  getMaxColumns() { return this.maxC; }
  insertRowsAfter(_, n) { this.maxR += n; }
  insertColumnsAfter(_, n) { this.maxC += n; }
  setFrozenRows() {}
  getLastRow() { let n = 0; this.d.forEach((r, i) => { if (r && r.some((v) => v !== '' && v !== undefined)) n = i + 1; }); return n; }
  getLastColumn() { return Math.max(0, ...this.d.map((r) => (r ? r.length : 0))); }
  getDataRange() { return this.getRange(1, 1, this.getLastRow(), this.getLastColumn()); }
  getRange(r, c, h = 1, w = 1) {
    if (r < 1 || c < 1 || h < 1 || w < 1 || r + h - 1 > this.maxR || c + w - 1 > this.maxC) throw new Error('Range out of bounds');
    const sh = this;
    const grid = (fn) => Array.from({ length: h }, (_, i) => Array.from({ length: w }, (_, j) => fn(r - 1 + i, c - 1 + j)));
    const range = {
      getValues: () => grid((i, j) => sh.d[i]?.[j] ?? ''),
      getFormulas: () => grid(() => ''),
      getNumberFormats: () => grid((i, j) => sh.f[`${i},${j}`] || 'General'),
      setValues(v) {
        if (v.length !== h || v[0].length !== w) throw new Error('Wrong shape');
        grid((i, j) => { (sh.d[i] ||= [])[j] = v[i - r + 1][j - c + 1]; });
        return range;
      },
      setNumberFormats(v) { grid((i, j) => { sh.f[`${i},${j}`] = v[i - r + 1][j - c + 1]; }); return range; },
      setNumberFormat(v) { grid((i, j) => { sh.f[`${i},${j}`] = v; }); return range; },
      setFontWeight: () => range,
      clearContent() { grid((i, j) => { if (sh.d[i]) sh.d[i][j] = ''; }); return range; },
    };
    return range;
  }
}

exports.load = () => {
  const sheets = {};
  const props = {};
  const ss = {
    getSheetByName: (n) => sheets[n] || null,
    insertSheet: (n) => (sheets[n] = new Sheet(n)),
    setSpreadsheetTimeZone() {}, getName: () => 'Freddy Logbook',
  };
  const ctx = vm.createContext({
    Date, // share the class, so instanceof works across the boundary
    SpreadsheetApp: { getActiveSpreadsheet: () => ss, flush() {} },
    PropertiesService: { getScriptProperties: () => ({
      getProperty: (k) => props[k] ?? null, setProperty: (k, v) => { props[k] = v; }, deleteProperty: (k) => { delete props[k]; } }) },
    Utilities: { getUuid: () => '11111111-2222-3333-4444-555555555555' },
    LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
    ContentService: { MimeType: { JSON: 1 }, createTextOutput: (t) => ({ t, setMimeType() { return this; } }) },
  });
  for (const f of ['QrLib.gs', 'Code.gs']) vm.runInContext(fs.readFileSync(path.join(__dirname, '../apps-script', f), 'utf8'), ctx);
  vm.runInContext('setup()', ctx);
  const run = (code) => vm.runInContext(code, ctx);
  const raw = (body) => ctx.doPost({ postData: { contents: body } }).t;
  return { sheets, props, run, raw, ctx, post: (b) => JSON.parse(raw(JSON.stringify({ key: props.API_KEY, ...b }))) };
};
/** Row n of a tab (0 = first data row) as { heading: value }. */
exports.row = (sheet, n) => Object.fromEntries(sheet.d[0].map((h, i) => [h, sheet.d[n + 1]?.[i] ?? '']));
