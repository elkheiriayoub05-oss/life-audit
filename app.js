// The screens. Everything is saved privately in the owner's Claude account.
import * as L from './logic.js';
import { openStore } from './store.js';
import { ask, explain } from './chat.js';
import { FOODS, DIETS, DAYS } from './foods.js';
import { PLANS } from './recipes.js';
import { TYPICAL_WEEK } from './prices.js';
import { storeTip } from './storage.js';
import * as X from './life.js';
import { dayEditor, lifeScreens } from './life-ui.js';
import { mealScreen } from './meals-ui.js';

const $ = id => document.getElementById(id);
const TITLES = { cal: 'Calendar', overview: 'Overview', meals: 'Meals', list: 'Groceries', pantry: 'Groceries', chat: 'Chat', settings: 'You' };
let state = L.emptyState(), S = view(), tab = 'cal', store = null, sample = null, ready = false, step = 0, inWelcome = false;
const local = window.claude?.local; // the website version, where everything stays on the phone
let ans = null, lifeOnly = false;
let sending = '', chatError = '', doing = '', writing = '', ctl = null, undo = null;

/** What the screens show, worked out from the saved data. */
function view() {
  const today = L.todayStr();
  return {
    today, profile: state.profile, chat: state.chat, list: L.shoppingList(state, today),
    meals: state.meals.filter(m => m.date >= L.addDays(today, -7)).map(m => ({ ...m, warn: L.mealWarnings(state, m), freeze: L.freezeIt(state, m) })).sort((a, b) => a.date.localeCompare(b.date) || L.SLOTS.indexOf(a.slot) - L.SLOTS.indexOf(b.slot)),
    pantry: [...state.pantry].sort((a, b) => (a.expires || '9999').localeCompare(b.expires || '9999') || a.name.localeCompare(b.name)),
  };
}

