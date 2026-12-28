// All the rules of the app: pantry, shopping list, meal plan. No network, no AI.

import { MORE, PLANS, RECIPES, SMALL, TWISTS } from './recipes.js';
import { PRICES } from './prices.js';
import { plain, plateOf } from './nutrition.js';

const randomUUID = () => crypto.randomUUID();

export const SLOTS = ['breakfast', 'lunch', 'dinner', 'snack'];
export const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export function emptyState() {
  return {
    profile: { plan: '', diet: '', avoid: [], people: 1, budget: '', stores: [], busyDays: [], notes: '', units: '' },
    pantry: [], extras: [], ticks: {}, meals: [], recipes: [], chat: [], spend: {},
    blocks: [], logs: [], routine: { eat: { breakfast: '08:00', lunch: '12:30', snack: '16:00', dinner: '19:00' }, goals: { kcal: null, protein: null }, set: false },
  };
}

// ---------- dates (always local, as YYYY-MM-DD) ----------
export function todayStr(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
const parse = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d, 12); };
export const addDays = (s, n) => { const d = parse(s); d.setDate(d.getDate() + n); return todayStr(d); };
export const weekday = s => WEEKDAYS[parse(s).getDay()];
export const isDate = s => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && todayStr(parse(s)) === s;

// ---------- names and amounts ----------
export function norm(name) {
  const words = String(name).toLowerCase().replace(/[^\p{L}\p{N}% ]+/gu, ' ').trim().split(/\s+/);
  let w = words.pop() || '';
  if (w.length > 3) {
    if (/ies$/.test(w)) w = w.slice(0, -3) + 'y';
    else if (/(sh|ch|x|ss|o)es$/.test(w)) w = w.slice(0, -2);
    else if (/s$/.test(w) && !/(ss|us)$/.test(w)) w = w.slice(0, -1);
  }
  return [...words, w].join(' ');
}

const UNITS = {
  g: ['g', 1], gram: ['g', 1], gr: ['g', 1], kg: ['g', 1000], kilo: ['g', 1000], kilogram: ['g', 1000],
  oz: ['g', 28.35], ounce: ['g', 28.35], lb: ['g', 453.6], pound: ['g', 453.6],
  ml: ['ml', 1], millilitre: ['ml', 1], milliliter: ['ml', 1], cl: ['ml', 10], dl: ['ml', 100],
  l: ['ml', 1000], litre: ['ml', 1000], liter: ['ml', 1000],
  tsp: ['ml', 5], teaspoon: ['ml', 5], tbsp: ['ml', 15], tablespoon: ['ml', 15], cup: ['ml', 240],
  '': ['', 1], x: ['', 1], pc: ['', 1], piece: ['', 1], each: ['', 1], unit: ['', 1], whole: ['', 1], item: ['', 1],
};
export function unitInfo(unit) {
  const u = String(unit ?? '').toLowerCase().replace(/\./g, '').trim();
  const key = UNITS[u] ? u : norm(u);
  return UNITS[key] ? { dim: UNITS[key][0], f: UNITS[key][1] } : { dim: key, f: 1 };
}
const round = n => Math.round(n * 100) / 100;

/** Turn a base amount (g, ml, count) into something people read. */
function pretty(qty, dim, us) {
  if (qty == null) return { qty: null, unit: '' };
  if (dim === 'g') {
    if (us) return qty >= 453 ? { qty: round(qty / 453.6), unit: 'lb' } : { qty: round(qty / 28.35), unit: 'oz' };
    return qty >= 1000 ? { qty: round(qty / 1000), unit: 'kg' } : { qty: Math.ceil(qty - 0.01), unit: 'g' };
  }
  if (dim === 'ml') {
    if (us && qty >= 60) return { qty: round(qty / 240), unit: 'cup' };
    if (qty >= 1000) return { qty: round(qty / 1000), unit: 'l' };
    return { qty: Math.ceil(qty - 0.01), unit: 'ml' };
  }
  return { qty: round(qty), unit: dim };
}

const str = (v, max = 200) => String(v ?? '').trim().slice(0, max);
function amount(v) {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) && n > 0 && n < 1e6 ? round(n) : null;
}
function cleanItem(i) {
  const name = str(i?.name, 80);
  if (!name || !norm(name)) throw new Error('Every item needs a name.');
  return { name, qty: amount(i.qty), unit: str(i.unit, 20) };
}

// Rough "use it within" days for fresh food when nobody gave a date. Shown as "about".
const SHELF = [
  [/fish|salmon|shrimp|prawn|mince|ground/, 2], [/chicken|turkey|pork|beef|steak|lamb/, 3],
  [/frozen|canned|tinned|dried|powder|stock|broth|sauce|paste/, null],
  [/spinach|salad|lettuce|berry|herb|basil|coriander|cilantro|mushroom/, 5],
  [/bread|avocado|banana|tomato|cucumber|zucchini|courgette|broccoli|bean sprout/, 6],
  [/milk|cream|yogurt|yoghurt|pepper/, 7], [/cheese|carrot|cabbage/, 21], [/egg$/, 21],
];
function guessShelf(name) {
  const n = norm(name);
  if (/^(cooked|leftover)/.test(n)) return KEEPS;
  if (/nugget/.test(n)) return null; // bought cooked, kept in the freezer
  if (SHELF[2][0].test(n) || /^(black|ground|chili|chilli|cayenne|white|red) pepper$/.test(n) || /peanut|coconut milk/.test(n)) return null;
  return SHELF.find(([re]) => re.test(n))?.[1] ?? null;
}

// ---------- pantry ----------
export function addPantry(state, items, { mode = 'add', today = todayStr() } = {}) {
  const clean = (Array.isArray(items) ? items : []).map(i => ({ raw: i, ...cleanItem(i) }));
  if (mode === 'set') {
    const names = new Set(clean.map(i => norm(i.name)));
    state.pantry = state.pantry.filter(p => !names.has(norm(p.name)));
  }
  for (const i of clean) {
    let expires = null, about = false;
    const days = i.raw.expires_in_days;
    if (isDate(i.raw.expires)) expires = i.raw.expires;
    else if (days !== null && days !== undefined && days !== '' && Number.isFinite(Number(days)))
      expires = addDays(today, Math.max(0, Math.min(3650, Math.round(Number(days)))));
    else {
      const d = guessShelf(i.name);
      if (d !== null) { expires = addDays(today, d); about = true; }
    }
    const { dim, f } = unitInfo(i.unit);
    const same = state.pantry.find(p => norm(p.name) === norm(i.name) && unitInfo(p.unit).dim === dim && p.expires === expires);
    const staple = i.raw.staple === undefined || i.raw.staple === null
      ? state.pantry.some(p => p.staple && norm(p.name) === norm(i.name)) : !!i.raw.staple;
    if (same) {
      same.qty = same.qty == null || i.qty == null ? null : round(same.qty + (i.qty * f) / unitInfo(same.unit).f);
      same.staple = staple;
    } else state.pantry.push({ id: randomUUID(), name: i.name, qty: i.qty, unit: i.unit, expires, about, staple });
  }
  return clean.length;
}

export function removePantry(state, names) {
  const gone = new Set((names || []).map(norm));
  const before = state.pantry.length;
  state.pantry = state.pantry.filter(p => !gone.has(norm(p.name)));
  return before - state.pantry.length;
}

/**
 * Take one ingredient out of a pantry array (changes the array it is given), oldest first.
 * onDate: ignore food that will be past its date by then.
 */
