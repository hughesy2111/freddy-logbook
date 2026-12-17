/* Draws one entry form from the schema, and reads it back with checks. */
import { SCHEMA, fieldsOf } from './schema.js';
import { toShipInput, fromShipInput, shipClock, offsetName } from './time.js';
import { toDegMin, parseDegMin } from './position.js';

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

function fieldHtml(f, prev) {
  const id = `f-${f.key}`;
  const was = prev?.values[f.key];
  const hint = was !== undefined && was !== '' && f.type === 'number'
    ? `<span class="was">last ${esc(was)}</span>` : '';
  const label = `<label for="${id}">${f.label}${hint}</label>`;
  switch (f.type) {
    case 'number':
      return `<div class="field">${label}<div class="unit"><input id="${id}" name="${f.key}" type="text" inputmode="${f.min < 0 ? 'text' : 'decimal'}" autocomplete="off"><span>${f.unit}</span></div></div>`;
    case 'choice':
      return `<fieldset class="field wide choice"><legend>${f.label}</legend><div>${f.options.map((o, i) =>
        `<input type="radio" id="${id}-${i}" name="${f.key}" value="${o}"><label for="${id}-${i}">${o}</label>`).join('')}</div></fieldset>`;
    case 'check':
      return `<div class="field check"><input id="${id}" name="${f.key}" type="checkbox"><label for="${id}">${f.label}</label></div>`;
    case 'area':
      return `<div class="field wide">${label}<textarea id="${id}" name="${f.key}" rows="3"></textarea></div>`;
    default: {
      const type = { clock: 'time', datetime: 'datetime-local', text: 'text' }[f.type];
      return `<div class="field${f.type === 'clock' ? '' : ' wide'}">${label}<input id="${id}" name="${f.key}" type="${type}" autocomplete="off"></div>`;
    }
  }
}

const axisHtml = (axis, label, [a, b]) => `
  <div class="axis" role="group" aria-label="${label}"><span>${label}</span>
    <input name="${axis}Deg" inputmode="numeric" autocomplete="off" aria-label="${label} degrees" maxlength="3"><i>°</i>
    <input name="${axis}Min" inputmode="decimal" autocomplete="off" aria-label="${label} minutes" maxlength="7"><i>'</i>
    <select name="${axis}Hemi" aria-label="${label} hemisphere"><option>${a}</option><option>${b}</option></select>
  </div>`;

export function render(form, kind, { offset, prev, editing }) {
  const s = SCHEMA[kind];
  form.innerHTML = `
    <section class="fix">
      <div class="field wide"><label for="f-time">Date and time <span class="was">ship's time, ${offsetName(offset)}</span></label>
        <input id="f-time" name="time" type="datetime-local"></div>
      ${axisHtml('lat', 'Lat', ['N', 'S'])}${axisHtml('lon', 'Long', ['W', 'E'])}
      <div class="gps"><p id="gps-note" role="status"></p><button type="button" id="gps" class="quiet">Refresh position</button></div>
    </section>
    ${s.sections.map((sec) => `<section><h2>${sec.title}</h2><div class="grid">${sec.fields.map((f) => fieldHtml(f, prev)).join('')}</div></section>`).join('')}
    <p id="form-error" class="error" role="alert"></p>
    <button type="submit" class="primary">${editing ? 'Save changes' : s.save}</button>
    ${editing ? '<button type="button" id="cancel-edit" class="quiet full">Cancel editing</button>' : ''}`;
}

export function setPosition(form, lat, lon) {
  for (const [axis, v] of [['lat', lat], ['lon', lon]]) {
    const p = v === null || v === undefined ? null : toDegMin(v, axis);
    form.elements[`${axis}Deg`].value = p ? p.deg : '';
    form.elements[`${axis}Min`].value = p ? p.min : '';
    if (p) form.elements[`${axis}Hemi`].value = p.hemi;
  }
}

export const setTime = (form, iso, offset) => { form.elements.time.value = toShipInput(iso, offset); };

export function setValues(form, kind, values, offset) {
  for (const f of fieldsOf(kind)) {
    const v = values[f.key];
    if (v === undefined || v === '') continue;
    const el = form.elements[f.key];
    if (f.type === 'check') el.checked = v === true;
    else if (f.type === 'datetime') el.value = toShipInput(v, offset);
    else el.value = v;
  }
}

/** Copies steady values forward and says so, so nobody mistakes them for fresh ones. */
export function carryOver(form, kind, prev, offset) {
  for (const f of fieldsOf(kind).filter((x) => x.carry)) {
    const v = prev.values[f.key];
    if (v === undefined || v === '') continue;
    form.elements[f.key].value = v;
    const where = form.querySelector(f.type === 'choice' ? `[name="${f.key}"]` : `#f-${f.key}`).closest('.field');
    where.querySelector('legend, label').insertAdjacentHTML('beforeend',
      `<span class="was">from ${shipClock(prev.time, offset)}, check it</span>`);
  }
}

/** Raw contents, for saving a half-finished form. */
export function snapshot(form) {
  const out = {};
  for (const el of form.elements) {
    if (!el.name || (el.type === 'radio' && !el.checked)) continue;
    out[el.name] = el.type === 'checkbox' ? el.checked : el.value;
  }
  return out;
}

export function restore(form, snap) {
  for (const [name, v] of Object.entries(snap)) {
    const el = form.elements[name];
    if (!el) continue;
    if (el.type === 'checkbox') el.checked = v; else el.value = v;
  }
}

/** -> { time, lat, lon, values } or { error, field } */
export function read(form, kind, offset) {
  const e = form.elements;
  const time = e.time.value ? fromShipInput(e.time.value, offset) : null;
  if (!time) return { error: 'Enter the date and time.', field: e.time };
  if (Date.parse(time) > Date.now() + 10 * 60000) {
    return { error: "That time is in the future. Check it against ship's time.", field: e.time };
  }
  const pos = {};
  for (const axis of ['lat', 'lon']) {
    const r = parseDegMin({ deg: e[`${axis}Deg`].value, min: e[`${axis}Min`].value, hemi: e[`${axis}Hemi`].value }, axis);
    if (r.error) return { error: r.error, field: e[`${axis}Min`] };
    pos[axis] = r.value;
  }
  if ((pos.lat === null) !== (pos.lon === null)) {
    return { error: 'Enter both latitude and longitude, or leave both blank.', field: e[pos.lat === null ? 'latDeg' : 'lonDeg'] };
  }
  const values = {};
  for (const f of fieldsOf(kind)) {
    const el = e[f.key];
    if (f.type === 'check') { values[f.key] = el.checked; continue; }
    const raw = el.value.trim();
    if (!raw) continue;
    if (f.type === 'number') {
      const n = /^-?(\d+[.,]?\d*|[.,]\d+)$/.test(raw) ? Number(raw.replace(',', '.')) : NaN;
      if (Number.isNaN(n)) return { error: `${f.label} must be a number.`, field: el };
      if (n < f.min || n > f.max) return { error: `${f.label} should be between ${f.min} and ${f.max}.`, field: el };
      values[f.key] = n;
    } else values[f.key] = f.type === 'datetime' ? fromShipInput(raw, offset) : raw;
  }
  return { time, ...pos, values };
}