function h(tag, props = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k in el && k !== 'list') el[k] = v; else el.setAttribute(k, v);
  }
  el.append(...kids.flat(Infinity).filter(k => k != null && k !== false));
  return el;
}
const date = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d, 12); };
const plus = (s, n) => { const d = date(s); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const day = (s, style = 'long') => date(s).toLocaleDateString('en', { weekday: style });
const near = s => s === S.today ? 'today' : s === plus(S.today, 1) ? 'tomorrow' : s < plus(S.today, 7) && s > S.today ? day(s) : date(s).toLocaleDateString('en', { month: 'short', day: 'numeric' });
const qty = i => i.qty == null ? '' : `${i.qty}${i.unit ? ' ' + i.unit : ''}`;

// ---------- changing things ----------
const SHARED = ['profile', 'pantry', 'extras', 'ticks', 'meals', 'recipes', 'blocks', 'logs', 'routine'];
const copyOf = () => structuredClone(Object.fromEntries(SHARED.map(k => [k, state[k]])));
const avoids = name => L.mealWarnings(state, { name, ingredients: [] }).length > 0;
const swapMilk = i => L.norm(i.name) === 'milk' && avoids('milk') ? { ...i, name: 'almond milk' } : i;
const OPS = {
  addPantry: a => { const i = swapMilk(L.parseItem(a.text)); L.addPantry(state, [i]); return `${i.name} is in the pantry.`; },
  editPantry: a => {
    const p = state.pantry.find(x => x.id === a.id);
    if (!p) throw new Error('That item is not there any more.');
    const name = a.name.trim().slice(0, 80), qty = a.qty.trim() === '' ? null : Number(a.qty.replace(',', '.'));
    if (!name) throw new Error('It needs a name.');
    if (qty !== null && !(qty > 0 && qty < 1e6)) throw new Error('The amount should be a number above zero.');
    const expires = L.isDate(a.expires) ? a.expires : null;
    if (p.frozen && !a.expires) delete p.frozen;
    Object.assign(p, { name, qty, unit: a.unit.trim().slice(0, 20), staple: a.staple, about: !!p.about && expires === p.expires, expires });
    return 'Saved.';
  },
  deletePantry: a => { const p = state.pantry.find(x => x.id === a.id); state.pantry = state.pantry.filter(x => x !== p); return `${p?.name || 'It'} is gone from your kitchen.`; },
  usedUp: a => { const p = state.pantry.find(x => x.id === a.id); if (!p) return; state.pantry = state.pantry.filter(x => x !== p); L.addExtras(state, [{ name: p.name }]); return `${p.name} is on your shopping list.`; },
  tapFood: a => { if (a.on) L.addPantry(state, [{ name: a.name }]); else L.removePantry(state, [a.name]); },
  addList: a => { const i = swapMilk(L.parseItem(a.text)); L.addExtras(state, [i]); },
  removeList: a => { L.removeExtras(state, [a.name]); return 'Removed.'; },
  tick: a => L.tick(state, a.key, a.on),
  haveIt: a => { L.stockUp(state, a.key); return 'Moved to the pantry.'; },
  allArrived: () => { for (const i of L.shoppingList(state).items) L.tick(state, i.key, true); const n = L.stockUp(state); return `${n} ${n === 1 ? 'thing' : 'things'} added to what you have.`; },
  doneShopping: () => { const n = L.stockUp(state); return `${n} ${n === 1 ? 'thing' : 'things'} moved to the pantry.`; },
  planWeek: a => {
    if (a.plan) L.setProfile(state, { plan: a.plan });
    const prep = L.planPrep(state, { startOver: a.startOver }).reduce((n, x) => n + x.days.length, 0), dinners = L.planWeek(state, { ...a, startOver: false }), n = prep + L.planSmall(state);
    return !n ? dinners : dinners.startsWith('Your week') ? `${n} meals added. Your shopping list is ready.` : dinners.replace(' Your shopping list', ` Also ${n} other meals. Your shopping list`);
  },
  setPrep: a => {
    L.setProfile(state, { prep: a.prep, dry: a.dry }); const off = a.dry ? L.dropRunny(state) : [];
    if (off.length && !state.profile.prep) return `${off.join('. ')}.`;
    if (!state.profile.prep) return 'Saved. Nothing is made ahead now.';
    const list = L.planPrep(state, { replace: true }), days = [...new Set(list.map(x => x.cookOn))].sort().map(L.weekday);
    if (off.length) return `Saved. ${off.join('. ')}.`;
    return list.length ? `Saved. You cook on ${days.join(' and ')}, and it's on your calendar.` : 'Saved. The planner follows this from now on.';
  },
  cookAhead: a => L.cookAhead(state, a.id, a.on),
  setup: a => { X.setRoutine(state, a); return 'Saved.'; },
  prepTime: a => { X.setRoutine(state, { prepAt: { [a.day]: a.time } }); return a.time ? `Meal prep on ${a.day}s is set.` : 'The app picks the time again.'; },
  setDays: a => {
    const old = state.routine.about, of = kind => state.blocks.filter(b => b.kind === kind && !b.date).flatMap(b => b.days);
    X.autoPlan(state, { goal: 'fit', when: 'after', ...old, days: a.days, trainDays: of('train'), stretch: of('stretch').length > 0 }); return 'Your days are saved.';
  },
  autoPlan: a => {
    const text = X.autoPlan(state, a); let food = '';
    if (state.welcomed && state.meals.some(m => m.status === 'planned' && m.date >= L.todayStr())) return 'Saved. Your meals stayed as they were.';
    try { food = OPS.planWeek({}); } catch (e) { food = e.message; }
    return food.startsWith('Your week') ? text : `${text} ${food}`;
  },
  restore: a => { X.readBackup(state, a.text); state.welcomed = true; return 'Your backup is back.'; },
  saveBlock: a => { X.saveBlock(state, a); return a.id ? 'Saved.' : 'Added to your calendar.'; },
  removeBlock: a => { X.removeBlock(state, a.id); return 'Deleted.'; },
  skipBlock: a => { X.setOff(state, a.date, a.id, true); return 'Skipped for that day.'; },
  blockDone: a => { X.setDone(state, a.date, a.id, a.on); },
  slept: a => { X.setSlept(state, a.date, a.hours); return a.hours === null ? 'Cleared.' : 'Saved.'; },
  ateAll: a => {
    const old = state.meals.filter(m => m.status === 'planned' && !m.fast && m.date < S.today && m.slot !== 'dinner');
    for (const m of old) if (a.yes) L.markDone(state, m.id); else L.dropMeal(state, m.id);
    return a.yes ? 'Nice. Their food came out of the pantry.' : 'Cleared.';
  },
  placeRecipe: a => L.placeRecipe(state, a.key, a.date, a.slot),
  placeMeal: a => { const m = L.findMeal(state, a.id); delete m.auto; return L.moveMeal(state, a.id, a.date, undefined, a.slot); },
  saveRecipe: a => { const r = L.saveRecipe(state, a); return a.id ? 'Saved. Meals already on a day stay as they were.' : `${r.name} is in My meals.`; },
  deleteRecipe: a => { state.recipes = state.recipes.filter(r => r.id !== a.id); return 'Deleted.'; },
  mealSwap: a => L.swapMeal(state, a.id),
  needMore: a => { L.addExtras(state, [a.item]); return `${a.item.name} is on the list.`; },
  mealDone: a => L.markDone(state, a.id),
  mealUndo: a => L.unmarkDone(state, a.id),
  eatOut: a => L.eatOut(state, a),
  fast: a => L.fast(state, a),
  freeze: a => L.freeze(state, a.id),
  mealSkip: a => L.skipMeal(state, a.id).text,
  mealMove: a => {
    const m = L.findMeal(state, a.id), moved = a.date !== m.date ? L.moveMeal(state, a.id, a.date) : 'Saved.';
    const was = X.eatTime(state, m); delete m.time;
    if (a.time && a.time !== was && a.every === 'week') X.setRoutine(state, { eatDays: { [L.weekday(m.date)]: { [m.slot]: a.time } } });
    else if (a.time && a.time !== X.eatTime(state, m)) m.time = a.time;
    return moved;
  },
  mealDrop: a => L.dropMeal(state, a.id),
  profile: a => { L.setProfile(state, a); return 'Saved.'; },
  clearChat: () => { state.chat = []; return 'Chat cleared.'; },
  undo: () => { if (undo) Object.assign(state, undo); undo = null; return 'Undone.'; },
};
function save() { S = view(); store?.save(state); }
function act(op, args, quiet) {
  if (!ready) { toast('Still getting your groceries. Try again in a moment.'); return false; }
  const before = copyOf();
  let message;
  try { message = OPS[op](args || {}); } catch (e) { Object.assign(state, before); toast(e.message); return false; }
  if (!['tick', 'undo', 'clearChat', 'tapFood'].includes(op)) undo = before;
  save(); draw();
  if (message && !quiet) toast(message, op !== 'undo' && op !== 'clearChat');
  return true;
}
let toastTimer;
function toast(text, undo) {
  const t = $('toast');
  t.firstElementChild.textContent = text; t.lastElementChild.hidden = !undo; t.hidden = false;
  clearTimeout(toastTimer); toastTimer = setTimeout(() => { t.hidden = true; }, Math.max(5000, text.length * 80));
}
$('toast').lastElementChild.onclick = () => { $('toast').hidden = true; act('undo'); };

// ---------- screens ----------
function show(t) {
  tab = t;
  const at = !ready ? 'loading' : inWelcome ? 'welcome' : t;
  for (const s of document.querySelectorAll('main>section')) s.hidden = s.id !== at;
  for (const b of document.querySelectorAll('nav button')) b.toggleAttribute('aria-current', b.dataset.tab === (t === 'pantry' ? 'list' : t));
  for (const b of document.querySelectorAll('[data-go]')) b.ariaPressed = String(b.dataset.go === t);
  $('title').textContent = TITLES[t];
  document.querySelector('header').hidden = document.querySelector('nav').hidden = at === 'loading' || at === 'welcome';
  draw();
}
function draw() { if (!ready) return; if (inWelcome) welcome(); else DRAW[tab](); }
const planCards = (now, tap) => h('div', { className: 'plans' }, Object.entries(PLANS).map(([k, p]) => h('button', { type: 'button', ariaPressed: String(k === now), onclick: () => tap(k) }, h('b', {}, p.name), h('small', {}, p.about))));
function dietSheet() {
  let plan = L.planOf(state.profile);
  const redraw = () => sheet(h('h2', {}, 'Pick a diet'), planCards(plan, k => { plan = k; const at = $('sheet').scrollTop; $('sheet').close(); redraw(); $('sheet').scrollTop = at; }),
    h('div', { className: 'btns' }, h('button', { className: 'main', onclick: go('planWeek', { plan, startOver: true }) }, 'Make me a new week'), h('button', { onclick: go('profile', { plan }) }, 'Keep my meals'), h('button', { onclick: shut }, 'Close')),
    h('p', { className: 'quiet' }, 'A new week replaces every dinner planned from today on, and the breakfasts, lunches and snacks the app picked.'));
  redraw();
}

const DRAW = {
  chat() {
    const out = [h('div', { className: 'msg' }, 'Hi! Just talk to me like you would to a friend. Tell me what you ate, cooked, bought or ran out of, or what changed in your week, and I\'ll update the app.')];
    for (const m of S.chat) out.push(h('div', { className: `msg ${m.role === 'user' ? 'user' : ''}` }, m.text));
    if (!S.chat.length && !sending && sample) out.push(h('div', { className: 'chips' },
      ['I just bought ', 'I ran out of ', 'I\'m eating out tonight at ', 'What can I make tonight?'].map(t => h('button', { onclick: () => { if (t.endsWith('?')) return send(t); $('chattext').value = t; $('chattext').focus(); } }, t.trim() + (t.endsWith(' ') ? '…' : '')))));
    const day = X.dayNow(state), prep = X.prepSteps(state, day), shown = S.chat.slice(-6).some(m => m.text?.startsWith('Here\'s your meal prep'));
    if (prep && !sending) out.push(h('div', { className: 'start' }, h('h3', {}, shown ? 'Still cooking?' : `Meal prep today at ${clockText(prep.from)}`), !shown && h('p', {}, 'I\'ll give you every step in the fastest order.'), h('button', { className: shown ? '' : 'main', onclick: () => prepGuide(day) }, shown ? 'Give me the steps again from now' : 'Walk me through it')));
    if (sending) out.push(h('div', { className: 'msg user' }, sending), h('div', { className: `msg ${writing ? '' : 'quiet busy'}` }, writing || doing || 'Thinking'), h('button', { className: 'stop', onclick: () => ctl?.abort() }, 'Stop'));
    if (chatError) out.push(h('div', { className: 'msg err' }, chatError));
    if (!sample && local) out.push(h('div', { className: 'start' }, h('h3', {}, 'Add the AI, if you want it'), h('p', {}, 'Everything else in the app works without it and is free. The chat needs your own AI key, which you pay for as you use it.'), h('button', { className: 'main', onclick: keySheet }, 'Add my AI key')));
    else if (!sample) out.push(h('div', { className: 'msg err' }, 'The chat can\'t run here. Open this page in the Claude app or at claude.ai while signed in. Everything else works.'));
    const log = $('log'), was = log.scrollTop, key = [S.chat.length, S.chat.at(-1)?.text, sending, writing, doing, chatError].join('|');
    log.replaceChildren(...out);
    // Stay put when nothing new came in, and start long steps at the top.
    const steps = !sending && S.chat.at(-1)?.text?.startsWith('Here\'s your meal prep') && [...log.querySelectorAll('.msg:not(.user):not(.err)')].at(-1);
    log.scrollTop = key === log.dataset.key && log.dataset.seen ? was : steps ? steps.offsetTop - log.offsetTop - 8 : log.scrollHeight;
    log.dataset.key = key; log.dataset.seen = log.clientHeight ? '1' : '';
    document.querySelector('.go').disabled = !!sending || !sample;
  },

  cal() { life.cal(); },
  overview() { life.overview(); },
  meals() { meals.draw(); },

  list() {
    const { items } = S.list, check = S.list.check.filter(c => !items.some(i => i.extra && L.norm(i.name) === L.norm(c.name))), out = [];
    const on = i => i.ticked;
    if (!items.length) out.push(h('p', { className: 'quiet' }, S.meals.some(m => m.status === 'planned' && m.date >= S.today) ? 'You have everything for the meals you planned.' : 'Nothing to buy yet. Plan some meals and what you\'re missing shows up here.'));
    if (items.length) out.push(costCard(items), h('button', { className: 'wide', onclick: orderSheet }, 'Order on DoorDash'));
    out.push(h('ul', {}, [...items].sort((a, b) => on(a) - on(b)).map(i => {
      const why = [i.spoiled ? 'Yours goes off before you need it' : '', i.why.length ? `For ${i.why.join(', ')}` : ''].filter(Boolean).join('. ').replace('For You ran out', 'You ran out');
      return h('li', { className: `row ${on(i) ? 'ticked' : ''}` },
        h('input', { type: 'checkbox', checked: on(i), ariaLabel: i.name, onchange: e => act('tick', { key: i.key, on: e.target.checked }) }),
        h('div', { className: 'name' }, h('span', {}, i.name), why && h('small', {}, why)),
        h('span', { className: 'qty' }, qty(i)),
        i.extra ? h('button', { className: 'small', onclick: () => act('removeList', { name: i.name }) }, 'Remove') : h('button', { className: 'small', onclick: () => act('haveIt', { key: i.key }) }, 'Have it'));
    })));
    if (check.length) out.push(h('h2', {}, 'Check you have enough'), h('ul', {}, check.map(c => h('li', { className: 'row pan' }, h('div', { className: 'name' }, c.name, h('small', {}, `For ${c.why.join(', ')}`)), h('span', { className: 'qty' }, qty(c)), h('button', { className: 'small', onclick: () => act('needMore', { item: { name: c.name, qty: c.qty, unit: c.unit } }) }, 'Buy more')))));
    if (items.some(on)) out.push(h('button', { className: 'wide main', onclick: () => act('doneShopping') }, 'Done shopping: move ticked to pantry'));
    if (items.length) out.push(h('button', { className: 'wide', onclick: copyList }, 'Copy list as text'), h('p', { className: 'quiet' }, 'Bad signal in the store? Open this page before you go in. Ticks are saved once you\'re connected again.'));
    $('listbody').replaceChildren(...out);
  },

  pantry() {
    const out = [];
    if (!S.pantry.length) out.push(h('p', { className: 'quiet' }, 'Nothing here yet. Type something above, tap foods below, or tell the chat what you have.'));
    const row = p => {
      const gone = p.expires && p.expires < S.today, soon = !p.frozen && p.expires && p.expires <= plus(S.today, 2);
      const when = p.frozen ? 'In the freezer' : p.expires && (gone ? `Past its date (${near(p.expires)})` : `Use by ${p.about ? 'about ' : ''}${near(p.expires)}`);
      return h('li', { className: 'row pan' }, h('button', { className: 'name plain', onclick: () => editPantry(p) }, p.name, (when || p.staple) && h('small', { className: soon ? 'warn' : '' }, [when, p.staple && 'Always keep some'].filter(Boolean).join('. '))),
        h('button', { className: 'small', ariaLabel: `Change ${p.name}`, onclick: () => editPantry(p) }, qty(p) || 'Edit'), h('button', { className: 'small', ariaLabel: `${p.name} is gone`, onclick: () => goneSheet(p) }, 'Gone'));
    };
    if (S.pantry.length) out.push(h('p', { className: 'quiet' }, 'Tap a food to change it. Tap Gone when it\'s finished.'));
    const first = S.pantry.filter(p => !p.frozen && p.expires && p.expires <= plus(S.today, 7)), rest = S.pantry.filter(p => !first.includes(p)).sort((a, b) => a.name.localeCompare(b.name));
    if (first.length) out.push(h('h2', {}, 'Use these first'), h('ul', {}, first.map(row)));
    if (rest.length) out.push(h('h2', {}, first.length ? 'Everything else' : 'At home'), h('ul', {}, rest.map(row)));
    const places = {}; for (const p of S.pantry.map(p => ({ name: p.name, ...storeTip(p.name) }))) if (p.place) (places[p.place] ||= []).push(p);
    $('keepbody').replaceChildren(...['Fridge', 'Freezer', 'Cupboard'].filter(k => places[k]).flatMap(k => [h('h3', {}, k), h('ul', {}, places[k].map(p => h('li', { className: 'keep' }, h('b', {}, p.name), h('small', {}, p.tip))))]));
    $('keep').hidden = !Object.keys(places).length;
    $('pantrybody').replaceChildren(...out);
    $('quickbody').replaceChildren(...foodPicker(true));
  },

  settings() {
    const p = S.profile, fact = (k, v) => [h('dt', {}, k), h('dd', {}, v || 'Not set')];
    $('settingsbody').replaceChildren(
      h('div', { className: 'btns' }, h('button', { className: 'main', onclick: wizard }, 'Plan it for me'), h('button', { onclick: life.setup }, 'Edit my times'), h('button', { onclick: dietSheet }, 'Change diet')),
      h('dl', {}, fact('Diet', PLANS[L.planOf(p)].name), fact('More about it', p.diet), fact('Never eat', p.avoid.join(', ')), fact('Cooking for', String(p.people)), fact('Budget', p.budget), fact('Stores', p.stores.join(', ')), fact('Busy days', p.busyDays.join(', ')), fact('Notes', p.notes)),
      h('button', { className: 'wide', onclick: editProfile }, 'Edit food details'),
      h('button', { className: 'wide', onclick: () => backupSheet() }, 'Backup or move to another phone'), local && h('button', { className: 'wide', onclick: keySheet }, local.hasKey() ? 'Change or remove my AI key' : 'Add my AI key'),
      h('button', { className: 'wide', onclick: () => { step = 0; ans = null; lifeOnly = false; inWelcome = true; show(tab); } }, 'Go through the welcome again'),
      h('h2', {}, 'Where your information goes'),
      h('p', {}, local ? 'Everything you enter stays in this browser on this device. There is no account, and nobody else can see it, including the person who sent you the link. If you clear your browser data it\'s gone, so make a backup now and then. On an iPhone, add the app to your home screen, or Safari may clear it when you don\'t open it for a while.' : 'Your calendar, sleep, meals, pantry, list and chat are saved in your Claude account. This page is private: only you can open it unless you share it, and even then your data stays hidden from others.'),
      h('p', {}, local ? 'The planning is built in and sends nothing anywhere. Only if you add an AI key and send a chat message, your message, recent chat, pantry, list, meals, calendar times and the facts above go to Anthropic, the company behind Claude, so it can answer.' : 'You don\'t need the chat: the diets and recipes are built in and nothing is sent anywhere to plan them. If you do send a chat message, Claude also reads your recent chat, pantry, list, meals, calendar times and the facts above, so it can answer. There is no extra bill; it uses your Claude plan\'s normal limits.'),
      h('p', {}, 'If you have an allergy, always check labels yourself. The warnings here can miss things. Macros are estimates, and this app isn\'t medical advice. Meals older than six months are cleared.'),
      h('button', { className: 'wide', onclick: () => act('clearChat') }, 'Clear the chat'));
  },
};

// ---------- welcome ----------
const have = name => state.pantry.some(p => L.norm(p.name) === L.norm(name));
const pick = (label, on, tap) => h('button', { type: 'button', ariaPressed: String(on), onclick: tap }, label);
const foodPicker = onlyNew => FOODS.map(([title, foods]) => [title, foods.filter(f => have(f) ? !onlyNew : !avoids(f))]).filter(([, f]) => f.length)
  .flatMap(([title, foods]) => [h('h3', {}, title), h('div', { className: 'pick' }, foods.map(f => pick(f, have(f), () => act('tapFood', { name: f, on: !have(f) }))))]);
const flip = (list, x) => list.includes(x) ? list.filter(y => y !== x) : [...list, x];

const FOOD_STEPS = [
  () => ['How do you want to eat?', 'Pick one. You can change it any time.', planCards(L.planOf(state.profile), k => act('profile', { plan: k }, true))],
  () => {
    const p = state.profile, isOn = d => { const [diet, avoid] = DIETS[d]; return (!diet || p.diet.split(', ').includes(diet)) && avoid.every(a => p.avoid.includes(a)); };
    const tap = d => {
      const turnOn = !isOn(d), on = Object.keys(DIETS).filter(x => x === d ? turnOn : isOn(x));
      const known = Object.values(DIETS), diets = p.diet.split(', ').filter(x => x && !known.some(k => k[0] === x)), other = p.avoid.filter(a => !known.some(k => k[1].includes(a)));
      act('profile', { diet: [...diets, ...on.map(x => DIETS[x][0]).filter(Boolean)].join(', '), avoid: [...new Set([...other, ...on.flatMap(x => DIETS[x][1])])] }, true);
    };
    const custom = p.avoid.filter(a => !Object.values(DIETS).some(k => k[1].includes(a)));
    return ['Anything you can\'t eat?', 'Tap everything that fits. Nothing to avoid? Just go on.',
      h('div', { className: 'pick' }, Object.keys(DIETS).map(d => pick(d, isOn(d), () => tap(d))), custom.map(a => pick(a, true, () => act('profile', { avoid: p.avoid.filter(x => x !== a) }, true)))),
      adder('Something else, like mushrooms', v => act('profile', { avoid: [...p.avoid, v] }, true))];
  },
  () => ['How many people do you cook for?', 'And which days are you too busy to cook?',
    h('div', { className: 'pick' }, [1, 2, 3, 4, 5, 6].map(n => pick(String(n), state.profile.people === n, () => act('profile', { people: n }, true)))),
    h('h3', {}, 'Busy days'), h('div', { className: 'pick' }, DAYS.map(d => pick(d, state.profile.busyDays.includes(d), () => act('profile', { busyDays: flip(state.profile.busyDays, d) }, true))))],
  () => ['What\'s in your kitchen?', 'Tap what you have. Your meals will use it first.', ...foodPicker(false)],
];
const answers = () => {
  const old = state.routine.about, trainDays = state.blocks.filter(b => b.kind === 'train' && !b.date).flatMap(b => b.days);
  return { goal: 'fit', kg: null, when: 'after', stretch: true, ...old, portion: state.profile.portion || 1, days: X.daysOf(state), trainDays: old || trainDays.length ? trainDays : ['Monday', 'Wednesday', 'Friday'] };
};
const choice = (options, now, tap) => h('div', { className: 'pick' }, options.map(([v, label]) => pick(label, v === now, () => { tap(v); welcome(); })));
const LIFE_STEPS = [
  () => ['What do you want most?', 'A few questions, then the app plans your week.', choice([['muscle', 'Build muscle'], ['lose', 'Lose fat'], ['fit', 'Stay fit and feel better']], ans.goal, v => { ans.goal = v; }),
    h('label', { className: 'gap' }, 'Your weight, if you want a protein goal', h('input', { id: 'w-kg', inputMode: 'decimal', value: ans.kg ? Math.round(ans.kg * (ans.lb ? 2.2046 : 1) * 10) / 10 : '', placeholder: 'Leave empty to skip', oninput: e => { ans.kg = Number(e.target.value.replace(',', '.')) / (ans.lb ? 2.2046 : 1) || null; } })),
    h('div', { className: 'pick gap' }, [[false, 'kg'], [true, 'lb']].map(([v, n]) => pick(n, !!ans.lb === v, () => { const typed = Number($('w-kg').value.replace(',', '.')); ans.lb = v; ans.kg = typed / (v ? 2.2046 : 1) || null; welcome(); }))),
    h('h3', {}, 'How much do you eat?'), choice([[1, 'Normal'], [1.25, 'A lot'], [1.5, 'A whole lot']], ans.portion, v => { ans.portion = v; })],
  () => ['What do your days look like?', 'Every day can be different. Tap a day, set its times, then tap the days that are the same.', dayEditor(h, ans.days)],
  () => ['Which days do you want to train?', 'New to it? 2 or 3 days is a good start. Tap nothing if not now.', h('div', { className: 'pick' }, DAYS.map(d => pick(d, ans.trainDays.includes(d), () => { ans.trainDays = flip(ans.trainDays, d); welcome(); }))),
    ans.trainDays.length > 0 && [h('h3', {}, 'When suits you best?'), choice([['morning', 'After waking up'], ['after', 'After work'], ['evening', 'Evening']], ans.when, v => { ans.when = v; })],
    h('h3', {}, 'Stretch for 10 minutes before bed?'), choice([[true, 'Yes'], [false, 'No']], ans.stretch, v => { ans.stretch = v; })],
];
const steps = () => lifeOnly ? LIFE_STEPS : [...LIFE_STEPS, ...FOOD_STEPS];
function wizard() { ans = answers(); step = 0; lifeOnly = inWelcome = true; show('cal'); }
function adder(placeholder, add) {
  const input = h('input', { placeholder, ariaLabel: placeholder, id: 'adder' });
  return h('form', { className: 'add', onsubmit: e => { e.preventDefault(); const v = input.value.trim(); if (v) add(v); } }, input, h('button', {}, 'Add'));
}
function finish(plan) {
  if (plan && !act('autoPlan', ans)) return;
  state.welcomed = true; inWelcome = false; ans = null; save(); show('cal');
}
function welcome() {
  ans ||= answers();
  const all = steps(), box = $('welcome'), top = box.scrollTop, last = step === all.length - 1;
  const [title, sub, ...rest] = all[step]();
  $('welcomebody').replaceChildren(...[h('div', { className: 'leave' }, h('button', { className: 'small', onclick: () => finish(false) }, state.welcomed ? 'Close' : 'Skip')), h('div', { className: 'steps-bar', ariaHidden: 'true' }, all.map((_, i) => h('i', { className: i <= step ? 'on' : '' }))), h('h2', {}, title), h('p', { className: 'quiet' }, sub), ...rest.flat(Infinity).filter(Boolean),
    local && !state.welcomed && step === 0 && fileButton('I already have a backup file', () => { inWelcome = false; ans = null; show('cal'); }),
    h('div', { className: 'next' }, step > 0 && h('button', { onclick: () => { step--; welcome(); box.scrollTop = 0; } }, 'Back'),
      h('button', { className: 'main', onclick: () => { if (step === 1) try { X.checkDays(ans.days); } catch (e) { return toast(e.message); } if (last) return finish(true); step++; welcome(); box.scrollTop = 0; } }, last ? state.welcomed ? 'Save' : 'Plan my week' : 'Next'))].flat().filter(Boolean));
  box.scrollTop = top;
}

const life = lifeScreens({ h, act, wizard: () => wizard(), draw: () => draw(), show: t => show(t), sheet: (...k) => sheet(...k), shut: () => shut(), state: () => state, today: () => S.today, openMeal: (m, it) => openMeal(m, it), prepGuide: d => prepGuide(d), pickMeal: d => meals.open(d) });

const meals = mealScreen({ h, act, show: t => show(t), sheet: (...k) => sheet(...k), shut: () => shut(), state: () => state, today: () => S.today, openMeal: m => openMeal(m) });

// ---------- pop-ups ----------
function sheet(...kids) { const d = $('sheet'); d.replaceChildren(...kids.flat().filter(Boolean)); d.showModal(); d.scrollTop = 0; }
const shut = () => $('sheet').close();
const field = (label, props) => h('label', {}, label, h(props.rows ? 'textarea' : 'input', props));
const buttons = (main, ...more) => h('div', { className: 'btns' }, h('button', { className: 'main' }, main), ...more, h('button', { type: 'button', onclick: shut }, 'Close'));
const values = f => Object.fromEntries([...f.elements].filter(e => e.name).map(e => [e.name, e.type === 'checkbox' ? e.checked : e.value]));
const form = (op, extra, ...kids) => h('form', { onsubmit: e => { e.preventDefault(); if (act(op, { ...extra, ...values(e.target) })) shut(); } }, ...kids);
const go = (op, args) => () => { shut(); act(op, args); };

function openMeal(m, it) {
  if (m.fast) return sheet(h('h2', {}, 'Nothing planned to eat'), h('p', {}, `You're skipping ${m.slot} on ${day(m.date)}.`), h('div', { className: 'btns' }, h('button', { className: 'main', onclick: go('mealDrop', { id: m.id }) }, 'I\'ll eat after all'), h('button', { onclick: shut }, 'Close')));
  const cost = L.servingCost(state, m), done = m.status === 'done', ahead = m.date > S.today, facts = L.macrosOf(state, m);
  sheet(h('h2', {}, m.name), h('p', { className: 'quiet' }, `${X.EATS[m.slot]}, ${day(m.date)}`),
    facts && h('dl', { className: 'macros' }, [['Calories', facts.kcal], ['Protein', `${facts.protein} g`], ['Carbs', `${facts.carbs} g`], ['Fat', `${facts.fat} g`]].map(([k, v]) => h('div', {}, h('dd', {}, String(v)), h('dt', {}, k)))),
    !done && m.cookOn && h('p', { className: 'quiet' }, m.cooked ? 'Already cooked. It\'s in your fridge.' : `Cook it on ${L.weekday(m.cookOn)}.`), !done && m.cookOn && m.cookOn <= S.today && h('button', { className: m.cooked ? 'wide' : 'wide main', onclick: go('cookAhead', { id: m.id, on: !m.cooked }) }, m.cooked ? 'Uncheck, not cooked yet' : 'I cooked it'),
    !done && h('div', { className: 'btns' }, !ahead && h('button', { className: 'main', onclick: go('mealDone', { id: m.id }) }, m.of || m.out || m.slot !== 'dinner' ? 'Ate it' : 'Made it'), h('button', { onclick: go('mealSwap', { id: m.id }) }, 'Swap'), m.slot === 'dinner' && h('button', { onclick: go('mealSkip', { id: m.id }) }, 'Not that day'), h('button', { onclick: go('mealDrop', { id: m.id }) }, 'Take off')),
    done && h('div', { className: 'btns' }, h('button', { className: 'main', onclick: go('mealUndo', { id: m.id }) }, 'Uncheck, I didn\'t have this')),
    m.macros && h('p', { className: 'quiet' }, 'These numbers are a rough guess.'),
    m.steps && h('p', { className: 'steps' }, m.steps.replace(/, roughly \d+ g protein each/, '')),
    (m.nights || m.of) && h('button', { className: 'wide', onclick: () => { shut(); life.guide(true); } }, 'Show me how to store it'),
    m.ingredients.length > 0 && [h('h3', { className: 'gap' }, m.nights ? `What goes in, for all ${m.nights} meals` : 'What goes in'), h('ul', {}, m.ingredients.map(i => h('li', { className: 'row pan' }, h('span', {}, i.name), h('span', { className: 'qty' }, qty(i)))))],
    cost != null && h('p', { className: 'quiet' }, `About $${cost.toFixed(2)} a plate, at average Canadian prices.`),
    done ? h('div', { className: 'btns' }, h('button', { onclick: shut }, 'Close')) : form('mealMove', { id: m.id }, h('div', { className: 'two' }, field('Day', { type: 'date', name: 'date', value: m.date, required: true }), field('Time', { type: 'time', name: 'time', value: X.eatTime(state, m), required: true })), h('label', {}, 'Use this time', h('select', { name: 'every' }, h('option', { value: 'once' }, 'Only this once'), h('option', { value: 'week' }, `Every ${day(m.date)}`))), buttons('Save day and time')));
}
const editPantry = p => sheet(h('h2', {}, 'Edit'), form('editPantry', { id: p.id },
  field('Name', { name: 'name', value: p.name, required: true }), h('div', { className: 'two' }, field('Amount', { name: 'qty', value: p.qty ?? '', inputMode: 'decimal' }), h('label', {}, 'Unit', h('select', { name: 'unit' }, [...new Set(['', 'g', 'kg', 'can', 'pack', 'ml', 'l', 'clove', 'slice', 'bottle', p.unit])].map(u => h('option', { value: u, selected: u === p.unit }, u || 'pieces'))))),
  field('Use by', { type: 'date', name: 'expires', value: p.expires || '' }), h('label', { className: 'check' }, h('input', { type: 'checkbox', name: 'staple', checked: p.staple }), 'Always keep some at home'),
  buttons('Save', !p.frozen && h('button', { type: 'button', onclick: go('freeze', { id: p.id }) }, 'I froze it'), h('button', { type: 'button', onclick: go('deletePantry', { id: p.id }) }, 'Remove'))));
const goneSheet = p => sheet(h('h2', {}, `${p.name}: all gone?`), h('div', { className: 'btns' }, h('button', { className: 'main', onclick: go('deletePantry', { id: p.id }) }, 'Yes, remove it'), h('button', { onclick: go('usedUp', { id: p.id }) }, 'Remove and buy more'), h('button', { onclick: shut }, 'Cancel')));
const editProfile = () => { const p = S.profile; sheet(h('h2', {}, 'About you'), form('profile', {},
  h('label', {}, 'Diet', h('select', { name: 'plan' }, Object.entries(PLANS).map(([k, x]) => h('option', { value: k, selected: k === L.planOf(p) }, x.name)))), field('More about it (only the chat uses this)', { name: 'diet', value: p.diet }), field('Never eat, or allergic to (commas between)', { name: 'avoid', value: p.avoid.join(', ') }), field('Cooking for how many', { name: 'people', type: 'number', min: 1, max: 20, value: p.people }),
  field('Food budget', { name: 'budget', value: p.budget, placeholder: '$90 a week' }), field('Stores (commas between)', { name: 'stores', value: p.stores.join(', ') }), field('Days too busy to cook (commas between)', { name: 'busyDays', value: p.busyDays.join(', '), placeholder: 'Tuesday, Friday' }), field('Anything else', { name: 'notes', rows: 2, value: p.notes }), buttons('Save'))); };

function costCard(items) {
  const { total, unknown } = L.shopCost(items), budget = L.weeklyBudget(S.profile), left = budget - total;
  return h('div', { className: 'cost' }, h('div', {}, h('small', {}, 'This list, roughly'), h('b', {}, `$${total}`),
    h('small', { className: budget && left < 0 ? 'warn' : '' }, !budget ? 'No budget set yet' : left < 0 ? `$${-left} over your $${budget} a week` : `Leaves $${left} of your $${budget} a week`)),
    h('button', { onclick: () => budgetSheet(total, unknown) }, budget ? 'Budget' : 'Set a budget'));
}
function budgetSheet(total, unknown) {
  const typical = Math.round(TYPICAL_WEEK * S.profile.people / 5) * 5, now = L.weeklyBudget(S.profile);
  const options = [...new Set([Math.round(typical * 0.7 / 5) * 5, typical, Math.round(typical * 1.25 / 5) * 5])];
  sheet(h('h2', {}, 'Your weekly food budget'), h('p', {}, `One adult in Canada spends about $${TYPICAL_WEEK} a week on all groceries.${S.profile.people > 1 ? ` For ${S.profile.people} people that is about $${typical}.` : ''}`),
    h('div', { className: 'pick' }, options.map((n, i) => pick(`$${n}, ${['tight', 'typical', 'comfortable'][i]}`, n === now, go('profile', { budget: `$${n} a week` })))),
    form('profile', {}, field('Or your own amount', { name: 'budget', value: S.profile.budget, placeholder: '$75 a week' }), buttons('Save')),
    h('p', { className: 'quiet' }, `The list comes to about $${total}. That's a guess from average Canadian prices with whole packs, before sales. Things like rice and oil last longer than a week. It covers every meal planned for the next week, plus what you add.${unknown.length ? ` No price for: ${unknown.join(', ')}.` : ''}`));
}
/** A button that brings a backup back from a file, then does after(). */
function fileButton(label, after) {
  const input = h('input', { type: 'file', accept: '.txt,text/plain', hidden: true, onchange: async () => { const f = input.files[0]; input.value = ''; if (f && act('restore', { text: await f.text() })) after(); } });
  return [input, h('button', { type: 'button', className: 'wide', onclick: () => input.click() }, label)];
}
function backupSheet() {
  const t = h('textarea', { value: X.makeBackup(state), readOnly: true, rows: 4, ariaLabel: 'Your backup' }), said = h('p', { className: 'quiet', role: 'status' }, '');
  sheet(h('h2', {}, 'Backup'), h('p', {}, 'Copy this text and keep it somewhere safe, like your notes. Paste it here on another phone to bring everything over. It holds your times, sleep, meals and weight, so don\'t share it.'), t,
    h('button', { className: 'wide main', onclick: async () => { try { await navigator.clipboard.writeText(t.value); said.textContent = 'Copied.'; } catch { t.select(); said.textContent = 'Press and hold the text to copy it.'; } } }, 'Copy my backup'), said,
    h('h3', {}, 'Bring a backup back'), h('p', { className: 'quiet' }, 'This replaces what\'s in the app now.'), fileButton('Choose my backup file', shut), form('restore', {}, field('Or paste it here', { name: 'text', rows: 3, required: true }), buttons('Replace with this')));
}
function keySheet() {
  const input = h('input', { type: 'password', autocomplete: 'off', placeholder: 'sk-ant-…', ariaLabel: 'AI key' });
  const use = async k => { local.setKey(k); sample = await window.claude.use('sample'); shut(); draw(); toast(k ? 'The AI is on. Say hi in the chat.' : 'Key removed.'); };
  sheet(h('h2', {}, 'Your AI key'), h('ol', { className: 'guide' }, ['Go to platform.claude.com and make an account. It\'s separate from your normal Claude plan.', 'Under Billing, add $5 of credit and leave auto-reload off, so it stops when the $5 runs out.', 'Under API keys, make a key and copy it.', 'Paste it below.'].map(s => h('li', {}, s))),
    h('form', { onsubmit: e => { e.preventDefault(); const k = input.value.trim(); if (k) use(k); } }, h('label', {}, 'Key', input), h('div', { className: 'btns' }, h('button', { className: 'main' }, 'Turn on the AI'), local.hasKey() && h('button', { type: 'button', onclick: () => use('') }, 'Remove my key'), h('button', { type: 'button', onclick: shut }, 'Close'))),
    h('p', { className: 'quiet' }, `The key stays on this device and only goes to Anthropic. Don't paste it on a phone you share.${local.hasKey() ? ` Used this month: about $${local.spent().toFixed(2)}.` : ''}`));
}
function orderSheet() {
  const left = S.list.items.filter(i => !i.ticked), t = h('textarea', { value: left.map(i => `${i.name}${i.qty == null ? '' : `, ${qty(i)}${i.unit === 'can' && i.qty > 1 ? 's' : ''}`}`).join('\n'), rows: 6, readOnly: true, ariaLabel: 'What to order' }), said = h('p', { className: 'quiet', role: 'status' }, '');
  const copy = async () => { try { await navigator.clipboard.writeText(t.value); said.textContent = 'Copied.'; } catch { t.select(); said.textContent = 'Press and hold the text to copy it.'; } };
  sheet(h('h2', {}, 'Order on DoorDash'), h('ol', { className: 'guide' }, ['Copy the list. Already have something on it? Close this and tap Have it first.', 'Open DoorDash, pick a grocery store, and look for the option to paste a list. If you don\'t see it, search the items one by one.', 'Check the cart and pay there. This app never sees your card or places the order.'].map(s => h('li', {}, s))), t,
    h('button', { className: 'wide main', onclick: copy }, 'Copy the list'), said, h('a', { className: 'wide link', href: 'https://www.doordash.com/', target: '_blank', rel: 'noopener noreferrer' }, 'Open DoorDash'),
    h('p', { className: 'quiet' }, 'When the order is here:'), h('div', { className: 'btns' }, h('button', { onclick: go('allArrived') }, 'Everything arrived'), h('button', { onclick: shut }, 'Close')));
}
function copyList() {
  const text = S.list.items.filter(i => !i.ticked).map(i => `- ${i.name}${i.qty == null ? '' : `, ${qty(i)}`}`).join('\n');
  const t = h('textarea', { value: text, readOnly: true, rows: 10, ariaLabel: 'Your list' });
  sheet(h('h2', {}, 'Your list'), t, h('p', { className: 'quiet', id: 'copied' }, ''), h('div', { className: 'btns' }, h('button', { onclick: shut }, 'Close')));
  const tell = ok => { $('copied').textContent = ok ? 'Copied. Paste it anywhere.' : 'Press and hold the text to copy it.'; };
  navigator.clipboard ? navigator.clipboard.writeText(text).then(() => tell(true), () => { t.select(); tell(false); }) : tell(false);
}

// ---------- forms ----------
const quick = (f, input, op) => { $(f).onsubmit = e => { e.preventDefault(); const text = $(input).value.trim(); if (text && act(op, { text }, true)) { $(input).value = ''; $(input).focus(); } }; };
quick('listform', 'listtext', 'addList');
quick('pantryform', 'pantrytext', 'addPantry');
const clockText = n => new Date(2026, 0, 5, 0, n % 1440).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
/** Put the meal prep steps in the chat. Works without the AI. */
function prepGuide(date) {
  const now = new Date(), n = Math.ceil((now.getHours() * 60 + now.getMinutes()) / 5) * 5, p = X.prepOf(state, date), today = date === X.dayNow(state);
  const again = state.chat.slice(-6).some(m => m.text?.startsWith('Here\'s your meal prep')), text = X.prepText(state, date, today && (again || (p && n > p.at - 60)) ? n + (date < L.todayStr() ? 1440 : 0) : undefined);
  if (!text) return toast('Everything for that day is already cooked.');
  state.chat.push({ role: 'user', text: 'Walk me through my meal prep' }, { role: 'assistant', text }); state.chat = state.chat.slice(-60); save(); show('chat');
}
async function send(text) {
  if (!text || sending || !sample || !ready) return;
  sending = text; chatError = doing = writing = ''; ctl = new AbortController();
  const before = copyOf();
  let changed = false;
  draw();
  try {
    const reply = await ask({ sample, text, today: L.todayStr(), signal: ctl.signal, getState: () => state,
      changed: () => { changed = true; save(); if (tab !== 'chat') draw(); }, doing: d => { doing = d; if (tab === 'chat') draw(); }, writing: t => { writing = t; if (tab === 'chat') draw(); } });
    state.chat.push({ role: 'user', text, at: Date.now() }, { role: 'assistant', text: reply || 'Done.', at: Date.now() });
    state.chat = state.chat.slice(-60);
    save();
  } catch (e) {
    chatError = explain(e) + (changed ? ' What was already changed is saved.' : '');
    if (!$('chattext').value) $('chattext').value = text;
  }
  sending = '';
  draw();
  if (changed) { undo = before; toast('Your groceries were updated.', true); }
}
$('chatform').onsubmit = e => { e.preventDefault(); const t = $('chattext').value.trim(); if (!t || sending) return; $('chattext').value = ''; $('chattext').style.height = ''; send(t); };
$('chattext').onkeydown = e => { if (e.key === 'Enter' && !e.shiftKey && matchMedia('(pointer:fine)').matches) { e.preventDefault(); $('chatform').requestSubmit(); } };
$('chattext').oninput = e => { e.target.style.height = 'auto'; e.target.style.height = `${e.target.scrollHeight + 3}px`; };
for (const b of document.querySelectorAll('nav button')) b.onclick = () => show(b.dataset.tab);
for (const b of document.querySelectorAll('[data-go]')) b.onclick = () => show(b.dataset.go);
$('howto').onclick = () => life.guide();
$('gear').onclick = () => show('settings');
document.addEventListener('visibilitychange', () => { if (!document.hidden && ready) { S = view(); if (!$('sheet').open) draw(); } });

// ---------- start ----------
function banner(text) { $('banner').textContent = text; $('banner').hidden = !text; }
const fail = text => { $('loading').firstElementChild.textContent = text; };
async function start(kept = {}) {
  if (TITLES[kept.tab]) tab = kept.tab;
  if (kept.draft) $('chattext').value = kept.draft;
  window.claude?.hot?.snapshot?.(() => ({ tab, draft: $('chattext').value }));
  const db = await window.claude?.use?.('db');
  if (!db) return fail('Your groceries can\'t be opened here. Open this page at claude.ai or in the Claude app while signed in.');
  const slow = setTimeout(() => ready ? banner('Can\'t reach your saved groceries right now, so this may be out of date.') : fail('This is taking a while. Check your internet; it will open by itself once it connects.'), 10000);
  let decided = false, firstTime = false, late = 0;
  store = openStore(db, (s, fresh) => {
    state = s; S = view();
    if (fresh) clearTimeout(slow);
    // Only a confirmed answer can tell a new person from data that hasn't loaded.
    if (!decided && (fresh || s.welcomed)) { decided = true; firstTime = inWelcome = !s.welcomed; ready = true; show(tab); if (fresh && L.tidy(state)) save(); }
    else if (firstTime && s.welcomed) { firstTime = inWelcome = false; show(tab); } // finished on another device
    else if (ready && !$('sheet').open && document.activeElement?.id !== 'adder') draw();
  }, ({ waiting, problem, fresh }) => {
    clearTimeout(late);
    if (problem === 'closed' || problem === 'read') banner('Lost the connection to your saved data. Reload the page.');
    else if (problem === 'full') banner('Your storage is full, so new things aren\'t being saved.');
    else if (problem === 'write' && waiting) banner('Not saved yet. Trying again; keep this page open.');
    else if (waiting) late = setTimeout(() => banner('Not saved yet. Waiting for a connection; keep this page open.'), 6000);
    else if (fresh) banner('');
  });
  sample = await window.claude.use('sample');
  if (sample) { const can = await sample.limits().catch(() => null); if (can && !can.tools) sample = null; }
  draw();
}
if (window.claude?.hot?.ready) window.claude.hot.ready(start); else start(window.claude?.hot?.data ?? {});