function consume(pantry, ing, onDate) {
  const { dim, f } = unitInfo(ing.unit);
  const rows = pantry.filter(p => norm(p.name) === norm(ing.name))
    .sort((a, b) => (a.expires || '9999').localeCompare(b.expires || '9999'));
  const ok = rows.filter(p => !onDate || !p.expires || p.expires >= onDate);
  const spoiled = rows.length > ok.length;
  let need = ing.qty == null ? null : ing.qty * f;
  if (need == null) return { missing: ok.length ? 0 : null, check: false, spoiled, emptied: [] };
  const emptied = [];
  for (const p of ok) {
    if (need <= 0.001) break;
    const u = unitInfo(p.unit);
    if (p.qty == null) return { missing: 0, check: false, unsure: true, spoiled, emptied };
    if (u.dim !== dim) continue;
    const take = Math.min(need, p.qty * u.f);
    need -= take;
    p.qty = round(p.qty - take / u.f);
    if (p.qty <= 0.005) { pantry.splice(pantry.indexOf(p), 1); emptied.push(p); }
  }
  if (need > 0.001 && ok.some(p => unitInfo(p.unit).dim !== dim)) return { missing: 0, check: true, spoiled, emptied };
  return { missing: need > 0.001 ? need : 0, check: false, spoiled, emptied };
}

// ---------- shopping list ----------
const keyOf = (name, dim) => `${norm(name)}|${dim}`;

export function shoppingList(state, today = todayStr()) {
  const us = state.profile.units === 'us';
  const left = structuredClone(state.pantry);
  const out = new Map();
  const put = (name, dim, qty, why, more = {}) => {
    const key = keyOf(name, dim);
    const row = out.get(key) || { key, name, dim, base: 0, some: false, why: [], extra: false, spoiled: false };
    if (qty == null) row.some = true; else row.base += qty;
    if (why && !row.why.includes(why)) row.why.push(why);
    Object.assign(row, { extra: row.extra || !!more.extra, spoiled: row.spoiled || !!more.spoiled });
    out.set(key, row);
  };
  const check = new Map();
  for (const m of upcoming(state, today)) if (!m.cooked) for (const ing of m.ingredients) {
    const r = consume(left, ing, m.cookOn || m.date);
    if (r.check || r.unsure) {
      const { dim, f } = unitInfo(ing.unit), key = keyOf(ing.name, dim), row = check.get(key) || { name: ing.name, dim, base: 0, why: [] };
      row.base += ing.qty * f;
      if (!row.why.includes(m.name)) row.why.push(m.name);
      check.set(key, row);
    }
    else if (r.missing !== 0) put(ing.name, unitInfo(ing.unit).dim, r.missing, m.name, { spoiled: r.spoiled });
  }
  for (const e of state.extras) {
    const { dim, f } = unitInfo(e.unit);
    put(e.name, dim, e.qty == null ? null : e.qty * f, e.why || '', { extra: true });
  }
  const items = [...out.values()].map(r => ({
    key: r.key, name: r.name, ...pretty(r.base > 0 ? r.base : null, r.dim, us),
    why: r.why, extra: r.extra, spoiled: r.spoiled, ticked: !!state.ticks[r.key],
  })).sort((a, b) => a.name.localeCompare(b.name));
  return { items, check: [...check.values()].map(c => ({ name: c.name, why: c.why, ...pretty(c.base, c.dim, us) })) };
}

export function addExtras(state, items, why = '') {
  for (const i of (items || []).map(cleanItem)) {
    const { dim, f } = unitInfo(i.unit);
    const same = state.extras.find(e => keyOf(e.name, unitInfo(e.unit).dim) === keyOf(i.name, dim));
    if (!same) state.extras.push({ id: randomUUID(), ...i, why });
    else if (same.qty != null && i.qty != null) same.qty = round(same.qty + (i.qty * f) / unitInfo(same.unit).f);
    else same.qty = same.qty ?? i.qty;
  }
}

export function removeExtras(state, names) {
  const gone = new Set((names || []).map(norm));
  state.extras = state.extras.filter(e => !gone.has(norm(e.name)));
}

export function tick(state, key, on) {
  if (typeof key !== 'string' || key.length > 200) throw new Error('Unknown item.');
  if (on) state.ticks[key] = true; else delete state.ticks[key];
}

/** Move list items (the ticked ones, or one given key) into the pantry. */
export function stockUp(state, onlyKey, today = todayStr()) {
  const bought = shoppingList(state, today).items.filter(i => (onlyKey ? i.key === onlyKey : i.ticked));
  addPantry(state, bought.map(({ name, qty, unit }) => ({ name, qty, unit })), { today });
  const keys = new Set(bought.map(b => b.key));
  state.extras = state.extras.filter(e => !keys.has(keyOf(e.name, unitInfo(e.unit).dim)));
  if (onlyKey) delete state.ticks[onlyKey]; else state.ticks = {};
  return bought.length;
}

// ---------- meals ----------
const bySlot = (a, b) => a.date.localeCompare(b.date) || SLOTS.indexOf(a.slot) - SLOTS.indexOf(b.slot);
export const upcoming = (state, today) => state.meals.filter(m => m.status === 'planned' && m.date >= today).sort(bySlot);
export const overdue = (state, today) => state.meals.filter(m => m.status === 'planned' && !m.fast && m.date < today).sort(bySlot);

/** Calories and grams someone gave or guessed for a meal, or null. Missing carbs and fat share what protein leaves. */
function guessed(x) {
  const n = (v, max) => { const y = Math.round(Number(v)); return v != null && v !== '' && y >= 0 && y <= max ? y : null; };
  const kcal = n(x?.kcal, 6000); if (!kcal) return null;
  const protein = n(x.protein, 400) ?? Math.round(kcal * 0.18 / 4), left = Math.max(0, kcal - protein * 4);
  return { kcal, protein, carbs: n(x.carbs, 900) ?? Math.round(left * 0.55 / 4), fat: n(x.fat, 400) ?? Math.round(left * 0.45 / 9) };
}
export function addMeals(state, meals, today = todayStr()) {
  const clean = (Array.isArray(meals) ? meals : []).map(m => {
    const name = str(m?.name, 100);
    if (!name) throw new Error('Every meal needs a name.');
    if (!isDate(m.date)) throw new Error(`"${name}" needs a date like 2026-01-31.`);
    if (m.date < today) throw new Error(`"${name}" is planned in the past (${m.date}). Today is ${today}.`);
    const macros = guessed(m.macros);
    return {
      ...(macros && { macros }), id: randomUUID(), name, date: m.date, slot: SLOTS.includes(m.slot) ? m.slot : 'dinner',
      ingredients: (m.ingredients || []).slice(0, 40).map(cleanItem), steps: str(m.steps, 3000), status: 'planned',
    };
  });
  for (const m of clean) {
    // A new plan for a day and time replaces what was planned there.
    for (const o of state.meals.filter(o => o.status === 'planned' && o.date === m.date && o.slot === m.slot)) takeOff(state, o);
    state.meals.push(m);
  }
  return clean;
}

export function findMeal(state, id) {
  const m = state.meals.find(x => x.id === id || (typeof id === 'string' && id.length >= 6 && x.id.startsWith(id)));
  if (!m) throw new Error('That meal is not in the plan any more.');
  return m;
}

