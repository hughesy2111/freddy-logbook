/*
 * Every field in the logbook, in the order it appears on the phone.
 * To add or rename one, change it here AND in the matching list in
 * apps-script/Code.gs (tests/backend.test.js fails if the two disagree).
 *
 * type:  number | text | area | choice | clock (HH:MM) | datetime | check
 * carry: true = start from the last entry's value (always shown as carried)
 */
const pct = { type: 'number', min: 0, max: 100, unit: '%' };
const hours = { type: 'number', min: 0, max: 99999, unit: 'h' };
const revs = { type: 'number', min: 0, max: 5000, unit: 'rpm' };
const deg = { type: 'number', min: 0, max: 360, unit: '°' };
const baro = { key: 'baro', label: 'Barometer', type: 'number', min: 870, max: 1085, unit: 'mb' };
const log = { key: 'log', label: 'Log reading', type: 'number', min: 0, max: 999999, unit: 'nm' };
const battery = { key: 'battery', label: 'Battery', ...pct };
const notes = { key: 'notes', label: 'Notes', type: 'area' };

const engineHours = { title: 'Engine hours', fields: [
  { key: 'engPort', label: 'Port', ...hours },
  { key: 'engStbd', label: 'Starboard', ...hours },
  { key: 'genHours', label: 'Generator', ...hours },
] };
const tanks = { title: 'Tanks and power', fields: [
  { key: 'fuelPort', label: 'Fuel, port', ...pct },
  { key: 'fuelStbd', label: 'Fuel, starboard', ...pct },
  { key: 'waterPort', label: 'Water, port', ...pct },
  { key: 'waterStbd', label: 'Water, starboard', ...pct },
  battery,
] };

export const SCHEMA = {
  departure: { title: 'Departing', save: 'Save departure', sections: [
    { title: 'Passage', fields: [
      { key: 'place', label: 'Leaving from', type: 'text' },
      { key: 'destination', label: 'Going to', type: 'text' },
      { key: 'eta', label: 'ETA', type: 'datetime' },
      { key: 'crew', label: 'Crew aboard', type: 'text', carry: true },
      log,
    ] },
    engineHours,
    tanks,
    { title: 'Tides', fields: [
      { key: 'hwTime', label: 'High water', type: 'clock' },
      { key: 'hwHeight', label: 'High water height', type: 'number', min: -20, max: 60, unit: 'ft' },
      { key: 'lwTime', label: 'Low water', type: 'clock' },
      { key: 'lwHeight', label: 'Low water height', type: 'number', min: -20, max: 60, unit: 'ft' },
    ] },
    { title: 'Weather', fields: [
      baro,
      { key: 'forecast', label: 'Forecast', type: 'area' },
    ] },
    { title: 'Before you go', fields: [
      { key: 'chkBilges', label: 'Bilges checked', type: 'check' },
      { key: 'chkHatches', label: 'Hatches closed', type: 'check' },
      { key: 'chkLights', label: 'Nav lights working', type: 'check' },
      { key: 'chkRaft', label: 'Liferaft ready', type: 'check' },
    ] },
    { title: 'Notes', fields: [notes] },
  ] },

  underway: { title: 'Underway', save: 'Save entry', sections: [
    { title: 'Course and speed', fields: [
      { key: 'steered', label: 'Course steered', ...deg },
      { key: 'cog', label: 'Course over ground', ...deg },
      { key: 'sog', label: 'Speed over ground', type: 'number', min: 0, max: 40, unit: 'kn' },
      log,
    ] },
    { title: 'Wind and weather', fields: [
      { key: 'tws', label: 'True wind speed', type: 'number', min: 0, max: 200, unit: 'kn' },
      { key: 'twd', label: 'True wind from', ...deg },
      baro,
      { key: 'sea', label: 'Sea state', type: 'choice', carry: true,
        options: ['Calm', 'Smooth', 'Slight', 'Moderate', 'Rough', 'Very rough', 'High'] },
      { key: 'vis', label: 'Visibility', type: 'choice', carry: true,
        options: ['Good', 'Moderate', 'Poor', 'Very poor'] },
    ] },
    { title: 'Sails', fields: [
      { key: 'main', label: 'Main', type: 'choice', carry: true, options: ['Down', 'Full', 'Reef 1', 'Reef 2'] },
      { key: 'genoa', label: 'Genny', type: 'choice', carry: true, options: ['Furled', 'Full', 'Reef 1', 'Reef 2'] },
      { key: 'otherSail', label: 'Other sail', type: 'text', carry: true },
    ] },
    { title: 'Engines and power', fields: [
      { key: 'rpmPort', label: 'Revs, port', ...revs },
      { key: 'rpmStbd', label: 'Revs, starboard', ...revs },
      battery,
    ] },
    { title: 'Watch', fields: [
      { key: 'watch', label: 'On watch', type: 'text', carry: true },
      notes,
    ] },
  ] },

  arrival: { title: 'Arrival', save: 'Save arrival', sections: [
    { title: 'Passage', fields: [{ key: 'place', label: 'Arrived at', type: 'text' }, log] },
    engineHours,
    tanks,
    { title: 'Notes', fields: [notes] },
  ] },
};

export const fieldsOf = (kind) => SCHEMA[kind].sections.flatMap((s) => s.fields);
