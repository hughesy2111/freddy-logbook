/* Ties the screens together: three entry forms, the log list and settings. */
import { SCHEMA } from './schema.js';
import * as store from './store.js';
import * as form from './form.js';
import { sync, testConnection } from './sync.js';
import { readGps, formatPosition } from './position.js';
import { phoneOffset, offsetName, shipText, shipClock, toShipInput, fromShipInput } from './time.js';
import { scan, validUrl } from './setup.js';

const $ = (id) => document.getElementById(id);
const entryForm = $('entry');
let tab = 'underway';
let editing = null; // the saved entry being changed, if any
let touched = false; // has anyone typed in this form yet?
let gpsRun = 0; // only the newest GPS request may fill the boxes
let syncing = false;
let problem = '';
let stopScan = null;

const offsetNow = () => (editing ? editing.shipOffset : store.get().settings.shipOffset);
const isForm = (t) => t in SCHEMA;

/* ── Saving to the phone, with a visible failure ── */
function save(change) {
  try { store.update(change); return true; } catch {
    toast("This phone couldn't save that. Free up some storage and try again.", true);
    return false;
  }
}

function toast(text, bad = false) {
  const t = $('toast');
  t.textContent = text;
  t.className = bad ? 'show bad' : 'show';
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => { t.className = ''; }, bad ? 7000 : 3500);
}

/* ── Header ── */
function header() {
  const { passage, settings } = store.get();
  const n = store.waiting().length;
  $('passage').textContent = passage
    ? `${passage.from || 'Departed'} to ${passage.to || 'sea'}` : 'No passage open';
  const s = $('sync');
  s.textContent = !settings.url ? 'Set up' : syncing ? 'Sending…'
    : n ? `${n} waiting` : problem ? 'Not connected' : 'All sent';
  s.className = !settings.url || n || problem ? 'due' : '';
  document.documentElement.dataset.theme = settings.night ? 'night' : 'day';
}

async function runSync(loud = false) {
  const before = store.get().passage?.id;
  const err = await sync((busy, p = '') => { syncing = busy; problem = p; header(); if (tab === 'log') showLog(); });
  if (loud) toast(err || 'Everything is in the Sheet.', !!err);
  if (store.get().passage?.id !== before && isForm(tab) && !touched && !editing) openForm(tab);
}

/* ── GPS ── */
async function fillGps(force = false) {
  const run = ++gpsRun;
  const note = $('gps-note');
  const before = ['latDeg', 'latMin', 'lonDeg', 'lonMin'].map((k) => entryForm.elements[k].value).join();
  note.textContent = 'Finding position…';
  try {
    const p = await readGps();
    if (run !== gpsRun) return;
    const now = ['latDeg', 'latMin', 'lonDeg', 'lonMin'].map((k) => entryForm.elements[k].value).join();
    if (now !== before) { note.textContent = 'Position typed by hand.'; return; }
    form.setPosition(entryForm, p.lat, p.lon);
    note.textContent = `GPS at ${shipClock(p.at, offsetNow())}, within ${p.accuracy} m`;
    if (force) keepDraft();
  } catch (e) {
    if (run !== gpsRun) return;
    if (!force) { note.textContent = e.message; return; }
    note.textContent = before.replaceAll(',', '') ? `${e.message} The position shown has not changed.` : e.message;
  }
}

/* ── Entry forms ── */
function openForm(kind, entry = null) {
  tab = kind;
  editing = entry;
  touched = false;
  gpsRun++;
  const { drafts } = store.get();
  const prev = entry ? null : store.latest(kind);
  const offset = offsetNow();
  form.render(entryForm, kind, { offset, prev, editing: !!entry });
  const bar = $('draft-bar');
  bar.hidden = true;
  const draft = entry ? null : drafts[kind];
  if (entry) {
    form.setTime(entryForm, entry.time, offset);
    form.setPosition(entryForm, entry.lat, entry.lon);
    form.setValues(entryForm, kind, entry.values, offset);
    $('gps-note').textContent = 'Saved position';
  } else if (draft) {
    const snap = { ...draft.snap };
    if (draft.offset !== offset) { // ship's time changed since: same moments, new clock
      for (const k of ['time', 'eta']) if (snap[k]) snap[k] = toShipInput(fromShipInput(snap[k], draft.offset), offset);
    }
    form.restore(entryForm, snap);
    touched = true;
    bar.hidden = false;
    $('draft-text').textContent = `Unfinished entry from ${shipClock(draft.at, offset)}. Check the time and position.`;
    $('gps-note').textContent = draft.gps;
  } else {
    form.setTime(entryForm, new Date().toISOString(), offset);
    if (prev) form.carryOver(entryForm, kind, prev, offset);
    fillGps();
  }
  show();
  scrollTo(0, 0);
}

