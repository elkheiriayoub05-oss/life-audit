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
export function setRoutine(state, { eat, goals, eatDays, prepAt } = {}) {
  // { Monday: '18:00' } when they start meal prep that weekday; anything else lets the app pick again.
  for (const [d, t] of Object.entries(prepAt || {})) if (WEEKDAYS.includes(d)) { if (isTime(t)) (state.routine.prepAt ||= {})[d] = t; else if (state.routine.prepAt) delete state.routine.prepAt[d]; }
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
/** The cooking session of a day, or null: { at, mins, cooks }. Its time is the one they chose, else a free spot that day. */
export function prepOf(state, date) {
  const cooks = state.meals.filter(m => m.cookOn ? m.cookOn === date : m.date === date && m.nights > 1); if (!cooks.length) return null;
  // Things cook side by side, so the longest one counts in full and the others partly, plus packing.
  const each = [...new Map(cooks.map(m => [m.name, Number(/^About (\d+) minute/.exec(m.steps || '')?.[1]) || 20])).values()].sort((a, b) => b - a);
  const long = Math.ceil((each[0] + each.slice(1).reduce((n, x) => n + x, 0) * 0.4 + 10) / 15) * 15, own = state.routine.prepAt?.[weekday(date)];
  const at = n => n < LATE ? n + 1440 : n, meal = slot => at(mins(eatTime(state, { date, slot })));
  if (own) return { at: at(mins(own)), mins: long, cooks };
  const taken = onDate(state, date).map(b => [startOf(b), startOf(b) + lasts(b)]), woke = wokeUp(state, date)?.at ?? 480;
  const early = onDate(state, addDays(date, -1)).map(b => [startOf(b) - 1440, startOf(b) + lasts(b) - 1440]), busy = [...taken, ...early], free = n => n >= woke && busy.every(([a, b]) => n + long <= a || n >= b);
  const today = cooks.filter(m => m.date === date).map(m => at(mins(eatTime(state, m)))), end = today.length ? Math.min(...today) : null, first = end == null ? meal('dinner') + 45 : end - long;
  for (let n = first; n >= woke; n -= 15) if (free(n)) return { at: n, mins: long, cooks };
  for (let n = first; n + long <= 1440; n += 15) if (free(n)) return { at: n, mins: long, cooks };
  return { at: first, mins: long, cooks };
}
const CHOP = /^(onion|red onion|pepper|carrot|garlic|potato|sweet potato|broccoli|cucumber|tomato|zucchini|cabbage|mushroom|celery)(e?s)?$/i;
/** One cooking session as steps in the best order: shared pots first, all the chopping at once, slow things before quick ones.
 *  from is the start in minutes; without it, the planned time. Gives { from, to, steps: [{ at, text }] } or null. */
export function prepSteps(state, date, from) {
  const p = prepOf(state, date); if (!p) return null;
  const start = from ?? p.at, end = start + p.mins, jobs = new Map(), all = new Map(), low = t => t[0].toLowerCase() + t.slice(1), join = a => a.length > 1 ? `${a.slice(0, -1).join(', ')} and ${a.at(-1)}` : a[0] || '';
  const amount = ({ name, qty, unit: u }) => { const unit = u === 'clove' && qty > 1 ? 'cloves' : u; return qty == null ? low(name) : `${Math.round(qty * 10) / 10}${unit ? ` ${unit}` : ''} ${low(name)}`; };
  for (const m of p.cooks.filter(m => !m.cooked && m.status !== 'done')) {
    const raw = m.steps || '', j = jobs.get(m.name) || { name: m.name, mins: Number(/^About (\d+) minute/.exec(raw)?.[1]) || 20, boxes: 0, items: [], text: raw.replace(/^About \d+ minutes?\. /, '').split(/ (?:Make it on \w+day\.|Makes \d+ (?:dinners|meals)\.)/)[0] };
    j.boxes += (m.nights || 1) - (m.date === date ? 1 : 0); j.bag = /banana packs|\bwraps$/i.test(m.name); j.items.push(...m.ingredients); jobs.set(m.name, j);
  }
  if (!jobs.size) return null;
  const list = [...jobs.values()], sum = (js, test) => { const by = new Map(); for (const i of js.flatMap(j => j.items)) if (test.test(i.name)) { const k = `${i.name.toLowerCase().replace(/(o)es$|s$/, '$1')}|${String(i.unit || '').replace(/s$/, '')}`, x = by.get(k); if (x && i.qty != null && x.qty != null) x.qty += i.qty; else if (!x) by.set(k, { ...i }); } return [...by.values()]; };
  const names = js => js.map(j => `"${j.name}"`).join(' and '), shared = [];
  // Things several meals need get done once, for all of them, and leave the meal's own steps.
  const take = (says, food, make) => { const js = list.filter(j => says.test(j.text) && j.items.some(i => food.test(i.name))); if (js.length) shared.push(make(sum(js, food), js)); return js; };
  const hot = list.map(j => /(?:at|to) (\d{3}) C/.exec(j.text)?.[1]).find(Boolean) || (list.some(j => /\boven\b/i.test(j.text)) ? '200' : null), boxes = list.reduce((n, j) => n + (j.bag ? 0 : j.boxes), 0), foil = list.some(j => /\bwraps$/i.test(j.name)), portions = list.some(j => j.boxes);
  shared.push([0, `Get all your food out${boxes ? `, plus ${boxes} ${boxes === 1 ? 'box' : 'boxes'}` : ''}${foil ? ' and some foil for the wraps' : ''}.${hot ? ` Turn the oven on to ${hot} C.` : ''}`]);
  take(/(^|\. )Cook the rice/i, /^rice$/i, (x, js) => [0, `Put all the rice on in one pot: ${amount(x[0])}, with double the water. It's for ${names(js)}, and it cooks by itself.`]);
  take(/(^|\. )Cook the pasta/i, /pasta/i, (x, js) => [0, `Boil the pasta: ${join(x.map(amount))}, for ${names(js)}.`]);
  take(/Boil the eggs/i, /^eggs?$/i, x => [0, `Boil ${amount(x[0])} for 10 minutes, then put them in cold water.`]);
  const veg = sum(list, CHOP); if (veg.length) shared.push([5, `While that's going, wash and chop everything at once: ${join(veg.map(amount))}.`]);
  take(/steam[^.]*broccoli/i, /^broccoli$/i, x => [10, `Steam the ${amount(x[0])} for 4 minutes, all together. You can do it over the rice pot.`]);
  const drop = /^(Cook the (rice|pasta)( and [^.]*broccoli[^.]*)?|Boil the eggs[^.]*|Keep them in their shells[^.]*|The nuggets are already cooked|Steam the broccoli[^.]*|Put (it|them) in the fridge[^.]*|Heat (it )?until[^.]*)\.?$/i;
  for (const j of list) j.own = j.text.replace(/\. /g, '.\n').split('\n').filter(t => t && !drop.test(t.trim())).join(' ');
  const slow = j => /\b(roast|bake|simmer|oven)\b/i.test(j.own) ? 1 : 0, own = list.filter(j => j.own).sort((a, b) => slow(b) - slow(a) || b.mins - a.mins), room = Math.max(0, p.mins - 25), total = own.reduce((n, j) => n + j.mins, 0);
  let at = 15; const steps = shared.sort((a, b) => a[0] - b[0]).map(([n, text]) => ({ at: start + n, text }));
  for (const j of own) { steps.push({ at: start + Math.round(at / 5) * 5, text: `${j.name}: ${low(j.own)}` }); at += room * j.mins / total; }
  if (portions) steps.push({ at: end - 10, text: `Pack it: ${join(list.filter(j => j.boxes).map(j => `${j.boxes} × ${j.name}`))}. Leave ${boxes ? 'the lids off' : 'it open'} for 15 to 20 minutes, and wash up while it cools.` }, { at: end + 10, text: `${boxes ? 'Lids on and into' : 'Into'} the fridge, by ${plain(clock(end + 110))} at the latest. Then tick it off in Calendar.` });
  return { from: start, to: end, steps };
}
/** The same as text for the chat. */
export function prepText(state, date, from) {
  const p = prepSteps(state, date, from); if (!p) return '';
  return `Here's your meal prep, about ${p.to - p.from} minutes. This order saves you the most time:\n\n${p.steps.map((s, i) => `${i + 1}. ${plain(clock(s.at))}: ${s.text}`).join('\n\n')}\n\nMeat should have no pink left before you pack it.`;
}
/** Everything on a day in order: { type: 'wake' | 'block' | 'meal', at, ... } */
export function dayItems(state, date) {
  const log = logOf(state, date), out = [], woke = wokeUp(state, date);
  if (woke) out.push({ type: 'wake', at: woke.at, hours: lasts(woke.b) / 60, nap: napHours(state, date), slept: log.slept });
  for (const b of onDate(state, date)) out.push({ type: 'block', at: startOf(b), block: b, done: log.done.includes(b.id) });
  const prep = prepOf(state, date); if (prep) out.push({ type: 'session', ...prep });
  for (const m of state.meals) if (m.cookOn === date) out.push({ type: 'prep', at: prep.at, meal: m, done: !!m.cooked || m.status === 'done', days: state.meals.filter(x => x === m || x.of === m.id).map(x => x.date).sort() });
  for (const m of state.meals) if (m.date === date) { const t = mins(eatTime(state, m)); out.push({ type: 'meal', at: t < LATE ? t + 1440 : t, meal: m, macros: macrosOf(state, m) }); }
  const first = { wake: 0, session: 1, prep: 2 }; return out.sort((a, b) => a.at - b.at || (first[a.type] ?? 3) - (first[b.type] ?? 3));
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
  for (const m of state.meals) if (m.date === date && !m.fast) { const x = macrosOf(state, m); meals++; if (!x) { unknown++; continue; } all = ADD(all, x); if (m.status === 'done') eaten = ADD(eaten, x); }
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
const wrap = (n, all = 1440) => ((n % all) + all) % all, WEEK = 10080;
const MON = [...WEEKDAYS.slice(1), WEEKDAYS[0]], after = d => MON[(MON.indexOf(d) + 1) % 7], base = d => MON.indexOf(d) * 1440;
const clash = (a, aLen, b, bLen) => wrap(b - a, WEEK) < aLen || wrap(a - b, WEEK) < bLen;
const plain = t => { const [h, m] = t.split(':').map(Number); return `${h % 12 || 12}${m ? `:${String(m).padStart(2, '0')}` : ''} ${h < 12 ? 'AM' : 'PM'}`; };
/** Bedtime counted from the start of that day: over 1440 is after midnight. */
const bedAt = x => mins(x.wake) + wrap(mins(x.bed) - mins(x.wake));

/** Each weekday's own times: { Monday: { wake, bed, work: { from, to } | null }, ... }. bed is the end of that day, even when it's the next morning. */
export function daysOf(state) {
  const weekly = state.blocks.filter(b => !b.date), out = Object.fromEntries(MON.map(d => [d, { wake: '', bed: '', work: null }]));
  for (const b of weekly) for (const d of b.days) {
    if (b.kind === 'work' && !out[d].work) out[d].work = { from: b.from, to: b.to };
    if (b.kind !== 'sleep' || isNap(b)) continue;
    const from = base(d) + startOf(b), up = MON[Math.floor(wrap(from + lasts(b), WEEK) / 1440)];
    out[up].wake = b.to; out[MON[(MON.indexOf(up) + 6) % 7]].bed = b.from;
  }
  const usual = (k, or) => { const all = MON.map(d => out[d][k]).filter(Boolean); return all.sort((x, y) => all.filter(z => z === y).length - all.filter(z => z === x).length)[0] || or; };
  const wake = usual('wake', '07:00'), bed = usual('bed', '23:00');
  for (const d of MON) { out[d].wake ||= wake; out[d].bed ||= bed; }
  return out;
}
/** Sleep and work as stretches of the week, or an error in plain words. */
export function checkDays(days) {
  const sleeps = [], works = [];
  for (const d of MON) {
    const x = days?.[d]; if (!x || !isTime(x.wake) || !isTime(x.bed)) throw new Error(`${d}: fill in when you wake up and go to bed.`);
    if (x.work && (!isTime(x.work.from) || !isTime(x.work.to) || x.work.from === x.work.to)) throw new Error(`${d}: fill in when work starts and ends.`);
  }
  for (const d of MON) {
    const x = days[d], next = after(d), at = bedAt(x), len = 1440 + mins(days[next].wake) - at;
    if (x.wake === x.bed || len <= 180 || len > 960) throw new Error(`${d} to ${next}: bed at ${plain(x.bed)} and up at ${plain(days[next].wake)} doesn't work out. Check AM and PM.`);
    sleeps.push({ d, at: base(d) + at, len });
    if (x.work) works.push({ d, at: base(d) + mins(x.work.from), len: wrap(mins(x.work.to) - mins(x.work.from)) });
  }
  for (const w of works) {
    if (works.some(o => o !== w && clash(w.at, w.len, o.at, o.len))) throw new Error(`${w.d}: this shift runs into another one. Check the times.`);
    if (sleeps.some(o => clash(w.at, w.len, o.at, o.len))) throw new Error(`${w.d}: you'd be asleep during part of this shift. Check when you go to bed and wake up.`);
  }
  return { sleeps, works };
}
/** Eating times for one day. Night shifts eat before and during the shift. */
function eatOn(x) {
  if (!x.work || mins(x.work.to) >= mins(x.work.from) || wrap(mins(x.work.from) - mins(x.wake)) > 840) return suggestEating(x.wake, wrap(mins(x.bed) - mins(x.wake)) > 1080 ? clock(mins(x.wake) + 960) : x.bed);
  const w = mins(x.wake), at = mins(x.work.from), gap = wrap(at - w), late = n => clock(Math.min(at + n, 1440 + 210));
  return gap >= 420 ? { breakfast: clock(w + 30), lunch: clock(Math.round((w + 30 + (gap - 105) / 2) / 15) * 15), dinner: clock(at - 75), snack: late(330) }
    : { breakfast: clock(w + 20), lunch: clock(w + Math.max(80, gap - 60)), dinner: clock(Math.min(at + 270, 1440 + 90)), snack: late(510) };
}
/** a: { goal, kg, days (see daysOf) or bed, wake and work: { days, from, to }, train: 0-5 or trainDays, when: 'morning' | 'after' | 'evening', stretch }.
 *  Replaces the weekly sleep, work, training and stretching. Days whose times stay the same keep their training and eating times. */
export function autoPlan(state, a) {
  if (!a.days && (!isTime(a.bed) || !isTime(a.wake) || a.bed === a.wake)) throw new Error('Fill in when you sleep and wake up.');
  const days = a.days || Object.fromEntries(MON.map(d => [d, { wake: a.wake, bed: a.bed, work: a.work?.days?.includes(d) ? { from: a.work.from, to: a.work.to } : null }]));
  const { sleeps, works } = checkDays(days), was = daysOf(state), had = state.blocks.some(b => b.kind === 'sleep' && !b.date && !isNap(b));
  const same = d => had && JSON.stringify([was[d].wake, was[d].bed, was[d].work?.from, was[d].work?.to]) === JSON.stringify([days[d].wake, days[d].bed, days[d].work?.from, days[d].work?.to]);
  const old = state.blocks.filter(b => !b.date && b.kind !== 'other'), blocks = [];
  const add = (kind, at, len, title = '') => { // a block starting on day at / 1440 of the week
    const from = clock(at), to = clock(at + len), day = MON[Math.floor(wrap(kind === 'sleep' && mins(from) < LATE ? at - 1440 : at, WEEK) / 1440)];
    let b = blocks.find(x => x.kind === kind && x.from === from && x.to === to);
    if (!b) { const o = old.find(x => x.kind === kind && x.from === from && x.to === to); blocks.push(b = { kind, from, to, title: o?.title || title, id: o?.id, days: [] }); }
    if (!b.days.includes(day)) b.days.push(day);
  };
  for (const s of sleeps) add('sleep', s.at, s.len);
  const night = w => w.at % 1440 + w.len > 1440, mixed = works.some(night) && !works.every(night);
  for (const w of works) add('work', w.at, w.len, night(w) ? 'Night shift' : mixed ? 'Day shift' : '');
  for (const b of old.filter(isNap)) for (const d of b.days) { // naps stay while they still fit
    const at = base(d) + startOf(b), len = lasts(b), all = [...sleeps, ...works];
    if (works.some(w => wrap(at - w.at, WEEK) + len <= w.len) || !all.some(o => clash(at, len, o.at, o.len))) add('sleep', at, len, b.title);
  }
  // Training: the first time that is free of sleep and work, with a little room around it.
  const trainDays = dayList(a.trainDays || SPREAD[a.train]), moves = {}, keep = state.routine.about?.when === (a.when || 'after');
  const open = (at, len, up, bed) => !sleeps.some(s => clash(at - up, len + up + bed, s.at, s.len)) && !works.some(w => clash(at - 15, len + 30, w.at, w.len));
  let noRoom = false;
  for (const d of trainDays) {
    const x = days[d], w = mins(x.wake), end = bedAt(x), ws = x.work && mins(x.work.from), we = x.work && ws + wrap(mins(x.work.to) - ws), o = old.find(b => b.kind === 'train' && b.days.includes(d));
    const fits = (t, len, up, bed) => t >= 0 && t + len <= 1440 && t >= w && t + len <= end && open(base(d) + t, len, up, bed);
    const long = [...({ morning: [w + 45], after: [x.work ? we + 45 : w + 180], evening: [end - 240] }[a.when] || []), ...(x.work ? [we + 45, ws - 105] : []), w + 180, w + 45, end - 240, end - 150].find(t => fits(t, 60, 30, 40));
    const short = [w + 20, ...(x.work ? [ws - 55, we + 20] : [])].find(t => fits(t, 30, 15, 40));
    const at = o && keep && fits(mins(o.from), lasts(o), 5, 5) ? [mins(o.from), lasts(o), o.title] : a.when === 'morning' && x.work && short != null && !(long < ws) && short < ws ? [short, 30, 'Short workout'] : long != null ? [long, 60] : short != null ? [short, 30, 'Short workout'] : null;
    if (!at) { noRoom = true; continue; }
    add('train', base(d) + at[0], at[1], at[2]); moves[d] = at;
  }
  if (a.stretch) for (const s of sleeps) {
    const o = same(s.d) && same(after(s.d)) && old.filter(b => b.kind === 'stretch').flatMap(b => b.days.map(d => ({ at: base(d) + mins(b.from), len: lasts(b) }))).find(b => wrap(s.at - b.at, WEEK) <= 120);
    const t = o || [30, 20, 15].map(n => ({ at: s.at - n, len: 10 })).find(b => !works.some(w => clash(b.at - 5, 15, w.at, w.len)));
    if (t && !works.some(w => clash(t.at, t.len, w.at, w.len))) add('stretch', wrap(t.at, WEEK), t.len);
  }
  // Eating stays out of training: after it when there is time before bed, otherwise before it.
  const eats = {};
  for (const d of MON) {
    const o = old.find(b => b.kind === 'train' && b.days.includes(d)), m = moves[d];
    if (same(d) && state.routine.set && (o ? m && clock(m[0]) === o.from && m[1] === lasts(o) : !m)) { eats[d] = { ...state.routine.eat, ...state.routine.eatDays?.[d] }; continue; }
    const eat = eats[d] = eatOn(days[d]), left = t => wrap(mins(days[d].bed) - t);
    if (m) for (const k of Object.keys(eat)) for (let n = 0; n < 3; n++) {
      const t = mins(eat[k]); if (!(wrap(t - (m[0] - 10)) < m[1] + 20)) break;
      const later = m[0] + m[1] + 20; eat[k] = left(later) >= 90 && left(later) < 960 ? clock(later) : clock(m[0] - 60);
    }
    for (const k of Object.keys(eat)) while (Object.keys(eat).some(j => j !== k && eat[j] === eat[k])) eat[k] = clock(mins(eat[k]) + 30);
  }
  const key = d => JSON.stringify(Object.keys(EATS).map(k => eats[d][k])), common = [...MON].sort((x, y) => MON.filter(d => key(d) === key(y)).length - MON.filter(d => key(d) === key(x)).length)[0];
  state.blocks = state.blocks.filter(b => b.date || b.kind === 'other');
  for (const b of blocks) saveBlock(state, b);
  const kg = Number(a.kg), protein = a.kg !== undefined && kg >= 30 && kg <= 250 && !(kg === state.routine.about?.kg && a.goal === state.routine.about?.goal && state.routine.goals.protein) ? Math.round(kg * (PROTEIN[a.goal] || 1.2) / 5) * 5 : state.routine.goals.protein;
  const eat = { ...eats[common] }; delete state.routine.eatDays;
  setRoutine(state, { eat, eatDays: Object.fromEntries(MON.filter(d => key(d) !== key(common)).map(d => [d, eats[d]])), goals: { protein } });
  if (a.portion) { setProfile(state, { portion: a.portion }); resizeMeals(state); }
  state.routine.about = { goal: a.goal || '', kg: kg > 0 ? kg : null, lb: !!a.lb, train: trainDays.length, trainDays, when: a.when || 'after', stretch: !!a.stretch };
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
  if (b.routine) { delete state.routine.eatDays; delete state.routine.prepAt; setRoutine(state, b.routine); state.routine.set = !!b.routine.set; if (b.routine.about && typeof b.routine.about === 'object') state.routine.about = b.routine.about; }
}
