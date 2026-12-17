/*
 * Times are stored in UTC. The screen shows ship's time: a fixed offset you
 * choose in Settings, so the phone changing zone never moves your log.
 */
const pad = (n) => String(n).padStart(2, '0');

export const phoneOffset = () => -new Date().getTimezoneOffset();

/** UTC ISO string -> value for <input type="datetime-local"> in ship's time. */
export const toShipInput = (iso, offset) =>
  new Date(Date.parse(iso) + offset * 60000).toISOString().slice(0, 16);

/** datetime-local value in ship's time -> UTC ISO string, or null. */
export function fromShipInput(value, offset) {
  const ms = Date.parse(`${value.slice(0, 16)}:00Z`);
  return Number.isNaN(ms) ? null : new Date(ms - offset * 60000).toISOString();
}

export function offsetName(offset) {
  if (!offset) return 'UTC';
  const a = Math.abs(offset);
  return `UTC${offset < 0 ? '−' : '+'}${Math.floor(a / 60)}${a % 60 ? `:${pad(a % 60)}` : ''}`;
}

export const shipClock = (iso, offset) => toShipInput(iso, offset).slice(11);
export const shipText = (iso, offset) =>
  `${toShipInput(iso, offset).replace('T', ' ')} (${offsetName(offset)})`;
