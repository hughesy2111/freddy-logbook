/**
 * Freddy Logbook: Google Sheet backend.
 *
 * Run setup() once from the script editor. After that the phone app posts
 * entries here and each one becomes a row. Entries are filed by their ID, so
 * a repeat or an edit updates the same row.
 *
 * Needs QrLib.gs (qrcode-generator, MIT) in the same project.
 */

// [field key used by the app, column heading]. Keep in step with js/schema.js.
const BASE = [['id', 'Entry ID'], ['passageId', 'Passage ID'], ['time', 'Time (UTC)'],
  ['shipTime', "Ship's time"], ['position', 'Position'], ['lat', 'Latitude'], ['lon', 'Longitude']];
const HOURS = [['engPort', 'Engine port (h)'], ['engStbd', 'Engine starboard (h)'], ['genHours', 'Generator (h)']];
const TANKS = [['fuelPort', 'Fuel port (%)'], ['fuelStbd', 'Fuel starboard (%)'],
  ['waterPort', 'Water port (%)'], ['waterStbd', 'Water starboard (%)'], ['battery', 'Battery (%)']];

const SHEETS = {
  departure: { name: 'Departures', fields: [['place', 'From'], ['destination', 'To'], ['eta', 'ETA (UTC)'],
    ['crew', 'Crew'], ['log', 'Log (nm)']].concat(HOURS, TANKS, [
    ['hwTime', "High water (ship's time)"], ['hwHeight', 'High water (ft)'],
    ['lwTime', "Low water (ship's time)"], ['lwHeight', 'Low water (ft)'],
    ['baro', 'Barometer (mb)'], ['forecast', 'Forecast'],
    ['chkBilges', 'Bilges checked'], ['chkHatches', 'Hatches closed'],
    ['chkLights', 'Nav lights working'], ['chkRaft', 'Liferaft ready'], ['notes', 'Notes']]) },
  underway: { name: 'Underway', fields: [['steered', 'Course steered (°)'], ['cog', 'Course over ground (°)'],
    ['sog', 'Speed over ground (kn)'], ['log', 'Log (nm)'], ['tws', 'True wind speed (kn)'], ['twd', 'True wind from (°)'],
    ['baro', 'Barometer (mb)'], ['sea', 'Sea state'], ['vis', 'Visibility'], ['main', 'Main'], ['genoa', 'Genny'],
    ['otherSail', 'Other sail'], ['rpmPort', 'Revs port'], ['rpmStbd', 'Revs starboard'], ['battery', 'Battery (%)'],
    ['watch', 'On watch'], ['notes', 'Notes']] },
  arrival: { name: 'Arrivals', fields: [['place', 'Arrived at'], ['log', 'Log (nm)']].concat(HOURS, TANKS, [['notes', 'Notes']]) },
};
const SUMMARY = 'Summary';
const SUMMARY_HEAD = ['Passage ID', 'From', 'To', 'Departed (UTC)', 'Arrived (UTC)', 'Duration (h)', 'Distance (nm)',
  'Average speed (kn)', 'Engine port (h)', 'Engine starboard (h)', 'Generator (h)', 'Fuel port used (%)',
  'Fuel starboard used (%)', 'Water port used (%)', 'Water starboard used (%)', 'Log entries', 'Max wind (kn)', 'Lowest barometer (mb)'];
const DATES = ['time', 'eta'];
const TEXT = ['id', 'passageId', 'shipTime', 'position', 'place', 'destination', 'crew', 'hwTime', 'lwTime',
  'forecast', 'notes', 'sea', 'vis', 'main', 'genoa', 'otherSail', 'watch'];

/* ───────── Setup and menu ───────── */

function setup() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  ss.setSpreadsheetTimeZone('Etc/UTC'); // so the UTC columns really are UTC
  Object.keys(SHEETS).forEach(function (kind) {
    prepare_(ss, SHEETS[kind].name, columns_(kind).map(function (c) { return c[1]; }));
  });
  prepare_(ss, SUMMARY, SUMMARY_HEAD);
  const props = PropertiesService.getScriptProperties();
  if (!props.getProperty('API_KEY')) props.setProperty('API_KEY', Utilities.getUuid().replace(/-/g, ''));
}

// Creates a tab, or adds any missing headings to the end of an existing one. Never removes data.
function prepare_(ss, name, heads) {
  const sh = ss.getSheetByName(name) || ss.insertSheet(name);
  const have = sh.getLastColumn() ? sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0] : [];
  const add = heads.filter(function (h) { return have.indexOf(h) < 0; });
  if (!add.length) return;
  const spare = have.length + add.length - sh.getMaxColumns();
  if (spare > 0) sh.insertColumnsAfter(sh.getMaxColumns(), spare);
  sh.getRange(1, have.length + 1, 1, add.length).setValues([add]).setFontWeight('bold');
  sh.setFrozenRows(1);
}

function columns_(kind) { return BASE.concat(SHEETS[kind].fields); }

