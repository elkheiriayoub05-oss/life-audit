// Saves the app's data in the page's private database, one small document per thing.
// Changes that can't be sent yet (no signal in the store) wait here and go out later.
import { emptyState } from './logic.js';

const PARTS = ['app', 'pantry', 'extras', 'meals', 'recipes', 'blocks', 'logs'];
const WAITING = 'grocery-waiting';
const sorted = v => Array.isArray(v) ? v.map(sorted) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).filter(k => v[k] !== undefined).sort().map(k => [k, sorted(v[k])])) : v;
const text = v => JSON.stringify(sorted(v));
const wait = ms => new Promise(r => setTimeout(r, ms));

function toDocs(s) {
  const docs = new Map([['app/profile', s.profile], ['app/routine', s.routine], ['app/ticks', { on: Object.keys(s.ticks) }], ['app/chat', { items: s.chat.slice(-60) }], ['app/flags', { welcomed: !!s.welcomed }]]);
  for (const part of ['pantry', 'extras', 'meals', 'recipes', 'blocks', 'logs']) for (const x of s[part]) docs.set(`${part}/${x.id}`, x);
  return docs;
}
function toState(docs) {
  const s = emptyState();
  Object.assign(s.profile, docs.get('app/profile'));
  const r = docs.get('app/routine'); if (r) s.routine = { eat: { ...s.routine.eat, ...r.eat }, goals: { ...s.routine.goals, ...r.goals }, set: !!r.set, ...(r.about && { about: r.about }), ...(r.eatDays && { eatDays: r.eatDays }), ...(r.prepAt && { prepAt: r.prepAt }) };
  s.ticks = Object.fromEntries((docs.get('app/ticks')?.on || []).map(k => [k, true]));
  s.chat = [...(docs.get('app/chat')?.items || [])];
  s.welcomed = !!docs.get('app/flags')?.welcomed;
  for (const [path, x] of docs) { const part = path.split('/')[0]; if (part !== 'app') s[part].push(x); }
  return structuredClone(s);
}

/** onState(state) when data arrives; onStatus({ready, waiting, problem}) when saving changes. */
export function openStore(db, onState, onStatus) {
  const snaps = {}, remote = new Map();
  let waiting = new Map(), running = false, problem = '', fresh = false;
  try { waiting = new Map(JSON.parse(localStorage.getItem(WAITING)) || []); } catch { /* none kept */ }
  const status = () => onStatus({ ready: PARTS.every(p => snaps[p]), fresh, waiting: waiting.size, problem });
  const keep = () => { try { if (waiting.size) localStorage.setItem(WAITING, JSON.stringify([...waiting])); else localStorage.removeItem(WAITING); } catch { /* fine without */ } };
  const merged = () => { const m = new Map(remote); for (const [p, v] of waiting) if (v === null) m.delete(p); else m.set(p, v); return m; };

  function arrive() {
    if (!PARTS.every(p => snaps[p])) return;
    fresh = PARTS.every(p => !snaps[p].metadata.fromCache);
    if (!running) {
      remote.clear();
      for (const p of PARTS) for (const d of snaps[p].docs) remote.set(`${p}/${d.id}`, d.data());
      onState(toState(merged()), fresh);
    }
    status();
    if (waiting.size) send();
  }
  for (const p of PARTS) db.collection(p).limit(1000).onSnapshot(
    s => { snaps[p] = s; arrive(); },
    e => { problem = e.code === 'revoked' ? 'closed' : 'read'; status(); });

  async function send() {
    if (running) return;
    running = true;
    let pause = 1500;
    while (waiting.size) {
      const batch = [...waiting].slice(0, 4);
      const results = await Promise.all(batch.map(async ([path, v]) => {
        try { await (v === null ? db.doc(path).delete() : db.doc(path).set(structuredClone(v))); return null; }
        catch (e) { return e?.code || 'unavailable'; }
      }));
      let failed = '';
      results.forEach((code, i) => {
        const [path, v] = batch[i];
        if (code) { failed = failed && failed !== 'unavailable' ? failed : code; return; }
        if (v === null) remote.delete(path); else remote.set(path, v);
        if (waiting.get(path) === v) waiting.delete(path); // unless it changed again meanwhile
      });
      keep();
      problem = failed === 'quota_exceeded' ? 'full' : failed ? 'write' : '';
      status();
      if (failed && !['unavailable', 'resource_exhausted'].includes(failed)) break; // trying again can't help
      if (failed) { await wait(pause); pause = Math.min(pause * 2, 30000); } else pause = 1500;
    }
    running = false;
    if (!waiting.size) arrive();
  }

  return {
    save(state) {
      const want = toDocs(state), have = merged();
      for (const [p, v] of want) if (!have.has(p) || text(have.get(p)) !== text(v)) waiting.set(p, structuredClone(v));
      for (const p of have.keys()) if (!want.has(p) && !p.startsWith('app/')) waiting.set(p, null);
      keep(); status(); send();
    },
  };
}
