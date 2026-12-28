// The calendar: sleep, work, training, stretching and eating times, what got done, and the numbers for the graphs. No screens, no network.
import { WEEKDAYS, addDays, isDate, macrosOf, resizeMeals, setProfile, todayStr, weekday } from './logic.js';

export const KINDS = { sleep: 'Sleep', work: 'Work', train: 'Training', stretch: 'Stretching', other: 'Something else' };
export const EATS = { breakfast: 'Breakfast', lunch: 'Lunch', snack: 'Snack', dinner: 'Dinner' };
export const mins = t => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };
export const clock = n => { const x = ((Math.round(n) % 1440) + 1440) % 1440; return `${String(Math.floor(x / 60)).padStart(2, '0')}:${String(x % 60).padStart(2, '0')}`; };
const isTime = t => typeof t === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(t);
const LATE = 240; // before 4 in the morning still belongs to the evening before
export const lasts = b => ((mins(b.to) - mins(b.from) + 1440) % 1440);
const dayList = v => WEEKDAYS.filter(w => (Array.isArray(v) ? v : []).some(d => String(d).toLowerCase().startsWith(w.toLowerCase().slice(0, 3))));

/** Add or change something on the calendar: every week on days, or once on a date. */
export function saveBlock(state, b) {
  if (!KINDS[b.kind]) throw new Error('Pick what it is.');
  if (!isTime(b.from) || !isTime(b.to)) throw new Error('Fill in both times.');
  if (b.from === b.to) throw new Error('The start and end are the same time.');
  const date = isDate(b.date) ? b.date : null, days = date ? [] : dayList(b.days);
  if (!date && !days.length) throw new Error('Pick at least one day.');
  const clean = { id: b.id || crypto.randomUUID(), kind: b.kind, title: String(b.title || '').trim().slice(0, 80), days, date, from: b.from, to: b.to };
  const at = state.blocks.findIndex(x => x.id === clean.id);
  if (at < 0) state.blocks.push(clean); else state.blocks[at] = clean;
  return clean;
}
export const removeBlock = (state, id) => { state.blocks = state.blocks.filter(b => b.id !== id); };
/** When a meal is eaten: its own time, else that weekday's, else the usual one. */
export const eatTime = (state, m) => m.time || state.routine.eatDays?.[weekday(m.date)]?.[m.slot] || state.routine.eat[m.slot];
/** eatDays: { Friday: { lunch: '17:00' } } for weekdays that run differently. */
export function setRoutine(state, { eat, goals, eatDays } = {}) {
  for (const [d, times] of Object.entries(eatDays || {})) if (WEEKDAYS.includes(d)) for (const k of Object.keys(EATS)) if (isTime(times?.[k])) ((state.routine.eatDays ||= {})[d] ||= {})[k] = times[k];
  for (const k of Object.keys(EATS)) if (isTime(eat?.[k])) state.routine.eat[k] = eat[k];
  for (const [k, max] of [['kcal', 10000], ['protein', 500]]) if (goals && goals[k] !== undefined) { const n = Math.round(Number(goals[k])); state.routine.goals[k] = n > 0 && n <= max ? n : null; }
  state.routine.set = true;
}
/** Eating times spread over the hours someone is awake. */
export function suggestEating(wake, bed) {
  const w = mins(wake), awake = (mins(bed) - w + 1440) % 1440 || 960, r = n => clock(Math.round((w + n) / 15) * 15);
  const dinner = awake - 210, breakfast = 45, lunch = breakfast + (dinner - breakfast) * 0.42;
  return { breakfast: r(breakfast), lunch: r(lunch), snack: r(lunch + (dinner - lunch) * 0.55), dinner: r(dinner) };
}

// ---------- what got done ----------
export const logOf = (state, date) => state.logs.find(l => l.id === date) || { id: date, done: [], off: [], slept: null };
function logFor(state, date) { let l = state.logs.find(x => x.id === date); if (!l) state.logs.push(l = { id: date, done: [], off: [], slept: null }); return l; }
const put = (list, id, on) => on ? [...new Set([...list, id])] : list.filter(x => x !== id);
export function setDone(state, date, id, on) { const l = logFor(state, date); l.done = put(l.done, id, on); }
export function setOff(state, date, id, on) { const l = logFor(state, date); l.off = put(l.off, id, on); if (on) l.done = put(l.done, id, false); }
export function setSlept(state, date, hours) { if (hours === null) { logFor(state, date).slept = null; return; } const n = Number(hours); if (!(n >= 0 && n <= 24)) throw new Error('Hours should be between 0 and 24.'); logFor(state, date).slept = Math.round(n * 4) / 4; }