function onOpen() {
  SpreadsheetApp.getUi().createMenu('Logbook')
    .addItem('Phone setup QR', 'showPhoneSetupQr')
    .addItem('Change web app address', 'resetWebAppUrl')
    .addItem('Rebuild summary', 'rebuildSummary')
    .addToUi();
}

// Keeps the Summary right when you correct a figure by hand.
function onEdit(e) {
  const name = e.range.getSheet().getName();
  if (Object.keys(SHEETS).some(function (k) { return SHEETS[k].name === name; })) rebuildSummary();
}

/* ───────── Web endpoint ───────── */

function doPost(e) {
  let out;
  try {
    const p = JSON.parse(e.postData.contents);
    const key = PropertiesService.getScriptProperties().getProperty('API_KEY');
    if (!key || p.key !== key) throw new Error('Wrong key. Scan the setup code again.');
    const lock = LockService.getScriptLock();
    lock.waitLock(20000);
    try {
      if (p.action === 'log') saveEntry_(p.entry);
      else if (p.action !== 'status') throw new Error('Unknown action.');
      const ss = SpreadsheetApp.getActiveSpreadsheet();
      out = { ok: true, sheet: ss.getName(), passage: openPassage_() };
      SpreadsheetApp.flush();
    } finally { lock.releaseLock(); }
  } catch (err) { out = { ok: false, error: err.message }; }
  return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
}

function doGet() { return ContentService.createTextOutput('Freddy Logbook is running.'); }

/* ───────── Entries ───────── */

function saveEntry_(en) {
  if (!en || !Object.prototype.hasOwnProperty.call(SHEETS, en.kind)) throw new Error('Unknown kind of entry.');
  if (!en.id || isNaN(Date.parse(en.time))) throw new Error('The entry has no ID or time.');
  const sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SHEETS[en.kind].name);
  if (!sh) throw new Error('Run setup in the script editor first.');
  const heads = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0];
  const cols = columns_(en.kind);
  const missing = cols.filter(function (c) { return heads.indexOf(c[1]) < 0; });
  if (missing.length) throw new Error('The ' + sh.getName() + ' tab is missing "' + missing[0][1] + '". Run setup again.');

  const idCol = heads.indexOf('Entry ID') + 1;
  const last = sh.getLastRow();
  const ids = last > 1 ? sh.getRange(2, idCol, last - 1, 1).getValues().map(function (r) { return String(r[0]); }) : [];
  const at = ids.indexOf(String(en.id));
  const row = at < 0 ? last + 1 : at + 2;
  if (row > sh.getMaxRows()) sh.insertRowsAfter(sh.getMaxRows(), 50);

  const range = sh.getRange(row, 1, 1, heads.length);
  // Keep anything in columns you added yourself.
  const own = at < 0 ? [] : range.getFormulas()[0].map(function (f, i) { return f || range.getValues()[0][i]; });
  const values = heads.map(function (_, i) { return own[i] === undefined ? '' : own[i]; });
  const formats = range.getNumberFormats()[0];
  const data = Object.assign({}, en.values, {
    id: en.id, passageId: en.passageId, time: en.time, lat: en.lat, lon: en.lon,
    shipTime: shipTime_(en.time, en.shipOffset || 0),
    position: en.lat === null || en.lon === null ? '' : degMin_(en.lat, 'N', 'S') + ', ' + degMin_(en.lon, 'E', 'W'),
  });
  cols.forEach(function (c) {
    const i = heads.indexOf(c[1]);
    values[i] = cell_(c[0], data[c[0]]);
    formats[i] = DATES.indexOf(c[0]) >= 0 ? 'yyyy-mm-dd hh:mm' : TEXT.indexOf(c[0]) >= 0 ? '@'
      : c[0] === 'lat' || c[0] === 'lon' ? '0.00000' : 'General';
  });
  range.setNumberFormats([formats]).setValues([values]);
  rebuildSummary();
}

function cell_(key, v) {
  if (v === undefined || v === null || v === '') return '';
  if (DATES.indexOf(key) >= 0) return new Date(v);
  if (typeof v === 'number' || typeof v === 'boolean') return v;
  const s = String(v).slice(0, 5000);
  return s.charAt(0) === '=' ? ' ' + s : s; // text from the phone must never run as a formula
}

function pad_(n) { return (n < 10 ? '0' : '') + n; }
function shipTime_(iso, offset) {
  const t = new Date(Date.parse(iso) + offset * 60000).toISOString().slice(0, 16).replace('T', ' ');
  const a = Math.abs(offset);
  return t + ' (UTC' + (offset ? (offset < 0 ? '−' : '+') + Math.floor(a / 60) + (a % 60 ? ':' + pad_(a % 60) : '') : '') + ')';
}
function degMin_(v, pos, neg) {
  const a = Math.abs(v);
  let d = Math.floor(a);
  let m = Math.round((a - d) * 6000) / 100;
  if (m >= 60) { d += 1; m = 0; }
  return d + '° ' + (m < 10 ? '0' : '') + m.toFixed(2) + "' " + (v < 0 ? neg : pos);
}