function keepDraft() {
  if (editing || !isForm(tab)) return;
  touched = true;
  try {
    const old = store.get().drafts[tab];
    const d = { at: old?.at || new Date().toISOString(), offset: offsetNow(), gps: $('gps-note').textContent, snap: form.snapshot(entryForm) };
    store.update((s) => { s.drafts[tab] = d; });
  } catch { /* the real save will report it */ }
}

function submit(ev) {
  ev.preventDefault();
  const kind = tab;
  const r = form.read(entryForm, kind, offsetNow());
  const err = $('form-error');
  err.textContent = r.error || '';
  if (r.error) { r.field.focus(); return; }
  const { passage, settings } = store.get();

  if (!editing) {
    if (kind === 'departure' && passage
      && !confirm('A passage is already open, with no arrival logged. Start a new one anyway?')) return;
    if (kind !== 'departure' && !passage
      && !confirm("There's no departure logged, so this won't be linked to a passage. Save it anyway?")) return;
    if (kind === 'arrival' && passage?.departedAt && r.time < passage.departedAt) {
      err.textContent = 'The arrival is earlier than the departure. Check the date and time.';
      return;
    }
  }
  if (r.lat === null && !confirm('Save without a position?')) return;

  const id = editing?.id || store.newId();
  const entry = {
    id, rev: (editing?.rev || 0) + 1, kind,
    passageId: editing ? editing.passageId : kind === 'departure' ? id : passage?.id || '',
    shipOffset: editing ? editing.shipOffset : settings.shipOffset,
    time: r.time, lat: r.lat, lon: r.lon, values: r.values, sent: false,
  };
  const wasEditing = !!editing;
  const ok = save((s) => {
    s.entries = s.entries.filter((e) => e.id !== id);
    s.entries.push(entry);
    if (!wasEditing) delete s.drafts[kind];
    if (kind === 'departure' && (!wasEditing || s.passage?.id === id)) {
      s.passage = { id, from: r.values.place || '', to: r.values.destination || '', departedAt: r.time };
    }
    if (kind === 'arrival' && !wasEditing) s.passage = null;
  });
  if (!ok) return;
  toast(wasEditing ? 'Changes saved' : `${SCHEMA[kind].title} entry saved`);
  editing = null;
  if (wasEditing) openLog(); else if (kind === 'departure') openForm('underway'); else openLog();
  runSync();
}

/* ── Log list ── */
function showLog() {
  const list = [...store.get().entries].sort((a, b) => b.time.localeCompare(a.time));
  const box = $('log-list');
  box.replaceChildren(...list.map((e) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = `row ${e.kind}`;
    const v = e.values;
    const facts = e.kind === 'underway'
      ? [v.cog !== undefined && `COG ${v.cog}°`, v.sog !== undefined && `${v.sog} kn`,
        v.tws !== undefined && `wind ${v.tws} kn${v.twd !== undefined ? ` from ${v.twd}°` : ''}`, v.baro !== undefined && `${v.baro} mb`]
      : [v.place, e.kind === 'departure' && v.destination && `to ${v.destination}`];
    const lines = [
      ['strong', `${SCHEMA[e.kind].title}${e.sent ? '' : ' (waiting)'}`],
      ['span', shipText(e.time, e.shipOffset)],
      ['span', e.lat === null ? 'No position' : formatPosition(e.lat, e.lon)],
      ['span', facts.filter(Boolean).join(', ')],
    ];
    b.append(...lines.filter(([, t]) => t).map(([tag, t]) => Object.assign(document.createElement(tag), { textContent: t })));
    b.onclick = () => openForm(e.kind, e);
    return b;
  }));
  $('log-empty').hidden = list.length > 0;
}
function openLog() { tab = 'log'; editing = null; gpsRun++; showLog(); show(); scrollTo(0, 0); }

