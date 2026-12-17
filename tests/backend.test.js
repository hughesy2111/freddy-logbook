const test = require('node:test');
const assert = require('node:assert/strict');
const { load, row } = require('./fake-sheets.js');

const entry = (kind, id, time, values = {}, more = {}) => ({ action: 'log',
  entry: { id, rev: 1, kind, passageId: 'd1', shipOffset: -300, time, lat: 31.140833, lon: -81.5, values, ...more } });

test('phone form and Sheet columns agree', async () => {
  const { SCHEMA, fieldsOf } = await import('../js/schema.js');
  const b = load();
  for (const kind of Object.keys(SCHEMA)) {
    assert.deepEqual([...b.run(`SHEETS.${kind}.fields.map(function(c){return c[0]})`)].sort(), fieldsOf(kind).map((f) => f.key).sort());
  }
});

test('a passage from departure to summary', () => {
  const b = load();
  let r = b.post(entry('departure', 'd1', '2026-12-17T22:00:00.000Z', { place: 'St Simons', destination: 'Fort Lauderdale',
    log: 1000, engPort: 500, engStbd: 510.5, genHours: 90, fuelPort: 90, fuelStbd: 80, waterPort: 40, baro: 1020, chkRaft: true }));
  assert.equal(r.ok, true, r.error);
  assert.equal(r.passage.id, 'd1');
  assert.equal(row(b.sheets.Departures, 0)["Ship's time"], '2026-12-17 17:00 (UTC−5)');
  assert.equal(row(b.sheets.Departures, 0).Position, "31° 08.45' N, 81° 30.00' W");
  b.post(entry('underway', 'u1', '2026-12-18T02:00:00.000Z', { tws: 18, baro: 1012 }));
  b.post(entry('underway', 'u2', '2026-12-18T03:00:00.000Z', { tws: 25, baro: 1009 }));
  r = b.post(entry('arrival', 'a1', '2026-12-19T22:00:00.000Z', { place: 'Lake Worth', log: 1288, engPort: 506.2, engStbd: 511, genHours: 92, fuelPort: 70, fuelStbd: 75, waterPort: 95 }));
  assert.equal(r.passage, null);
  const s = row(b.sheets.Summary, 0);
  assert.equal(s['Duration (h)'], 48);
  assert.equal(s['Distance (nm)'], 288);
  assert.equal(s['Average speed (kn)'], 6);
  assert.equal(s['Engine port (h)'], 6.2);
  assert.equal(s['Fuel port used (%)'], 20);
  assert.equal(s['Water port used (%)'], '', 'refilled on the way, so blank');
  assert.equal(s['Log entries'], 2);
  assert.equal(s['Max wind (kn)'], 25);
  assert.equal(s['Lowest barometer (mb)'], 1009);
  assert.equal(s.To, 'Lake Worth');
});

test('repeats and edits update the same row, and your own columns survive', () => {
  const b = load();
  const sh = b.sheets.Underway;
  b.post(entry('underway', 'u1', '2026-12-18T02:00:00.000Z', { sog: 6 }));
  sh.d[0].push('My column'); sh.d[1].push('mine');
  b.post(entry('underway', 'u1', '2026-12-18T02:00:00.000Z', { cog: 190 }));
  assert.equal(sh.getLastRow(), 2);
  assert.equal(row(sh, 0)['Speed over ground (kn)'], '');
  assert.equal(row(sh, 0)['Course over ground (°)'], 190);
  assert.equal(row(sh, 0)['My column'], 'mine');
});

test('refuses a wrong key, odd kinds and bad data; text cannot become a formula', () => {
  const b = load();
  assert.match(b.post({ ...entry('underway', 'u1', '2026-12-18T02:00:00Z'), key: 'x' }).error, /Wrong key/);
  assert.equal(b.post(entry('constructor', 'u1', '2026-12-18T02:00:00Z')).ok, false);
  assert.equal(b.post(entry('underway', 'u1', 'rubbish')).ok, false);
  assert.equal(JSON.parse(b.raw('not json')).ok, false);
  b.post(entry('underway', 'u1', '2026-12-18T02:00:00Z', { notes: '=IMPORTXML("x")' }));
  assert.equal(row(b.sheets.Underway, 0).Notes[0], ' ');
});

test('no position stays blank, and zero readings are kept', () => {
  const b = load();
  b.post(entry('underway', 'u1', '2026-12-18T02:00:00Z', { tws: 0, rpmPort: 0 }, { lat: null, lon: null }));
  const r = row(b.sheets.Underway, 0);
  assert.equal(r.Position, ''); assert.equal(r.Latitude, ''); assert.equal(r['True wind speed (kn)'], 0);
});

test('positions and ship\'s time convert both ways', async () => {
  const p = await import('../js/position.js');
  const t = await import('../js/time.js');
  assert.deepEqual(p.toDegMin(-81.99999, 'lon'), { deg: '82', min: '00.00', hemi: 'W' });
  assert.equal(p.parseDegMin({ deg: '31', min: '08.45', hemi: 'S' }, 'lat').value, -31.140833);
  assert.equal(p.parseDegMin({ deg: '0', min: '30', hemi: 'N' }, 'lat').value, 0.5);
  for (const bad of [['31', '75'], ['91', '0'], ['90', '1'], ['31', ''], ['', '5'], ['x', '5']]) {
    assert.ok(p.parseDegMin({ deg: bad[0], min: bad[1], hemi: 'N' }, 'lat').error, bad.join());
  }
  assert.equal(t.fromShipInput('2026-12-17T23:30', -300), '2026-12-18T04:30:00.000Z');
  assert.equal(t.toShipInput('2026-12-18T04:30:00.000Z', -300), '2026-12-17T23:30');
  assert.equal(t.offsetName(-210), 'UTC−3:30');
});