/* ───────── Passages ───────── */

function rows_(kind) {
  const sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SHEETS[kind].name);
  if (!sh || sh.getLastRow() < 2) return [];
  const all = sh.getDataRange().getValues();
  const heads = all[0];
  return all.slice(1).map(function (r) {
    const o = {};
    columns_(kind).forEach(function (c) { const i = heads.indexOf(c[1]); o[c[0]] = i < 0 ? '' : r[i]; });
    return o;
  }).filter(function (o) { return o.id && o.time instanceof Date; })
    .sort(function (a, b) { return a.time - b.time; });
}

// The latest departure, unless it already has an arrival.
function openPassage_() {
  const d = rows_('departure').pop();
  if (!d || rows_('arrival').some(function (a) { return a.passageId === d.passageId; })) return null;
  return { id: d.passageId, from: d.place, to: d.destination, departedAt: d.time.toISOString() };
}

function rebuildSummary() {
  const sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SUMMARY);
  if (!sh) return;
  const arrivals = rows_('arrival');
  const under = rows_('underway');
  const num = function (v) { return typeof v === 'number'; };
  // Blank, not zero or negative, when a reading is missing or a tank was filled on the way.
  const diff = function (from, to) { return num(from) && num(to) && to >= from ? Math.round((to - from) * 10) / 10 : ''; };
  const out = rows_('departure').map(function (d) {
    const a = arrivals.filter(function (x) { return x.passageId === d.passageId; }).pop() || {};
    const u = under.filter(function (x) { return x.passageId === d.passageId; });
    const hours = a.time ? Math.round((a.time - d.time) / 360000) / 10 : '';
    const dist = diff(d.log, a.log);
    const pick = function (k) { return u.map(function (x) { return x[k]; }).filter(num); };
    const wind = pick('tws');
    const baro = pick('baro').concat([d.baro].filter(num));
    return [d.passageId, d.place, a.place || d.destination, d.time, a.time || '', hours, dist,
      dist !== '' && hours > 0 ? Math.round(dist / hours * 10) / 10 : '',
      diff(d.engPort, a.engPort), diff(d.engStbd, a.engStbd), diff(d.genHours, a.genHours),
      diff(a.fuelPort, d.fuelPort), diff(a.fuelStbd, d.fuelStbd), diff(a.waterPort, d.waterPort), diff(a.waterStbd, d.waterStbd),
      u.length, wind.length ? Math.max.apply(null, wind) : '', baro.length ? Math.min.apply(null, baro) : ''];
  });
  const w = SUMMARY_HEAD.length;
  if (sh.getLastRow() > 1) sh.getRange(2, 1, sh.getLastRow() - 1, w).clearContent();
  if (!out.length) return;
  if (out.length + 1 > sh.getMaxRows()) sh.insertRowsAfter(sh.getMaxRows(), out.length);
  sh.getRange(2, 1, out.length, 3).setNumberFormat('@');
  sh.getRange(2, 4, out.length, 2).setNumberFormat('yyyy-mm-dd hh:mm');
  sh.getRange(2, 1, out.length, w).setValues(out);
}

/* ───────── Phone setup ───────── */

// The QR is drawn here, so the key never goes to another service.
function showPhoneSetupQr() {
  const props = PropertiesService.getScriptProperties();
  const ui = SpreadsheetApp.getUi();
  const good = /^https:\/\/script\.google\.com\/\S+\/exec$/;
  const key = props.getProperty('API_KEY');
  if (!key) { ui.alert('Run setup in the script editor first.'); return; }
  let url = props.getProperty('WEB_APP_URL') || '';
  if (!good.test(url)) {
    const r = ui.prompt('Phone setup', 'Paste the web app address (Deploy, Manage deployments; it ends in /exec):', ui.ButtonSet.OK_CANCEL);
    if (r.getSelectedButton() !== ui.Button.OK) return;
    url = r.getResponseText().trim();
    if (!good.test(url)) { ui.alert('The address should start with https://script.google.com/ and end with /exec.'); return; }
    props.setProperty('WEB_APP_URL', url);
  }
  ui.showModalDialog(HtmlService.createHtmlOutput(qrHtml_(url, key)).setWidth(440).setHeight(540), 'Phone setup');
}

function qrHtml_(url, key) {
  const qr = qrcode(0, 'M');
  qr.addData(JSON.stringify({ t: 'freddy-logbook', u: url, k: key }));
  qr.make();
  return '<div style="font-family:sans-serif;text-align:center">' + qr.createSvgTag({ cellSize: 5, margin: 20 }) +
    '<p>On the phone: <b>Settings, Scan setup code</b></p>' +
    '<p>Anyone with this code can add to your logbook, so don\'t share a picture of it.</p></div>';
}

function resetWebAppUrl() {
  PropertiesService.getScriptProperties().deleteProperty('WEB_APP_URL');
  showPhoneSetupQr();
}