// ---------- meal prep ----------
// A prepped meal has nights: how many dinners it makes, and buys for all of them. Each later dinner is a leftovers meal of its own, with of: the cooked meal's id.
const KEEPS = 3; // days in the fridge
/** Its food is ready: eaten, or made ahead. */
const isCooked = m => !!m && (m.status === 'done' || !!m.cooked);
const cookOf = (state, m) => m.of && state.meals.find(c => c.id === m.of);
const leftoversOf = (state, m) => state.meals.filter(x => x.of === m.id && x.status === 'planned');
/** True when leftovers are planned too long after cooking to stay in the fridge. */
export const freezeIt = (state, m) => { const c = cookOf(state, m); return !!c && m.date > addDays(c.cookOn || c.date, KEEPS); };
/** Take a meal away: leftovers go with the meal they come from, and it cooks one dinner less for each leftovers meal that goes. */
function takeOff(state, meal) {
  const left = leftoversOf(state, meal), cook = cookOf(state, meal), recipe = cook && builtIn(cook.name);
  if (meal.cooked && meal.status === 'planned' && left.length) { // already made: the rest stays, and the next one stands in for it
    const [first, ...rest] = left.sort(bySlot), n = meal.nights || 1; Object.assign(first, { ingredients: shrink(meal.ingredients, left.length / n), cooked: true, cookOn: meal.cookOn || meal.date }); delete first.of;
    if (rest.length) first.nights = left.length; for (const m of rest) m.of = first.id;
    state.meals = state.meals.filter(m => m !== meal); return;
  }
  state.meals = state.meals.filter(m => m !== meal && (!left.includes(m) || meal.status === 'done'));
  if (cook?.status === 'planned' && !cook.cooked) {
    const nights = Math.max(1, (cook.nights || 1) - 1);
    if (recipe) { cook.ingredients = scaled(recipe, plates(state) * nights); cook.steps = howTo(recipe, nights, cook.slot, cook.cookOn); }
    else cook.ingredients = shrink(cook.ingredients, nights / (cook.nights || 1));
    if (nights > 1) cook.nights = nights; else delete cook.nights;
  }
}
const ALL = [...RECIPES, ...SMALL, ...MORE], builtIn = name => ALL.find(r => r.name === name);
const shrink = (items, by) => items.map(i => i.qty == null ? i : { ...i, qty: round(i.qty * by) });
const nextFree = (state, from, slot) => { let d = from; for (let n = 0; n < 60 && (state.meals.some(m => m.date === d && m.slot === slot) || state.profile.busyDays.includes(weekday(d))); n++) d = addDays(d, 1); return d; };

// Words that stand for a whole group of foods. A help, not a guarantee: the screens say "may contain".
const GROUPS = {
  dairy: 'milk cheese butter cream yogurt yoghurt parmesan mozzarella cheddar feta ghee paneer whey buttermilk',
  gluten: 'wheat flour bread pasta spaghetti macaroni noodle couscous barley rye bulgur seitan breadcrumb cracker tortilla bun pita bagel soy_sauce orzo',
  egg: 'omelette frittata shakshuka mayonnaise mayo',
  soy: 'tofu tempeh edamame miso soy_sauce',
  nut: 'peanut almond cashew walnut pecan hazelnut pistachio macadamia pesto',
  shellfish: 'shrimp prawn crab lobster scallop mussel clam oyster',
  fish: 'salmon tuna cod tilapia haddock trout sardine anchovy halibut',
  'fresh fish': 'salmon white_fish cod tilapia haddock trout halibut',
  'red meat': 'beef lamb pork veal steak bacon ham',
  pork: 'ham bacon prosciutto pancetta pepperoni salami chorizo lard',
  meat: 'chicken beef pork turkey lamb veal duck bacon ham sausage steak meatball prosciutto pepperoni salami chorizo',
};
GROUPS.seafood = `${GROUPS.fish} ${GROUPS.shellfish} fish`;
const SAME = { lactose: 'dairy', wheat: 'gluten', 'tree nut': 'nut', 'bean curd': 'soy' };
const NOT_REALLY = {
  dairy: /\b(coconut|almond|oat|soy|rice|cashew) (milk|cream|yogurt|yoghurt)\b|\b(peanut|almond|nut|cashew) butter\b|\b(dairy free|vegan) \w+/g,
  gluten: /\bgluten free \w+|\b(rice|corn|almond|coconut|chickpea) (flour|noodle|noodles|pasta|tortilla|tortillas)\b/g,
  meat: /\b(vegan|vegetarian|veggie|plant based) \w+/g,
};
export function mealWarnings(state, meal) {
  const plain = [meal.name, ...meal.ingredients.map(i => i.name)].map(t => String(t).toLowerCase().replace(/[^\p{L}\p{N} ]+/gu, ' '));
  const has = (word, texts) => texts.some(t => ` ${t.split(/\s+/).map(norm).join(' ')} `.includes(` ${word.split(' ').map(norm).join(' ')} `));
  return (state.profile.avoid || []).filter(a => {
    if (!norm(a)) return false;
    if (has(norm(a), plain)) return true;
    const key = SAME[norm(a)] || norm(a);
    const texts = NOT_REALLY[key] ? plain.map(t => t.replace(NOT_REALLY[key], ' ')) : plain;
    return (GROUPS[key] || '').split(' ').some(w => w && has(w.replace('_', ' '), texts));
  });
}

export function markDone(state, id, today = todayStr()) {
  const meal = findMeal(state, id);
  if (meal.status === 'done') return `${meal.name} was already marked as made.`;
  const check = [], before = structuredClone(state.pantry), listed = new Set(state.extras.map(e => e.name));
  if (!meal.cooked) for (const ing of meal.ingredients) {
    const r = consume(state.pantry, ing, null);
    if (r.check) check.push(ing.name);
    for (const p of r.emptied)
      if (p.staple && !state.pantry.some(q => norm(q.name) === norm(p.name)))
        addExtras(state, [{ name: p.name }], 'You ran out');
  }
  // Remember what came out, so a tick by mistake can be taken back.
  const took = usedUp(before, state.pantry);
  const ran = state.extras.map(e => e.name).filter(n => !listed.has(n));
  if (took.length) meal.took = took; if (ran.length) meal.ran = ran;
  meal.status = 'done';
  if (meal.date > today) { meal.was = meal.date; meal.date = today; }
  if (meal.out) return `${meal.name} is ticked off.`;
  if (meal.cooked) return `${meal.name} is ticked off.`;
  if (meal.of) return 'Leftovers eaten. Nice and easy.';
  return `${meal.name} is done, and its ingredients came out of the pantry.` +
    (check.length ? ` I couldn't tell how much was used of: ${check.join(', ')}. Check those in the pantry.` : '');
}

/** Something for the coming days got cooked ahead: its food leaves the pantry now. on false takes that back. */
export function cookAhead(state, id, on = true) {
  const meal = findMeal(state, id); if (meal.status === 'done') throw new Error('You already ate the first one. Uncheck that first.');
  if (!!meal.cooked === on) return on ? 'That was already ticked off.' : 'That wasn\'t ticked off.';
  if (!on) { putBack(state, meal.tookAhead); delete meal.cooked; delete meal.tookAhead; return `${meal.name} is unchecked.`; }
  const before = structuredClone(state.pantry); for (const ing of meal.ingredients) consume(state.pantry, ing, null);
  const took = usedUp(before, state.pantry); if (took.length) meal.tookAhead = took; meal.cooked = true;
  return `${meal.name} is cooked. Put it in the fridge within 2 hours.`;
}
const usedUp = (before, now) => before.flatMap(p => { const x = now.find(y => y.id === p.id), used = p.qty == null ? 0 : round(p.qty - (x?.qty ?? 0)); return used > 0 ? [{ ...p, qty: used }] : []; });
function putBack(state, took) { for (const t of Array.isArray(took) ? took : []) { const p = state.pantry.find(x => x.id === t.id); if (p) p.qty = p.qty == null ? null : round(p.qty + t.qty); else state.pantry.push({ ...t }); } }
/** A meal was ticked off by mistake: its food goes back in the pantry. */
export function unmarkDone(state, id) {
  const meal = findMeal(state, id);
  if (meal.status !== 'done') return `${meal.name} wasn't ticked off.`;
  const took = Array.isArray(meal.took) ? meal.took : [];
  putBack(state, took);
  state.extras = state.extras.filter(e => !((meal.ran || []).includes(e.name) && e.why === 'You ran out'));
  meal.status = 'planned'; if (meal.was) meal.date = meal.was;
  delete meal.took; delete meal.ran; delete meal.was;
  return `${meal.name} is unchecked${took.length ? ', and its food is back in the pantry' : ''}.`;
}

