/*
 * What the phone keeps. Every entry is written here first, then sent.
 * entry = { id, rev, kind, passageId, time, shipOffset, lat, lon, values, sent }
 */
import { phoneOffset } from './time.js';

const KEY = 'freddy-logbook';
const KEEP_SENT = 300;
const blank = () => ({
  settings: { url: '', key: '', shipOffset: phoneOffset(), night: false },
  passage: null, // { id, from, to, departedAt }
  entries: [],
  drafts: {},
});

let state = load();

function load() {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY));
    const b = blank();
    return saved ? { ...b, ...saved, settings: { ...b.settings, ...saved.settings } } : b;
  } catch { return blank(); }
}

export const get = () => state;

/** Applies a change and saves it. Throws, leaving state as it was, if the phone refuses. */
export function update(change) {
  const next = structuredClone(state);
  change(next);
  const sent = next.entries.filter((e) => e.sent).sort((a, b) => b.time.localeCompare(a.time));
  const drop = new Set(sent.slice(KEEP_SENT).map((e) => e.id));
  next.entries = next.entries.filter((e) => !drop.has(e.id));
  localStorage.setItem(KEY, JSON.stringify(next));
  state = next;
}

export const waiting = () => state.entries.filter((e) => !e.sent);
export const latest = (kind) => state.entries
  .filter((e) => e.kind === kind)
  .sort((a, b) => b.time.localeCompare(a.time))[0];
export const newId = () => {
  const b = crypto.getRandomValues(new Uint8Array(10));
  return [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
};
