/*
 * Sends waiting entries to the Sheet. The Sheet files each one by its id, so a
 * repeat after a dropped connection updates the same row, never adds another.
 */
import * as store from './store.js';

let running = false;

async function call(body) {
  const { url, key } = store.get().settings;
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 30000);
  try {
    // text/plain avoids a CORS preflight, which Apps Script can't answer.
    const res = await fetch(url, {
      method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ ...body, key }), signal: ctl.signal,
    });
    const text = await res.text();
    let out;
    try { out = JSON.parse(text); } catch {
      throw new Error('The Sheet sent back a web page instead of data. Check the deployment is set to "Anyone".');
    }
    if (!out.ok) throw new Error(out.error || 'The Sheet refused the entry.');
    return out;
  } catch (e) {
    if (e.name === 'AbortError' || e instanceof TypeError) throw new Error('No connection to the Sheet.');
    throw e;
  } finally { clearTimeout(timer); }
}

export const testConnection = () => call({ action: 'status' });

/** Sends everything waiting, then checks which passage is open. Returns an error message or ''. */
export async function sync(onChange) {
  const { url, key } = store.get().settings;
  if (running || !url || !key) return '';
  running = true;
  onChange(true);
  let problem = '';
  try {
    let next;
    while ((next = store.waiting()[0])) {
      const { sent, ...entry } = next;
      await call({ action: 'log', entry });
      store.update((s) => {
        // If it was edited while being sent, the newer version still has to go.
        const e = s.entries.find((x) => x.id === entry.id);
        if (e && e.rev === entry.rev) e.sent = true;
      });
      onChange(true);
    }
    // With nothing waiting, the Sheet knows best: another phone may have departed or arrived.
    const before = store.get();
    const { passage } = await call({ action: 'status' });
    if (store.get() === before) store.update((s) => { s.passage = passage || null; });
  } catch (e) { problem = e.message; }
  running = false;
  onChange(false, problem);
  return problem;
}