/** Eating somewhere else. A dinner that was planned there finds a new day, so its food isn't wasted. */
export function eatOut(state, { date, slot, place, macros }, today = todayStr()) {
  const at = SLOTS.includes(slot) ? slot : 'dinner', name = str(place, 80) || 'Eating out';
  if (state.meals.some(m => m.status === 'done' && m.date === date && m.slot === at)) throw new Error('A meal there is already ticked off. Uncheck it first if that was a mistake.');
  const old = state.meals.find(m => m.status === 'planned' && m.date === date && m.slot === at);
  let moved = '';
  if (old && !old.out && !old.fast && at === 'dinner' && isDate(date) && date >= today) moved = ` ${later(state, old, [date], today)}`;
  const [meal] = addMeals(state, [{ name, date, slot: at, ingredients: [], macros: macros?.kcal ? macros : { kcal: 900, protein: 35 } }], today);
  meal.out = true;
  return `${name} is on ${weekday(date)}.${moved}`;
}
/** Not eating: slots are the meals to skip that day, the others stop being skipped. Dinners and meal prep that were planned there find a new day. */
export function fast(state, { date, slots, only }, today = todayStr()) {
  if (!isDate(date) || date < today) throw new Error('Pick today or a later day.');
  const want = SLOTS.filter(x => (slots || []).includes(x)), on = x => state.meals.filter(m => m.date === date && m.slot === x), moved = [];
  if (want.some(x => on(x).some(m => m.status === 'done'))) throw new Error('You already ticked off a meal there. Uncheck it first if that was a mistake.');
  if (!only) state.meals = state.meals.filter(m => !(m.fast && m.date === date && !want.includes(m.slot)));
  for (const x of want) {
    const old = on(x)[0]; if (old?.fast) continue;
    if (old && !old.out && (x === 'dinner' || old.nights || old.of)) moved.push(later(state, old, [date], today));
    const [meal] = addMeals(state, [{ name: 'Nothing', date, slot: x, ingredients: [] }], today);
    meal.fast = true; meal.macros = { kcal: 0, protein: 0, carbs: 0, fat: 0 };
  }
  return `${want.length ? `Nothing for ${want.length === SLOTS.length ? 'the whole day' : want.join(', ').replace(/, (\w+)$/, ' and $1')} on ${weekday(date)}.` : `No fasting on ${weekday(date)}.`}${moved.length ? ` ${moved.join(' ')}` : ''}`;
}
/** Food went into the freezer: it keeps about 3 months. */
export function freeze(state, id, today = todayStr()) {
  const p = state.pantry.find(x => x.id === id); if (!p) throw new Error('That item is not there any more.');
  p.frozen = true; p.expires = addDays(today, 90); p.about = true; return `${p.name} is in the freezer. Move it to the fridge the day before you cook it.`;
}

/** The day the first of this meal's pantry ingredients goes off. */
function deadline(state, meal, today) {
  const cook = cookOf(state, meal);
  if (cook) return { date: addDays(cook.cookOn || cook.date, KEEPS), what: meal.name };
  if (meal.cooked) return { date: addDays(meal.cookOn || meal.date, KEEPS), what: meal.name };
  let first = null, what = '';
  for (const ing of meal.ingredients) for (const p of state.pantry)
    if (norm(p.name) === norm(ing.name) && p.expires && p.expires >= today && (!first || p.expires < first)) { first = p.expires; what = p.name; }
  return { date: first || '9999-12-31', what };
}

/**
 * A meal didn't happen. Its ingredients stay, and it gets a new day: we try every position among
 * the meals still to come and keep the one that wastes the least food, then leaves the fewest to their last day, then moves the fewest meals.
 * Other meals only ever move later, so nothing lands before its ingredients are bought.
 */
export function skipMeal(state, id, today = todayStr()) {
  const meal = findMeal(state, id);
  if (meal.status === 'done') throw new Error(`${meal.name} is already marked as made.`);
  const start = meal.date < today ? today : addDays(meal.date, 1);
  const later = upcoming(state, today).filter(m => m.slot === meal.slot && m.id !== meal.id && m.date >= start && !m.fast && !m.out);
  const taken = new Set(state.meals.filter(m => m.slot === meal.slot && m.id !== meal.id).map(m => m.date));
  let free = start;
  for (let n = 0; n < 60 && (taken.has(free) || state.profile.busyDays.includes(weekday(free))); n++) free = addDays(free, 1);
  const busy = d => state.profile.busyDays.includes(weekday(d));
  // Leftovers may sit on a busy day, but cooking shouldn't end up there: also try the week without those days.
  const quiet = later.map(m => m.date).filter(d => !busy(d));
  for (let d = start; quiet.length <= later.length; d = addDays(d, 1)) if (!busy(d) && !quiet.includes(d) && !taken.has(d)) quiet.push(d);
  const weeks = [[...later.map(m => m.date), free].sort(), quiet.sort()];
  const known = new Map([meal, ...later].map(m => [m.id, deadline(state, m, today)]));
  // Leftovers keep from the day they get cooked, which can move too.
  const dueIn = (order, days) => new Map(order.map(m => { const at = order.findIndex(c => c.id === m.of); return [m.id, at < 0 ? known.get(m.id) : { date: addDays(days[at], KEEPS), what: m.name }]; }));

  let best = null;
  for (const days of weeks) for (let pos = 0; pos <= later.length; pos++) {
    const order = [...later.slice(0, pos), meal, ...later.slice(pos)];
    if (order.some((m, i) => m !== meal && days[i] < m.date)) continue;
    if (order.some((m, i) => order.findIndex(c => c.id === m.of) > i)) continue; // can't eat it before it's cooked
    const due = dueIn(order, days);
    const late = order.filter((m, i) => days[i] > due.get(m.id).date).length;
    const tight = order.filter((m, i) => days[i] === due.get(m.id).date).length; // cooked on its very last day
    const moved = order.filter((m, i) => m !== meal && days[i] !== m.date).length;
    const cooking = order.filter((m, i) => !m.of && busy(days[i])).length;
    const cost = [cooking, late, tight, moved, pos];
    const cmp = best ? cost.map((c, i) => c - best.cost[i]).find(d => d) ?? 0 : -1;
    if (cmp < 0) best = { cost, order, days };
  }

  const moves = [], days = best.days;
  best.order.forEach((m, i) => {
    if (m.date !== days[i]) { moves.push({ id: m.id, name: m.name, from: m.date, to: days[i] }); m.movedFrom = m.date; m.date = days[i]; fixAhead(m); }
  });
  const due = dueIn(best.order, days);
  const spoil = best.order.filter((m, i) => days[i] > due.get(m.id).date)
    .map(m => `${due.get(m.id).what} (best by ${weekday(due.get(m.id).date)}, planned for ${weekday(m.date)})`);
  const others = moves.filter(m => m.id !== meal.id);
  let text = `No problem. ${meal.name} is now on ${weekday(meal.date)}${meal.of ? '.' : ', and its ingredients are still in the pantry.'}`;
  if (others.length > 2) text += ` ${others.length} other meals moved a little later to make room.`;
  else if (others.length) text += ` To make room: ${others.map(m => `${m.name} moved to ${weekday(m.to)}`).join(', ')}.`;
  if (spoil.length) text += ` This may go off first: ${[...new Set(spoil)].join('; ')}. Freeze it or use it sooner.`;
  return { text, moves };
}