// ---------- one day ----------
const onDate = (state, date) => { const off = logOf(state, date).off; return state.blocks.filter(b => (b.date ? b.date === date : b.days.includes(weekday(date))) && !off.includes(b.id)); };
const startOf = b => mins(b.from) + (b.kind === 'sleep' && mins(b.from) < LATE ? 1440 : 0);
/** A short sleep, like one in a quiet part of a night shift. It counts, but it isn't the night. */
export const isNap = b => b.kind === 'sleep' && lasts(b) <= 180;
const napHours = (state, date) => [[date, 0], [addDays(date, -1), -1440]].flatMap(([d, shift]) => onDate(state, d).filter(isNap).filter(b => { const end = startOf(b) + lasts(b) + shift; return end > 0 && end <= 1440; })).reduce((n, b) => n + lasts(b) / 60, 0);
/** The sleep that ends on this date: { b, date it started, at } */
function wokeUp(state, date) {
  for (const night of [date, addDays(date, -1)]) for (const b of onDate(state, night)) if (b.kind === 'sleep' && !isNap(b)) {
    const end = startOf(b) + lasts(b), at = night === date ? end : end - 1440;
    if (at > 0 && at <= 1440 && (night === date ? end <= 1440 : end > 1440)) return { b, night, at };
  }
  return null;
}
export const plannedSleep = (state, date) => { const w = wokeUp(state, date), nap = napHours(state, date); return w || nap ? (w ? lasts(w.b) / 60 : 0) + nap : null; };
/** The day someone is still in: after midnight that is yesterday, until 4 or until a night shift ends. */
export function dayNow(state, now = new Date()) {
  const today = todayStr(now), before = addDays(today, -1), t = now.getHours() * 60 + now.getMinutes();
  return t < LATE || onDate(state, before).some(b => b.kind === 'work' && startOf(b) + lasts(b) - 1440 > t) ? before : today;
}
/** Everything on a day in order: { type: 'wake' | 'block' | 'meal', at, ... } */
export function dayItems(state, date) {
  const log = logOf(state, date), out = [], woke = wokeUp(state, date);
  if (woke) out.push({ type: 'wake', at: woke.at, hours: lasts(woke.b) / 60, nap: napHours(state, date), slept: log.slept });
  for (const b of onDate(state, date)) out.push({ type: 'block', at: startOf(b), block: b, done: log.done.includes(b.id) });
  for (const m of state.meals) if (m.date === date) { const t = mins(eatTime(state, m)); out.push({ type: 'meal', at: t < LATE ? t + 1440 : t, meal: m, macros: macrosOf(state, m) }); }
  return out.sort((a, b) => a.at - b.at || (a.type === 'wake' ? -1 : 0));
}
/** Coloured pieces of one calendar day from 0 to 1440 minutes: { kind, from, to } */
export function pieces(state, date) {
  const out = [];
  for (const [night, shift] of [[addDays(date, -1), -1440], [date, 0]]) for (const b of onDate(state, night)) {
    const from = Math.max(0, startOf(b) + shift), to = Math.min(1440, startOf(b) + lasts(b) + shift);
    if (to > from) out.push({ kind: b.kind, title: b.title || KINDS[b.kind], from, to });
  }
  return out.sort((a, b) => a.from - b.from);
}
export const ADD = (a, b) => ({ kcal: a.kcal + b.kcal, protein: a.protein + b.protein, carbs: a.carbs + b.carbs, fat: a.fat + b.fat });
const ZERO = { kcal: 0, protein: 0, carbs: 0, fat: 0 };
/** Macros of a day: everything planned or eaten, and only what was eaten. unknown = meals without numbers. */
export function dayMacros(state, date) {
  let all = ZERO, eaten = ZERO, unknown = 0, meals = 0;
  for (const m of state.meals) if (m.date === date) { const x = macrosOf(state, m); meals++; if (!x) { unknown++; continue; } all = ADD(all, x); if (m.status === 'done') eaten = ADD(eaten, x); }
  return { all, eaten, unknown, meals };
}