/* ── Settings ── */
function openSettings() {
  tab = 'settings'; editing = null; gpsRun++;
  const { settings } = store.get();
  $('set-url').value = settings.url;
  $('set-key').value = settings.key;
  $('set-night').checked = settings.night;
  const sel = $('set-offset');
  if (!sel.options.length) {
    for (let m = -720; m <= 840; m += 30) sel.add(new Option(offsetName(m), m));
  }
  if (![...sel.options].some((o) => Number(o.value) === settings.shipOffset)) {
    sel.add(new Option(offsetName(settings.shipOffset), settings.shipOffset));
  }
  sel.value = settings.shipOffset;
  zoneNote();
  show();
  scrollTo(0, 0);
}
function zoneNote() {
  const same = phoneOffset() === store.get().settings.shipOffset;
  $('zone-note').textContent = same ? 'Matches this phone.' : `This phone is on ${offsetName(phoneOffset())}.`;
}
async function connect({ url, key }) {
  const note = $('setup-note');
  if (!validUrl(url)) { note.textContent = 'The address should start with https://script.google.com/ and end with /exec.'; return; }
  if (!save((s) => { s.settings.url = url; s.settings.key = key; })) return;
  $('set-url').value = url;
  $('set-key').value = key;
  note.textContent = 'Testing the connection…';
  try {
    const r = await testConnection();
    note.textContent = `Connected to "${r.sheet}".`;
    runSync();
  } catch (e) { note.textContent = `Saved, but not working yet. ${e.message}`; }
  header();
}
function endScan() {
  stopScan?.();
  stopScan = null;
  $('scanner').hidden = true;
  $('scan').textContent = 'Scan setup code';
}
async function toggleScan() {
  if (!$('scanner').hidden) { endScan(); return; }
  $('scanner').hidden = false;
  $('scan').textContent = 'Stop camera';
  $('setup-note').textContent = 'On the laptop, open the Sheet and choose Logbook, then Phone setup QR.';
  try {
    const stop = await scan($('video'),
      (found) => { endScan(); connect(found); },
      () => { $('setup-note').textContent = "That isn't the logbook setup code."; });
    if ($('scanner').hidden) stop(); else stopScan = stop;
  } catch {
    endScan();
    $('setup-note').textContent = 'The camera is blocked. Allow it in iPhone Settings, or type the details below.';
  }
}

/* ── Navigation ── */
function show() {
  if (tab !== 'settings') endScan();
  $('form-screen').hidden = !isForm(tab);
  $('log-screen').hidden = tab !== 'log';
  $('settings-screen').hidden = tab !== 'settings';
  $('title').textContent = editing ? `Edit ${SCHEMA[tab].title.toLowerCase()}`
    : isForm(tab) ? SCHEMA[tab].title : tab === 'log' ? 'Log' : 'Settings';
  document.querySelectorAll('nav button').forEach((b) => {
    if (b.dataset.tab === tab && !editing) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
  });
  header();
}
function go(t) {
  if (editing && touched && !confirm('Leave without saving your changes?')) return;
  if (t === 'log') openLog(); else if (t === 'settings') openSettings(); else openForm(t);
}

document.querySelectorAll('nav button').forEach((b) => { b.onclick = () => go(b.dataset.tab); });
entryForm.addEventListener('submit', submit);
entryForm.addEventListener('input', () => { if (editing) touched = true; else keepDraft(); });
entryForm.addEventListener('click', (e) => {
  if (e.target.id === 'gps') fillGps(true);
  if (e.target.id === 'cancel-edit') go('log');
});
$('draft-clear').onclick = () => { if (save((s) => { delete s.drafts[tab]; })) openForm(tab); };
$('sync').onclick = () => (store.get().settings.url ? runSync(true) : go('settings'));
$('scan').onclick = toggleScan;
$('connect').onclick = () => connect({ url: $('set-url').value.trim(), key: $('set-key').value.trim() });
$('set-offset').onchange = (e) => { save((s) => { s.settings.shipOffset = Number(e.target.value); }); zoneNote(); };
$('set-night').onchange = (e) => { save((s) => { s.settings.night = e.target.checked; }); header(); };

addEventListener('online', () => runSync());
setInterval(() => { if (store.waiting().length && !document.hidden) runSync(); }, 60000);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { endScan(); return; }
  // Coming back to an untouched form: bring its time and position up to date.
  if (isForm(tab) && !touched && !editing) openForm(tab);
  runSync();
});

navigator.storage?.persist?.().catch(() => {});
navigator.serviceWorker?.register('sw.js').catch(() => {});
if (store.get().settings.url) openForm(store.get().passage ? 'underway' : 'departure'); else openSettings();
runSync();