/** The day to cook ahead only counts while it's shortly before the meal. */
const fixAhead = m => { if (m.cookOn && !m.cooked && (m.cookOn >= m.date || addDays(m.cookOn, 2) < m.date)) delete m.cookOn; };
/** Give a dinner the next free day, its leftovers right after it. Nothing else moves. `not` are days it can't have. */
function later(state, meal, not, today) {
  const left = leftoversOf(state, meal).sort(bySlot), mine = [meal, ...left], cook = cookOf(state, meal);
  const open = d => !not.includes(d) && !state.meals.some(m => m.slot === meal.slot && m.date === d && !mine.includes(m));
  const next = (from, ok) => { let d = from; for (let n = 0; n < 200 && !ok(d); n++) d = addDays(d, 1); return d; };
  const busy = d => !meal.of && state.profile.busyDays.includes(weekday(d));
  meal.date = next(addDays(meal.date < today ? today : meal.date, 1), d => open(d) && !busy(d));
  fixAhead(meal); let at = meal.date; for (const l of left) at = l.date = next(addDays(at, 1), open);
  const old = meal.of ? [] : meal.ingredients.flatMap(i => state.pantry.filter(p => norm(p.name) === norm(i.name) && !p.frozen && p.expires && p.expires < meal.date).map(p => p.name));
  const cold = isCooked(cook) && freezeIt(state, meal) ? ' Freeze it, it won\'t keep that long in the fridge.' : '';
  return `${meal.name} moved to ${weekday(meal.date)}, ${new Date(`${meal.date}T12:00`).toLocaleDateString("en-US", { month: "long", day: "numeric" })}${left.length ? ', leftovers after it' : ''}.${old.length ? ` This won't keep until then, so freeze it if you can or buy it again: ${[...new Set(old)].join(', ')}.` : ''}${cold}`;
}
/** Clear dinners off some days without losing them: each finds a later day. */
export function makeRoom(state, dates, today = todayStr()) {
  const names = [];
  for (const d of [...new Set(dates)].filter(isDate).sort()) for (const m of state.meals.filter(m => m.status === 'planned' && m.slot === 'dinner' && m.date === d && d >= today)) {
    if (!m.out && !m.fast) names.push(later(state, m, dates, today));
  }
  return names;
}

export function moveMeal(state, id, date, today = todayStr(), slot) {
  const meal = findMeal(state, id), to = SLOTS.includes(slot) ? slot : meal.slot, was = { date: meal.date, slot: meal.slot };
  if (to === meal.slot && date === meal.date) return '';
  if (to !== meal.slot && state.meals.some(m => m.status === 'done' && m.date === date && m.slot === to)) throw new Error('You already ate that one.');
  if (!isDate(date) || date < today) throw new Error('Pick today or a later day.');
  const other = state.meals.find(m => m !== meal && m.status === 'planned' && m.slot === to && m.date === date);
  const cook = cookOf(state, meal);
  if (cook && date <= cook.date) throw new Error(`These are leftovers, so pick a day after ${weekday(cook.date)}, when you cook it.`);
  if (other) { other.date = was.date < today ? today : was.date; if (other.slot !== was.slot) { other.slot = was.slot; delete other.time; } }
  meal.date = date; if (meal.slot !== to) { meal.slot = to; delete meal.time; }
  fixAhead(meal); if (other) fixAhead(other);
  for (const m of state.meals.filter(m => m.of && m.status === 'planned')) { const c = cookOf(state, m); if (c && m.date <= c.date) { m.date = '0000-00-00'; m.date = nextFree(state, addDays(c.date, 1), m.slot); } }
  const on = m => was.slot === to ? weekday(m.date) : `${weekday(m.date)} ${m.slot}`;
  return `${meal.name} is now on ${on(meal)}.` + (other ? ` It swapped with ${other.name}, now on ${on(other)}.` : '');
}

export function dropMeal(state, id) {
  const meal = findMeal(state, id);
  const left = leftoversOf(state, meal);
  takeOff(state, meal);
  return `${meal.name} is off the plan${left.length ? ', and so are its leftovers' : ''}.${meal.of ? '' : ' Its ingredients are still in the pantry.'}`;
}

// ---------- about you ----------
export function setProfile(state, p) {
  const list = v => (Array.isArray(v) ? v : String(v).split(',')).map(x => str(x, 60)).filter(Boolean).slice(0, 40);
  const now = state.profile;
  for (const k of ['diet', 'budget', 'notes']) if (p[k] !== undefined && p[k] !== null) now[k] = str(p[k], 1000);
  for (const k of ['avoid', 'stores']) if (p[k] !== undefined && p[k] !== null) now[k] = list(p[k]);
  if (p.busyDays != null) now.busyDays = list(p.busyDays).map(d => WEEKDAYS.find(w => w.toLowerCase().startsWith(d.toLowerCase().slice(0, 3)))).filter(Boolean);
  if (now.busyDays.length === 7) now.busyDays = [];
  if (p.people != null) now.people = Math.max(1, Math.min(20, Math.round(Number(p.people)) || 1));
  if (p.prep && typeof p.prep === 'object') { // { Tuesday: ['breakfast', 'lunch'] }: the meals they want made ahead
    const prep = Object.fromEntries(WEEKDAYS.map(d => [d, SLOTS.filter(x => Array.isArray(p.prep[d]) && p.prep[d].includes(x))]).filter(([, x]) => x.length));
    if (Object.keys(prep).length) now.prep = prep; else delete now.prep;
  }
  if (typeof p.dry === 'boolean') { if (p.dry) now.dry = true; else delete now.dry; }
  if (PLANS[p.plan]) now.plan = p.plan;
  if ([1, 1.25, 1.5].includes(Number(p.portion))) now.portion = Number(p.portion);
  if (['metric', 'us'].includes(p.units)) now.units = p.units;
}

/** "2 kg rice", "6 eggs", "olive oil" -> item */
export function parseItem(text) {
  const t = str(text, 100);
  const m = t.match(/^(\d+(?:[.,]\d+)?)\s*(?:x\s+)?(.*)$/i);
  if (!m || !m[2]) return { name: t, qty: null, unit: '' };
  const qty = Number(m[1].replace(',', '.'));
  const w = m[2].match(/^(\S+)\s+(?:of\s+)?(.+)$/i);
  const containers = /^(can|tin|pack|packet|bag|box|bottle|jar|bunch|loaf|carton|clove|head|slice)$/;
  if (w && (UNITS[w[1].toLowerCase()] || UNITS[norm(w[1])] || containers.test(norm(w[1])))) return { name: w[2], qty, unit: w[1] };
  return { name: m[2], qty, unit: '' };
}

// ---------- preset diets: a week of dinners without any AI ----------
export function planOf(profile) {
  if (PLANS[profile.plan]) return profile.plan;
  return ['vegan', 'vegetarian'].find(k => (profile.diet || '').toLowerCase().includes(k)) || (/protein/i.test(profile.diet) ? 'protein' : 'balanced');
}

function scaled(recipe, people) {
  const items = recipe.items.map(parseItem).map(i => {
    const q = i.qty * people / 2, d = unitInfo(i.unit).dim;
    return { ...i, qty: d === 'g' || (d === 'ml' && !/tbsp/.test(i.unit)) ? Math.max(5, Math.ceil(q / 25) * 25) : /tbsp/.test(i.unit) ? round(q) : Math.ceil(q) };
  });
  return [...items, ...recipe.basics.map(name => ({ name, qty: null, unit: '' }))];
}