// ---------- one week ----------
export const weekStart = date => addDays(date, -((WEEKDAYS.indexOf(weekday(date)) + 6) % 7));
export function weekStats(state, start, today) {
  const days = [0, 1, 2, 3, 4, 5, 6].map(n => {
    const date = addDays(start, n), log = logOf(state, date), parts = pieces(state, date), on = onDate(state, date);
    const mark = kind => { const list = on.filter(b => b.kind === kind); return list.length ? (list.every(b => log.done.includes(b.id)) ? 'done' : date < today ? 'missed' : 'planned') : null; };
    const meals = state.meals.filter(m => m.date === date);
    return { date, parts, ...dayMacros(state, date), slept: log.slept, sleepPlan: plannedSleep(state, date), train: mark('train'), stretch: mark('stretch'), ate: meals.filter(m => m.status === 'done').length };
  });
  const hours = { sleep: 0, work: 0, move: 0, other: 0 };
  let covered = 0;
  for (const d of days) {
    for (const p of d.parts) hours[p.kind === 'train' || p.kind === 'stretch' ? 'move' : p.kind] += (p.to - p.from) / 60;
    let end = 0; for (const p of d.parts) { covered += Math.max(0, p.to - Math.max(end, p.from)); end = Math.max(end, p.to); }
  }
  hours.free = 168 - covered / 60;
  return { days, hours };
}

// ---------- planning it for someone from a few answers ----------
const SPREAD = { 2: ['Monday', 'Thursday'], 3: ['Monday', 'Wednesday', 'Friday'], 4: ['Monday', 'Tuesday', 'Thursday', 'Saturday'], 5: ['Monday', 'Tuesday', 'Wednesday', 'Friday', 'Saturday'] };
const PROTEIN = { muscle: 1.6, lose: 1.6, fit: 1.2 }; // grams per kg a day, common guides for active people
const wrap = n => ((n % 1440) + 1440) % 1440;
const hits = (a, aLen, b, bLen) => wrap(b - a) < aLen || wrap(a - b) < bLen;
/** a: { goal, kg, bed, wake, work: { days, from, to } | null, train: 0-5, when: 'morning' | 'after' | 'evening', stretch }. Replaces the weekly sleep, work, training and stretching; keeps single days and everything else. */
export function autoPlan(state, a) {
  if (!isTime(a.bed) || !isTime(a.wake) || a.bed === a.wake) throw new Error('Fill in when you sleep and wake up.');
  const work = a.work?.days?.length ? a.work : null;
  if (work && (!isTime(work.from) || !isTime(work.to) || work.from === work.to)) throw new Error('Fill in when work starts and ends.');
  const wake = mins(a.wake), bed = mins(a.bed), night = wrap(wake - bed), blocks = [{ kind: 'sleep', days: WEEKDAYS, from: a.bed, to: a.wake }];
  if (work) blocks.push({ kind: 'work', days: work.days, from: work.from, to: work.to });
  const workLen = work ? wrap(mins(work.to) - mins(work.from)) : 0;
  const late = work && mins(work.to) < mins(work.from); // a night shift also takes up the next morning
  // The first time that is free of sleep and work, with a little room around it.
  const spot = working => {
    const tries = { morning: [wake + 45], after: [working ? mins(work.to) + 45 : wake + 180], evening: [bed - 240] }[a.when] || [];
    const all = [...tries, ...(working ? [mins(work.to) + 45, mins(work.from) - 105] : []), wake + 180, wake + 45, bed - 240, bed - 150];
    const free = t => !hits(t - 15, 90, bed - 40, night + 40) && !((working || late) && hits(t - 15, 90, mins(work.from), workLen));
    return all.find(free);
  };
  const train = SPREAD[a.train] || [], on = train.filter(d => work?.days.includes(d)), off = train.filter(d => !on.includes(d)), times = [];
  let noRoom = false;
  for (const [days, working] of [[on, true], [off, false]]) if (days.length) {
    const t = spot(working);
    if (t == null) { noRoom = true; continue; }
    times.push(t); const same = blocks.find(b => b.kind === 'train' && b.from === clock(t));
    if (same) same.days = [...same.days, ...days]; else blocks.push({ kind: 'train', days, from: clock(t), to: clock(t + 60) });
  }
  if (a.stretch) blocks.push({ kind: 'stretch', days: WEEKDAYS, from: clock(bed - 30), to: clock(bed - 20) });
  // Eating stays out of training: after it when there is time before bed, otherwise before it.
  const eat = suggestEating(a.wake, a.bed);
  for (const k of Object.keys(eat)) for (let n = 0; n < 3; n++) {
    const t = mins(eat[k]), hit = times.find(x => hits(x - 15, 90, t, 1));
    if (hit == null) break;
    eat[k] = wrap(bed - (hit + 80)) >= 90 && wrap(bed - (hit + 80)) < 960 ? clock(hit + 80) : clock(hit - 60);
  }
  state.blocks = state.blocks.filter(b => b.date || b.kind === 'other');
  for (const b of blocks) saveBlock(state, b);
  const kg = Number(a.kg), protein = kg >= 30 && kg <= 250 ? Math.round(kg * (PROTEIN[a.goal] || 1.2) / 5) * 5 : state.routine.goals.protein;
  delete state.routine.eatDays; setRoutine(state, { eat, goals: { protein } });
  if (a.portion) { setProfile(state, { portion: a.portion }); resizeMeals(state); }
  state.routine.about = { goal: a.goal || '', kg: kg > 0 ? kg : null, bed: a.bed, wake: a.wake, lb: !!a.lb, work, train: a.train || 0, when: a.when || 'after', stretch: !!a.stretch };
  return noRoom ? 'Your week is planned, but training didn\'t fit on some days. Add it where you like.' : 'Your week is planned.';
}