/** Normal plates to cook for: people, times how much they eat. */
const plates = state => state.profile.people * (state.profile.portion || 1);
/** Work out the amounts of planned built-in meals again, after the number of people or the portion changed. */
export function resizeMeals(state) {
  for (const m of state.meals) if (m.status === 'planned' && !m.of && !m.cooked) { const r = builtIn(m.name); if (r) m.ingredients = scaled(r, plates(state) * (m.nights || 1)); }
}
/** Runny once it's in a box: soups, stews and anything swimming in sauce. */
const RUNNY = /\b(soup|stew|chili|bolognese|meatballs|curry)\b|spinach pot|^Creamy/i;
export const runny = r => RUNNY.test(r.name.replace(/^Leftovers: /, ''));
/** With containers that leak, leave the runny meal preps out, as long as something else is left. */
const boxable = (state, list) => { if (!state.profile.dry) return list; const ok = list.filter(r => !r.batch || !runny(r)); return ok.some(r => r.batch) || !list.some(r => r.batch) ? ok : list; };
/** They only want dry meal prep from now on: swap what was planned but not cooked yet. */
export function dropRunny(state, today = todayStr(), rand = Math.random) {
  const wet = state.meals.filter(m => m.nights && m.date >= today && m.status === 'planned' && !m.cooked && runny(m) && builtIn(m.name)), names = [];
  for (const m of wet) if (m.slot === 'dinner') { const was = m.name; swapMeal(state, m.id, { today, rand }); names.push(`${was} is now ${m.name}`); } else { state.meals = state.meals.filter(x => x !== m && x.of !== m.id); names.push(`${m.name} is off`); }
  return names;
}
/** Recipes that suit the diet and contain nothing they avoid. */
export function fitting(state, plan = planOf(state.profile)) {
  return boxable(state, RECIPES.filter(r => r.diets.includes(plan) && !mealWarnings(state, { name: r.name, ingredients: [...r.items.map(parseItem), ...r.basics.map(name => ({ name }))] }).length));
}

function choose(state, recipes, date, used, before, after, rand) {
  const score = r => {
    const names = r.items.map(i => norm(parseItem(i).name));
    const rows = names.map(n => state.pantry.filter(p => norm(p.name) === n && (!p.expires || p.expires >= date)));
    const have = rows.filter(x => x.length).length / names.length;
    // Food going off within 3 days counts, the sooner the more.
    const urgent = rows.reduce((sum, x) => sum + Math.max(0, ...x.filter(p => p.expires).map(p => [4, 3, 2, 1].find((_, n) => p.expires <= addDays(date, n)) || 0)), 0);
    return have * 3 + urgent * 1.2 - (used.get(r.name) || 0) * 10 - (r.main === before ? 2.5 : 0) - (r.main === after ? 2.5 : 0) - (used.get('#' + r.main) || 0) * 0.8 + rand() * 1.5;
  };
  return recipes.map(r => [score(r), r]).sort((a, b) => b[0] - a[0])[0][1];
}
const mainOf = m => m && RECIPES.find(r => r.name === m.name)?.main;
const howTo = (r, nights = 1, slot = 'dinner', ahead) => ahead ? `About ${r.mins} minutes. ${r.steps} Make it on ${weekday(ahead)}. Pack ${nights === 1 ? 'it' : `${nights} portions`} in small containers and put ${nights === 1 ? 'it' : 'them'} in the fridge within 2 hours. Keeps ${KEEPS} days.` : `About ${r.mins} minutes. ${r.steps}${nights > 1 ? ` Makes ${nights} ${slot === 'dinner' ? 'dinners' : 'meals'}. Eat one. Pack the rest in ${nights - 1} small ${nights === 2 ? 'container' : 'containers'}, one ${slot === 'dinner' ? 'dinner' : 'meal'} each, and put ${nights === 2 ? 'it' : 'them'} in the fridge within 2 hours. Keeps ${KEEPS} days. No room or no containers? Use zip bags, laid flat, and stack them.` : ''}`;
const asMeal = (r, date, people, nights = 1) => ({ name: r.name, date, slot: 'dinner', ingredients: scaled(r, people * nights), steps: howTo(r, nights) });
/** Name the nth leftovers of a meal and give them their own twist. */
function dress(left, name, n) {
  const twist = TWISTS[name]?.[n % 2];
  if (builtIn(name)?.cold) { left.name = `Leftovers: ${name}`; left.steps = 'Already made. Eat it cold, straight from the fridge.'; delete left.twist; return; }
  left.name = `Leftovers: ${name}`;
  left.steps = `Already cooked. Whatever you do with it, heat it until it is steaming hot all the way through${/salad/.test(twist || '') ? ', unless you eat it cold straight from the fridge' : ''}.${twist ? ` To change it up: ${twist[0].toLowerCase()}${twist.slice(1)}.` : ''}`;
  if (twist) left.twist = twist; else delete left.twist;
}
/** Put leftovers of a cooked meal on a day. */
function addLeftovers(state, cook, date, today) {
  const [left] = addMeals(state, [{ name: 'Leftovers', date, slot: cook.slot, ingredients: [] }], today);
  dress(left, cook.name, (cook.nights || 1) - 1);
  left.of = cook.id; cook.nights = (cook.nights || 1) + 1;
}
const NONE_FIT = 'None of the built-in dinners fit everything you avoid. Try another diet, or add meals yourself.';

/** Forget planned and past meals after half a year, so the saved data stays small. */
export function tidy(state, today = todayStr()) {
  const old = addDays(today, -183), n = state.meals.length;
  state.meals = state.meals.filter(m => m.date >= old);
  return n - state.meals.length;
}

/** Fill the next 7 days with dinners. startOver also replaces dinners already planned. */
export function planWeek(state, { plan, startOver = false, today = todayStr(), rand = Math.random } = {}) {
  if (plan) setProfile(state, { plan });
  const recipes = fitting(state);
  if (!recipes.length) throw new Error(NONE_FIT);
  if (startOver) state.meals = state.meals.filter(m => !(m.status === 'planned' && m.slot === 'dinner' && m.date >= today && !m.out && !m.fast && !m.cooked && !isCooked(cookOf(state, m))));
  const used = new Map(), count = name => { const main = RECIPES.find(r => r.name === name)?.main; for (const k of [name, main && '#' + main]) if (k) used.set(k, (used.get(k) || 0) + 1); };
  for (const m of state.meals) if (m.date >= addDays(today, -10)) count(m.name);
  const prep = planOf(state.profile) === 'mix', open = d => d < addDays(today, 7) && !at(d), busy = d => state.profile.busyDays.includes(weekday(d));
  let big = state.meals.filter(m => m.nights && m.date >= today).length, cooks = 0;
  const at = d => state.meals.find(m => m.date === d && m.slot === 'dinner');
  let n = 0;
  for (let i = 0; i < 7; i++) {
    const date = addDays(today, i);
    if (at(date) || state.profile.busyDays.includes(weekday(date))) continue;
    // Your mix: two meal prep days a week, each covering the next two dinners too, busy days first. Then a quick cook now and then.
    const next = prep && big < 2 ? [1, 2, 3].map(k => addDays(date, k)).filter(open).sort((a, b) => busy(b) - busy(a)).slice(0, 2).sort() : [];
    const pool = prep ? recipes.filter(r => next.length ? r.batch : !r.batch) : recipes, nights = pool.length ? 1 + next.length : 1;
    const r = choose(state, pool.length ? pool : recipes, date, used, mainOf(at(addDays(date, -1))), mainOf(at(addDays(date, 1))), rand);
    const [meal] = addMeals(state, [asMeal(r, date, plates(state), nights)], today);
    if (nights > 1) { for (const d of next) { addLeftovers(state, meal, d, today); n++; } big++; }
    count(r.name);
    n++; cooks++;
  }
  return n ? `${n} ${n === 1 ? 'dinner' : 'dinners'} planned${cooks < n ? `, and you only cook ${cooks === 1 ? 'once' : cooks === 2 ? 'twice' : `${cooks} times`}` : ''}. Your shopping list is ready.` : 'Your week is already full.';
}