// ---------- backup ----------
const KEEP = ['profile', 'pantry', 'extras', 'ticks', 'meals', 'recipes', 'blocks', 'logs', 'routine'];
export const makeBackup = state => JSON.stringify({ app: 'life-audit', v: 1, ...Object.fromEntries(KEEP.map(k => [k, state[k]])) });
/** Puts a backup into state, keeping only what looks right. */
export function readBackup(state, text) {
  let b; try { b = JSON.parse(text); } catch { /* handled below */ }
  if (b?.app !== 'life-audit') throw new Error('That isn\'t a backup from this app. Copy the whole text and try again.');
  const okId = x => x && typeof x === 'object' && typeof x.id === 'string' && /^[\w-]{1,80}$/.test(x.id), rows = k => (Array.isArray(b[k]) ? b[k] : []).filter(okId), named = x => typeof x.name === 'string' && x.name;
  const next = { pantry: rows('pantry').filter(named), extras: rows('extras').filter(named), meals: rows('meals').filter(m => named(m) && isDate(m.date) && EATS[m.slot] && Array.isArray(m.ingredients) && m.ingredients.every(named) && (!m.time || isTime(m.time))).map(m => ({ ...m, status: m.status === 'done' ? 'done' : 'planned', steps: String(m.steps || '') })),
    logs: rows('logs').filter(l => isDate(l.id)).map(l => ({ id: l.id, done: Array.isArray(l.done) ? l.done.map(String) : [], off: Array.isArray(l.off) ? l.off.map(String) : [], slept: Number.isFinite(l.slept) ? l.slept : null })) };
  const mine = rows('recipes').filter(r => named(r) && Array.isArray(r.ingredients) && r.ingredients.length && r.ingredients.every(named));
  Object.assign(state, next, { recipes: mine.map(r => ({ id: r.id, name: r.name.slice(0, 80), slot: EATS[r.slot] ? r.slot : 'dinner', nights: [1, 2, 3, 4].includes(r.nights) ? r.nights : 1, ingredients: r.ingredients, steps: String(r.steps || '').slice(0, 3000) })), blocks: [], ticks: Object.fromEntries(Object.keys(b.ticks || {}).map(k => [k, true])) });
  for (const x of rows('blocks')) try { saveBlock(state, x); } catch { /* skip a broken one */ }
  if (b.profile) setProfile(state, b.profile);
  if (b.routine) { delete state.routine.eatDays; setRoutine(state, b.routine); state.routine.set = !!b.routine.set; if (b.routine.about && typeof b.routine.about === 'object') state.routine.about = b.routine.about; }
}