/** Fill the meals they want made ahead: days in a row share one cook, on the first day or the last day before it with time to cook.
 *  startOver clears what the planner put there; replace also swaps out single planned meals on those spots. */
export function planPrep(state, { startOver = false, replace = false, today = todayStr(), rand = Math.random } = {}) {
  if (startOver) for (const m of state.meals.filter(m => m.status === 'planned' && m.date >= today && (m.slot === 'dinner' || m.auto) && !m.out && !m.fast && !m.cooked && !isCooked(cookOf(state, m)))) if (state.meals.includes(m)) state.meals = state.meals.filter(x => x !== m);
  const rules = state.profile.prep || {}, plan = planOf(state.profile), need = ['vegan', 'vegetarian', 'lowcarb'].includes(plan) && plan, busy = d => state.profile.busyDays.includes(weekday(d)), used = new Map(), list = [];
  for (const m of state.meals) if (m.date >= addDays(today, -4)) used.set(m.name, 1);
  for (const slot of SLOTS) {
    const fits = r => r.batch && (r.slot || 'dinner') === slot || slot === 'lunch' && r.batch && !r.slot || slot === 'lunch' && r.batch && r.slot === 'dinner';
    const pool = boxable(state, ALL.filter(r => fits(r) && (!need || r.diets.includes(need)) && !mealWarnings(state, { name: r.name, ingredients: [...r.items.map(parseItem), ...r.basics.map(name => ({ name }))] }).length));
    if (!pool.length) continue;
    const on = d => state.meals.filter(m => m.date === d && m.slot === slot), free = d => rules[weekday(d)]?.includes(slot) && on(d).every(m => replace && m.auto && m.status === 'planned' && !m.nights && !m.of && !m.out && !m.fast);
    for (let i = 0; i < 7; i++) {
      const first = addDays(today, i); if (!free(first)) continue;
      const cookOn = [0, -1, -2].map(n => addDays(first, n)).find(d => d >= today && !busy(d)); if (!cookOn) continue;
      const days = [first]; while (days.length < KEEPS && free(addDays(days.at(-1), 1)) && (cookOn === first || busy(addDays(days.at(-1), 1))) && addDays(days.at(-1), 1) <= addDays(cookOn, KEEPS)) days.push(addDays(days.at(-1), 1));
      const r = choose(state, pool, cookOn, used, null, null, rand), ahead = cookOn < first ? cookOn : undefined;
      const [cook] = addMeals(state, [{ name: r.name, date: first, slot, ingredients: scaled(r, plates(state) * days.length).map(x => swapIn(state, x, cookOn)), steps: howTo(r, days.length, slot, ahead) }], today);
      cook.auto = true; if (ahead) cook.cookOn = ahead;
      for (const d of days.slice(1)) { addLeftovers(state, cook, d, today); state.meals.at(-1).auto = true; }
      used.set(r.name, 1); used.set('#' + r.main, (used.get('#' + r.main) || 0) + 1); list.push({ name: r.name, slot, cookOn, days }); i += days.length - 1;
    }
  }
  return list;
}
/** Put a different dinner that fits the diet on the same day. */
export function swapMeal(state, id, { today = todayStr(), rand = Math.random } = {}) {
  const own = findMeal(state, id); if (own.cooked) throw new Error('This is already cooked. You can move it or take it off.');
  delete own.macros; delete own.out; delete own.fast;
  const meal = findMeal(state, id), left = leftoversOf(state, meal), all = (meal.slot === 'dinner' ? fitting(state) : fittingSmall(state, meal.slot)).filter(r => r.name !== meal.name);
  // A bigger cook swaps for another bigger cook, so its leftovers day stays covered.
  const same = all.filter(r => planOf(state.profile) !== 'mix' || r.batch === left.length > 0), recipes = same.length ? same : all;
  if (!recipes.length) throw new Error(NONE_FIT);
  if (meal.slot !== 'dinner' && all.length && all[0].slot) return swapSmall(state, meal, rand);
  const used = new Map([[...(meal.swapped || [])], state.meals.filter(m => m.date >= addDays(today, -10)).map(m => m.name)].flat().map(n => [n, 1]));
  const r = choose(state, recipes, meal.date, used, null, null, rand);
  if (meal.of) { const date = meal.date, others = state.meals.filter(m => m !== meal); takeOff(state, meal); state.meals = [...others, meal]; meal.date = date; delete meal.of; delete meal.twist; }
  left.sort(bySlot).forEach((m, n) => dress(m, r.name, n));
  Object.assign(meal, asMeal(r, meal.date, plates(state), meal.nights || 1), meal.cookOn && { steps: howTo(r, meal.nights || 1, meal.slot, meal.cookOn) }, { slot: meal.slot, swapped: [...(meal.swapped || []), meal.name].slice(-12) });
  return `Swapped for ${meal.name}.`;
}

// ---------- breakfasts, lunches and snacks ----------
/** The easy meals for a time of day that suit the diet and contain nothing they avoid. */
function fittingSmall(state, slot) {
  const plan = planOf(state.profile), need = ['vegan', 'vegetarian', 'lowcarb'].includes(plan) && plan;
  return SMALL.filter(r => r.slot === slot && (!need || r.diets.includes(need)) && !mealWarnings(state, { name: r.name, ingredients: [...r.items.map(parseItem), ...r.basics.map(name => ({ name }))] }).length);
}
const asSmall = (r, date, people) => ({ name: r.name, date, slot: r.slot, ingredients: scaled(r, people), steps: `About ${r.mins} ${r.mins === 1 ? 'minute' : 'minutes'}. ${r.steps}` });
const VARIETY = { breakfast: 2, lunch: 3, snack: 2 };
/** Fill the next 7 days' other meals. Only a few different ones, so there is less to buy and store. */
export function planSmall(state, { startOver = false, today = todayStr(), rand = Math.random } = {}) {
  if (startOver) state.meals = state.meals.filter(m => !(m.auto && m.slot !== 'dinner' && m.status === 'planned' && m.date >= today));
  let n = 0;
  for (const [slot, kinds] of Object.entries(VARIETY)) {
    const used = new Map(), picks = [];
    let pool = fittingSmall(state, slot);
    while (picks.length < kinds && pool.length) {
      const r = choose(state, pool, today, used, null, null, rand);
      picks.push(r); pool = pool.filter(x => x !== r && x.main !== r.main).length ? pool.filter(x => x !== r && x.main !== r.main) : pool.filter(x => x !== r);
    }
    if (!picks.length) continue;
    for (let i = 0; i < 7; i++) {
      const date = addDays(today, i);
      if (state.meals.some(m => m.date === date && m.slot === slot)) continue;
      const [meal] = addMeals(state, [asSmall(picks[i % picks.length], date, plates(state))], today);
      meal.auto = true; n++;
    }
  }
  return n;
}
function swapSmall(state, meal, rand) {
  // A cook for several meals takes its leftovers along; leftovers become a fresh meal.
  if (meal.of || meal.nights) { const { date } = meal; takeOff(state, meal); state.meals.push(meal); meal.date = date; delete meal.of; delete meal.twist; delete meal.nights; delete meal.cookOn; }
  const old = [...(meal.swapped || []), meal.name], all = fittingSmall(state, meal.slot).filter(r => r.name !== meal.name), fresh = all.filter(r => !old.includes(r.name));
  const pool = fresh.length ? fresh : all, r = choose(state, pool, meal.date, new Map(), null, null, rand);
  Object.assign(meal, asSmall(r, meal.date, plates(state)), { auto: true, swapped: fresh.length ? old.slice(-12) : [meal.name] });
  return `Swapped for ${meal.name}.`;
}
/** Rough macros of one plate, or null when something in it isn't known. Leftovers count as what they are left over from. */
export function macrosOf(state, meal) {
  if (meal.macros) return meal.macros;
  const m = cookOf(state, meal) || meal;
  if (m.macros) return m.macros;
  const r = meal.of && m === meal && ALL.find(x => meal.name.endsWith(x.name));
  return r ? plateOf(scaled(r, 2 * (state.profile.portion || 1)), 2, { norm, unitInfo }) : plateOf(m.ingredients, state.profile.people * (m.nights || 1), { norm, unitInfo });
}

// ---------- what it costs (rough) ----------
const PRICED = new Map(Object.entries(PRICES).map(([name, [price, size, unit, loose]]) => [norm(name), { price, size, unit, loose }]));
/** Rough price of an amount. used: only the part a recipe takes; otherwise whole packs, like at the till. */
function priceOf({ name, qty, unit }, used) {
  const p = PRICED.get(norm(name)) || PRICED.get(plain(norm(name)));
  if (!p) return null;
  if (qty == null) return used ? 0.15 : p.price;
  const { dim, f } = unitInfo(unit);
  if (dim !== unitInfo(p.unit).dim) return null;
  const packs = (qty * f) / p.size;
  return p.price * (used || p.loose ? packs : Math.max(1, Math.ceil(packs - 0.1)));
}
/** { total, unknown } for a list of things to buy. */
export function shopCost(items) {
  const costs = items.map(i => priceOf(i));
  return { total: Math.round(costs.reduce((a, c) => a + (c || 0), 0)), unknown: items.filter((_, i) => costs[i] == null).map(i => i.name) };
}
/** Rough cost of one serving, or null when a price is missing. */
export function servingCost(state, meal) {
  const costs = meal.ingredients.map(i => priceOf(i, true));
  if (!costs.length || costs.includes(null)) return null;
  return costs.reduce((a, c) => a + c, 0) / state.profile.people / (meal.nights || 1);
}
/** "$75 a week" -> 75, "$320 a month" -> 74 */
export function weeklyBudget(profile) {
  const n = Number(((profile.budget || '').replace(/,/g, '').match(/\d+(\.\d+)?/) || [])[0]);
  return n > 0 ? Math.round(/month/i.test(profile.budget) ? n * 12 / 52 : n) : null;
}

// ---------- the meals to drag onto a day ----------
/** Foods that do the same job. The first one at home gets used. */
const ALIKE = { 'chicken nugget': ['cooked chicken nugget', 'frozen chicken nugget'], 'white bean': ['canned bean'], 'canned bean': ['white bean', 'black bean', 'kidney bean'], 'chicken': ['frozen chicken', 'chicken breast', 'chicken thigh'], 'ground beef': ['frozen ground beef'], 'lemon': ['lime'], 'lime': ['lemon'] };
const usable = (state, name, date) => state.pantry.some(p => norm(p.name) === norm(name) && (!p.expires || p.expires >= date));
const swapIn = (state, i, date) => { if (usable(state, i.name, date)) return i; const alt = (ALIKE[norm(i.name)] || []).map(n => state.pantry.find(p => norm(p.name) === n && usable(state, p.name, date))).find(Boolean); return alt ? { ...i, name: alt.name.toLowerCase() } : i; };
/** Every meal they could put on a day: { key, name, slot, nights, mins, steps, ingredients, missing, nice, macros, mine }. missing: what they'd have to buy. nice: seasoning they don't have. */
export function mealBook(state, today = todayStr()) {
  const plan = planOf(state.profile), need = ['vegan', 'vegetarian', 'lowcarb'].includes(plan) && plan, people = state.profile.people;
  const built = ALL.filter(r => !need || r.diets.includes(need)).map(r => {
    const nights = r.batch ? 3 : 1, slot = r.slot || 'dinner';
    return { key: r.name, name: r.name, slot, nights, mins: r.mins, steps: howTo(r, nights, slot).replace(/^About \d+ minutes?\. /, ''), ingredients: scaled(r, plates(state) * nights), basics: r.basics.map(norm).filter(n => n !== 'flour') };
  }).filter(r => !mealWarnings(state, r).length);
  const mine = state.recipes.map(r => ({ key: r.id, name: r.name, slot: r.slot, nights: r.nights, steps: r.steps, ingredients: r.ingredients, basics: [], mine: true }));
  return [...mine, ...built].map(({ basics, ...r }) => {
    const pantry = structuredClone(state.pantry), ingredients = r.ingredients.map(i => swapIn(state, i, today)), missing = [], nice = [];
    for (const i of ingredients) { const x = consume(pantry, i, today); if (x.missing !== 0) (basics.includes(norm(i.name)) ? nice : missing).push(i.name); }
    return { ...r, ingredients, missing, nice, macros: plateOf(ingredients, people * r.nights, { norm, unitInfo }) };
  });
}
/** Save a meal of their own. food: one ingredient per line, for the whole pot. */
export function saveRecipe(state, { id, name, slot, nights, food, steps }) {
  const old = id && state.recipes.find(r => r.id === id), clean = str(name, 80), n = Number(nights);
  if (!clean) throw new Error('Give it a name.');
  const ingredients = String(food || '').split('\n').filter(t => t.trim()).slice(0, 40).map(t => cleanItem(parseItem(t)));
  if (!ingredients.length) throw new Error('Add at least one thing that goes in.');
  const r = { id: old ? old.id : randomUUID(), name: clean, slot: SLOTS.includes(slot) ? slot : 'dinner', nights: n >= 1 && n <= 4 ? Math.round(n) : 1, ingredients, steps: str(steps, 3000) };
  if (old) Object.assign(old, r); else state.recipes.push(r);
  return r;
}
/** Put a meal from the book on a day. One that makes several meals also fills up to that many of the next 3 days, empty ones first. */
export function placeRecipe(state, key, date, slot, today = todayStr()) {
  const r = mealBook(state, today).find(x => x.key === key);
  if (!r) throw new Error('That meal is not there any more.');
  if (!isDate(date) || date < today) throw new Error('Pick today or a later day.');
  const at = SLOTS.includes(slot) ? slot : r.slot, on = d => state.meals.filter(m => m.date === d && m.slot === at);
  if (on(date).some(m => m.status === 'done')) throw new Error('You already ate that one.');
  for (const m of on(date)) takeOff(state, m);
  // Never push out something that is already cooked, or that later meals depend on.
  const free = d => on(d).every(m => m.status === 'planned' && !m.fast && !m.out && !m.nights && !isCooked(cookOf(state, m)));
  const days = [1, 2, 3].map(n => addDays(date, n)).filter(free).sort((a, b) => on(a).length - on(b).length || a.localeCompare(b)).slice(0, r.nights - 1).sort();
  const nights = 1 + days.length, own = r.mine ? null : builtIn(r.name);
  const ingredients = nights === r.nights ? r.ingredients : own ? scaled(own, plates(state) * nights).map(i => swapIn(state, i, today)) : shrink(r.ingredients, nights / r.nights);
  const [meal] = addMeals(state, [{ name: r.name, date, slot: at, ingredients, steps: own ? howTo(own, nights, at) : r.steps }], today);
  for (const d of days) addLeftovers(state, meal, d, today);
  return `${r.name} is on ${weekday(date)}${days.length ? `, with leftovers on ${days.map(weekday).join(' and ')}` : ''}.`;
}
