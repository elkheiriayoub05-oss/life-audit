// The Calendar and Overview screens. c is what app.js shares: h, act, sheet, shut, state(), today().
import * as L from './logic.js';
import * as X from './life.js';
import { PLANS } from './recipes.js';
import { DAYS } from './foods.js';
import { GUIDES } from './storage.js';

const asDate = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d, 12); };
const say = (s, o) => asDate(s).toLocaleDateString('en-CA', o);
const time = n => { const d = new Date(2026, 0, 5, 0, ((Math.round(n) % 1440) + 1440) % 1440); return d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }); };
const hrs = n => `${Math.round(n * 10) / 10} h`;
const COLOR = { sleep: 'sleep', work: 'work', train: 'move', stretch: 'move', other: 'other' };
const num = n => n.toLocaleString('en-CA');
export const macroText = m => m ? `${num(m.kcal)} calories, ${m.protein} g protein, ${m.carbs} g carbs, ${m.fat} g fat` : 'No macros for this one';

/** The seven days, each with its own wake up, bed and work times. Changes `days` as they're set. */
export function dayEditor(h, days) {
  const box = h('div', { className: 'dayeditor' }), nice = t => t ? time(X.mins(t)).replace(':00', '') : 'not set'; let open = 'Monday', copied = '';
  const input = (label, value, set) => h('label', {}, label, h('input', { type: 'time', value, onchange: e => { set(e.target.value); copied = ''; draw(); } }));
  function draw() {
    box.replaceChildren(...DAYS.map(d => {
      const x = days[d], on = d === open, late = x.wake && x.bed && X.mins(x.bed) < X.mins(x.wake);
      const head = h('button', { type: 'button', className: 'dayrow', ariaExpanded: String(on), onclick: () => { open = on ? '' : d; copied = ''; draw(); } }, h('b', {}, d), h('span', {}, `Up ${nice(x.wake)}, bed ${nice(x.bed)}`), h('span', {}, x.work ? `Work ${nice(x.work.from)} to ${nice(x.work.to)}` : 'No work'));
      if (!on) return head;
      const work = (v, name) => h('button', { type: 'button', ariaPressed: String(!!x.work === v), onclick: () => { x.work = v ? x.work || { ...(Object.values(days).find(y => y.work)?.work || { from: '09:00', to: '17:00' }) } : null; copied = ''; draw(); } }, name);
      return h('div', { className: 'dayopen' }, head,
        h('div', { className: 'two' }, input('Wake up', x.wake, v => { x.wake = v; }), input('Go to bed', x.bed, v => { x.bed = v; })),
        late && h('p', { className: 'quiet' }, `Bed is after midnight, so that's ${nice(x.bed)} on ${DAYS[(DAYS.indexOf(d) + 1) % 7]}.`),
        h('h4', {}, 'Do you work?'), h('div', { className: 'pick' }, work(false, 'No'), work(true, 'Yes')),
        x.work && h('div', { className: 'two' }, input('Start', x.work.from, v => { x.work.from = v; }), input('End', x.work.to, v => { x.work.to = v; })),
        h('h4', {}, 'Tap the days that are the same'), h('div', { className: 'pick days' }, DAYS.filter(o => o !== d).map(o => h('button', { type: 'button', ariaLabel: `Make ${o} the same as ${d}`, ariaPressed: String(JSON.stringify(days[o]) === JSON.stringify(x)), onclick: () => { days[o] = structuredClone(x); copied = `${o} is now the same as ${d}.`; draw(); } }, o.slice(0, 3)))), h('p', { className: 'quiet', role: 'status' }, copied));
    }));
  }
  draw(); return box;
}
export function lifeScreens(c) {
  const { h, act, sheet, shut, wizard } = c;
  let sel = null, month = null, week = null, metric = 'protein', picked = {}, numbersOpen = false;
  const $ = id => document.getElementById(id);
  const chips = (on, name) => { const set = new Set(on); return [set, h('div', { className: 'pick days', role: 'group', ariaLabel: name }, DAYS.map(d => { const b = h('button', { type: 'button', ariaPressed: String(set.has(d)), ariaLabel: d, onclick: () => { set.has(d) ? set.delete(d) : set.add(d); b.ariaPressed = String(set.has(d)); } }, d.slice(0, 3)); return b; }))]; };
  const field = (label, props) => h('label', {}, label, h('input', props));
  const timeField = (label, name, value) => field(label, { type: 'time', name, value: value || '' });
  const foot = (main, ...more) => h('div', { className: 'btns' }, h('button', { className: 'main' }, main), ...more, h('button', { type: 'button', onclick: shut }, 'Close'));
  const read = f => Object.fromEntries([...f.elements].filter(e => e.name).map(e => [e.name, e.value]));

  // ---------- setting it up ----------
  function setup() {
    const s = c.state(), days = X.daysOf(s);
    sheet(h('h2', {}, 'Your days'), h('p', { className: 'quiet' }, 'Tap a day to change it. Training and meals move only on the days you change.'), dayEditor(h, days),
      h('div', { className: 'btns' }, h('button', { className: 'main', onclick: () => { if (act('setDays', { days })) shut(); } }, 'Save'), h('button', { onclick: eating }, 'Meal times and goals'), h('button', { onclick: shut }, 'Close')),
      h('p', { className: 'quiet' }, 'To change training, tap it in the calendar.'));
  }
  function eating() {
    const r = c.state().routine, own = Object.keys(r.eatDays || {});
    sheet(h('h2', {}, 'Meal times and goals'), h('form', { onsubmit: e => { e.preventDefault(); const v = read(e.target); if (act('setup', { eat: { breakfast: v.breakfast, lunch: v.lunch, snack: v.snack, dinner: v.dinner }, goals: { kcal: v.kcal, protein: v.protein } })) shut(); } },
      h('h3', {}, 'Usual meal times'), h('div', { className: 'two' }, Object.entries(X.EATS).map(([k, name]) => timeField(name, k, r.eat[k]))), own.length > 0 && h('p', { className: 'quiet' }, `${own.join(', ')} ${own.length === 1 ? 'has its' : 'have their'} own meal times. To change those, tap a meal on that day.`),
      h('h3', {}, 'Daily goals, if you want them'), h('div', { className: 'two' }, field('Protein (g)', { name: 'protein', inputMode: 'numeric', value: r.goals.protein ?? '' }), field('Calories', { name: 'kcal', inputMode: 'numeric', value: r.goals.kcal ?? '' })),
      h('p', { className: 'quiet' }, 'A common guide for people who train is about 1.6 g of protein per kg you weigh.'), foot('Save')));
  }
  function blockSheet(b, date) {
    const isNew = !b, [days, dayChips] = chips(b?.days?.length ? b.days : [L.weekday(date)], 'Days');
    const kind = h('select', { name: 'kind' }, Object.entries(X.KINDS).map(([k, n]) => h('option', { value: k, selected: k === (b?.kind || 'work') }, n)));
    const repeat = h('select', { name: 'repeat', onchange: () => { weekly.hidden = repeat.value !== 'week'; } }, h('option', { value: 'once', selected: isNew || !!b?.date }, `Only ${say(b?.date || date, { weekday: 'long', month: 'long', day: 'numeric' })}`), h('option', { value: 'week', selected: !!b && !b.date }, 'Every week'));
    const weekly = h('div', { className: 'gap', hidden: repeat.value !== 'week' }, dayChips);
    const f = h('form', { onsubmit: e => { e.preventDefault(); const v = read(f); if (act('saveBlock', { id: b?.id, kind: v.kind, title: v.title, from: v.from, to: v.to, date: v.repeat === 'once' ? b?.date || date : null, days: [...days] })) shut(); } },
      h('label', {}, 'What', kind), field('Name (optional)', { name: 'title', value: b?.title || '', placeholder: 'Leg day, evening shift' }),
      h('div', { className: 'two' }, timeField('Start', 'from', b?.from), timeField('End', 'to', b?.to)), h('label', {}, 'When', repeat), weekly,
      foot(isNew ? 'Add' : 'Save', !isNew && !b.date && h('button', { type: 'button', onclick: () => { shut(); act('skipBlock', { id: b.id, date }); } }, 'Skip this day only'), !isNew && h('button', { type: 'button', onclick: () => { shut(); act('removeBlock', { id: b.id }); } }, b.date ? 'Delete' : 'Delete every week')));
    sheet(h('h2', {}, isNew ? 'Add to your calendar' : b.title || X.KINDS[b.kind]), f);
  }
  const long = n => n < 60 ? `${n} min` : `${Math.floor(n / 60)} h${n % 60 ? ` ${n % 60} min` : ''}`;
  /** What gets cooked in one go, and when. */
  function prepSheet(it, date) {
    const day = L.weekday(date), input = h('input', { type: 'time', value: X.clock(it.at), required: true });
    sheet(h('h2', {}, `Meal prep on ${day}`), h('p', { className: 'quiet' }, `About ${long(it.mins)}, with things cooking side by side.`), it.cooks.some(m => !m.cooked && m.status !== 'done') && h('button', { className: 'wide main', onclick: () => { shut(); c.prepGuide(date); } }, 'Show me the steps'), h('ul', {}, [...new Map(it.cooks.map(m => [m.name, m])).values()].map(m => h('li', { className: 'row pan' }, h('span', {}, m.name)))),
      h('form', { onsubmit: e => { e.preventDefault(); if (act('prepTime', { day, time: input.value })) shut(); } }, h('label', {}, `Start at, every ${day}`, input), foot('Save', c.state().routine.prepAt?.[day] && h('button', { type: 'button', onclick: () => { shut(); act('prepTime', { day, time: null }); } }, 'Pick it for me'))));
  }
  function sleepSheet(date, now) {
    const input = h('input', { name: 'hours', type: 'number', min: 0, max: 24, step: 0.25, inputMode: 'decimal', value: now, required: true });
    sheet(h('h2', {}, 'How long did you sleep?'), h('form', { onsubmit: e => { e.preventDefault(); if (act('slept', { date, hours: input.value })) shut(); } }, h('label', {}, 'Hours, naps too', input),
      h('div', { className: 'pick gap' }, [5, 6, 7, 8, 9].map(n => h('button', { type: 'button', ariaPressed: 'false', onclick: () => { input.value = n; } }, `${n} h`))), foot('Save', c.state().logs.some(l => l.id === date && l.slept != null) && h('button', { type: 'button', onclick: () => { shut(); act('slept', { date, hours: null }); } }, 'Clear it'))));
  }
  const guide = (only) => sheet(h('h2', {}, 'How to store food'), GUIDES.filter(g => !only || g[0] !== GUIDES[0][0]).flatMap(([title, steps], i, all) => [h('h3', { className: 'gap' }, title), h(i === all.length - 1 ? 'ul' : 'ol', { className: 'guide' }, steps.map(s => h('li', {}, s)))]), h('div', { className: 'btns' }, h('button', { className: 'main', onclick: shut }, 'Got it')));

  // ---------- calendar ----------
  const go = d => { sel = d; month = d.slice(0, 7); c.draw(); };
  const step = n => { const d = asDate(`${month}-01`); d.setMonth(d.getMonth() + n); month = L.todayStr(d).slice(0, 7); c.draw(); };
  const arrow = (label, path, tap) => h('button', { className: 'icon', ariaLabel: label, onclick: tap }, svg(path));
  function svg(path) { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), p = document.createElementNS('http://www.w3.org/2000/svg', 'path'); s.setAttribute('viewBox', '0 0 24 24'); p.setAttribute('d', path); s.append(p); return s; }
  const LEFT = 'M15 5l-7 7 7 7', RIGHT = 'M9 5l7 7-7 7', CHECK = 'M5 12.5l4.5 4.5L19 7.5';

  function grid(s, today) {
    const from = X.weekStart(`${month}-01`), cells = [];
    for (let i = 0; i < 42; i++) {
      const d = L.addDays(from, i), out = d.slice(0, 7) !== month;
      if (i % 7 === 0 && i > 27 && out) break;
      const kinds = [...new Set(X.pieces(s, d).filter(p => p.kind !== 'sleep').map(p => COLOR[p.kind]))], food = s.meals.some(m => m.date === d && !m.fast);
      cells.push(h('button', { className: `cell${out ? ' out' : ''}${d === today ? ' now' : ''}`, ariaPressed: String(d === sel), ariaLabel: say(d, { weekday: 'long', month: 'long', day: 'numeric' }), onclick: () => go(d) }, h('b', {}, String(asDate(d).getDate())), h('span', {}, [food && 'food', ...kinds].filter(Boolean).map(k => h('i', { className: k })))));
    }
    return h('div', { className: 'month' }, h('div', { className: 'bar' }, h('h2', {}, say(`${month}-01`, { month: 'long', year: 'numeric' })), h('div', {}, (sel !== today || month !== today.slice(0, 7)) && h('button', { className: 'small', onclick: () => go(today) }, 'Today'), arrow('Month before', LEFT, () => step(-1)), arrow('Next month', RIGHT, () => step(1)))),
      h('div', { className: 'grid head', ariaHidden: 'true' }, DAYS.map(d => h('span', {}, d.slice(0, 1)))), h('div', { className: 'grid' }, cells),
      h('p', { className: 'key' }, [['food', 'Meals'], ['work', 'Work'], ['move', 'Training']].map(([k, n]) => h('span', {}, h('i', { className: k }), n))));
  }
  const tick = (on, label, tap) => h('button', { className: 'tick', ariaPressed: String(on), ariaLabel: label, onclick: tap }, svg(CHECK));
  function row(it, date, today) {
    const line = (kind, title, sub, open, mark, extra) => h('li', { className: `ev ${kind}` }, h('time', {}, time(it.at)), h('button', { className: 'what', onclick: open }, h('b', {}, title), [sub].flat().filter(Boolean).map(t => h('small', {}, t))), mark || h('span'), extra);
    if (it.type === 'wake') return line('sleep', 'Wake up', it.slept != null ? `You slept ${hrs(it.slept)}, planned ${hrs(it.hours + it.nap)}` : date <= today ? 'Tap to say how long you slept' : `After ${hrs(it.hours)} of sleep${it.nap ? `, plus ${hrs(it.nap)} at work` : ''}`, () => date <= today ? sleepSheet(date, it.slept ?? it.hours + it.nap) : setup());
    if (it.type === 'block') { const b = it.block; return line(COLOR[b.kind], b.title || (X.isNap(b) ? 'Nap' : b.kind === 'sleep' ? 'Go to bed' : X.KINDS[b.kind]), b.kind === 'sleep' ? `${hrs(X.lasts(b) / 60)}, until ${time(X.mins(b.to))}` : `Until ${time(X.mins(b.to))}`, () => blockSheet(b, date), date <= today && ['train', 'stretch', 'other'].includes(b.kind) && tick(it.done, `${b.title || X.KINDS[b.kind]} done`, () => act('blockDone', { date, id: b.id, on: !it.done }))); }
    const list = days => days.map(d => L.weekday(d)).join(' and ').replace(/ and (?=.* and )/g, ', ');
    if (it.type === 'session') return line('food', 'Meal prep', [`About ${long(it.mins)}, until ${time(it.at + it.mins)}`, [...new Set(it.cooks.map(m => m.name))].join(', ')], () => prepSheet(it, date));
    if (it.type === 'prep') return line(`food${it.done ? ' done' : ''}`, `Cook ${it.meal.name}`, `Meal prep: ${it.meal.slot} for ${list(it.days)}`, () => c.openMeal(it.meal, it), date <= today && it.meal.status !== 'done' && tick(it.done, `${it.meal.name} cooked`, () => act('cookAhead', { id: it.meal.id, on: !it.done })));
    if (it.meal.fast) return line('food', 'Nothing', `Skipping ${it.meal.slot}`, () => c.openMeal(it.meal, it));
    const m = it.meal, done = m.status === 'done', warn = L.mealWarnings(s0, m);
    return line(`food${done ? ' done' : ''}`, m.name, [it.macros ? `${num(it.macros.kcal)} calories, ${it.macros.protein} g protein` : 'No macros for this one', m.out ? 'Eating out, rough guess' : m.cookOn ? (m.cooked ? 'Already cooked' : `Cook it on ${L.weekday(m.cookOn)}`) : m.nights ? `Cook today. Makes ${m.nights} meals` : m.of ? (L.freezeIt(s0, m) ? 'Already cooked. Freeze it until then' : m.twist ? `Already cooked. ${m.twist}` : 'Already cooked, just heat it') : ''], () => c.openMeal(m, it), date <= today && (done ? tick(true, `${m.name} eaten`, () => act('mealUndo', { id: m.id })) : tick(false, `I ate ${m.name}`, () => act('mealDone', { id: m.id }))),
      warn.length > 0 && h('p', { className: 'warn' }, `May contain ${warn.join(', ')}, which you avoid`));
  }
  let s0;
  /** Today's things to tick off, big enough to hit half asleep. */
  function check(s, now, today) {
    const items = X.dayItems(s, now), at = [], session = items.find(i => i.type === 'session');
    for (const it of items) {
      if (it.type === 'wake') at.push([it.slept != null, it.slept != null ? `Slept ${hrs(it.slept)}` : 'Slept', '', () => sleepSheet(now, it.slept ?? it.hours + it.nap)]);
      else if (it.type === 'block' && ['train', 'stretch', 'other'].includes(it.block.kind)) at.push([it.done, it.block.title || X.KINDS[it.block.kind], time(it.at), () => act('blockDone', { date: now, id: it.block.id, on: !it.done }, true)]);
      else if (it.type === 'prep') { if (it.meal.status !== 'done') at.push([it.done, `Prep ${it.meal.slot}`, it.meal.name, () => act('cookAhead', { id: it.meal.id, on: !it.done })]); }
      else if (it.type === 'meal' && !it.meal.fast) at.push([it.meal.status === 'done', X.EATS[it.meal.slot], it.meal.name, () => act(it.meal.status === 'done' ? 'mealUndo' : 'mealDone', { id: it.meal.id })]);
    }
    if (!at.length) return null;
    const n = at.filter(x => x[0]).length;
    return h('section', { className: 'check' }, h('div', { className: 'bar' }, h('h2', {}, 'Did you do it?'), h('span', { className: 'quiet', role: 'status' }, n === at.length ? 'All done' : `${n} of ${at.length}`)), session && session.cooks.some(m => !m.cooked && m.status !== 'done') && h('p', { className: 'quiet' }, `Meal prep at ${time(session.at)}, about ${long(session.mins)}. `, h('button', { className: 'small', onclick: () => c.prepGuide(now) }, 'Steps')), now !== today && h('p', { className: 'quiet' }, `Still on ${say(now, { weekday: 'long' })}, since your day isn't over yet.`),
      h('div', { className: 'checks' }, at.map(([on, name, sub, tap]) => h('button', { ariaPressed: String(on), onclick: tap }, h('span', { className: 'dot' }, svg(CHECK)), h('span', {}, h('b', {}, name), sub && h('small', {}, sub))))));
  }
  function late(s, today) {
    const past = s.meals.filter(m => m.status === 'planned' && !m.fast && m.date < today), out = [];
    for (const m of past.filter(m => m.slot === 'dinner')) out.push(h('div', { className: 'ask' }, h('h3', {}, m.of ? `Did you eat the ${m.name.toLowerCase()}?` : `Did you make ${m.name}?`), h('p', { className: 'quiet' }, `It was planned for ${L.weekday(m.date)}.`),
      h('div', { className: 'btns' }, h('button', { className: 'main', onclick: () => act('mealDone', { id: m.id }) }, 'Yes'), h('button', { onclick: () => act('mealSkip', { id: m.id }) }, 'No, find a new day'), h('button', { onclick: () => act('mealDrop', { id: m.id }) }, 'Forget it'))));
    const small = past.filter(m => m.slot !== 'dinner').length;
    if (small) out.push(h('div', { className: 'ask' }, h('h3', {}, small === 1 ? 'Did you eat the other meal you planned?' : `Did you eat the other ${small} meals you planned?`), h('p', { className: 'quiet' }, 'Breakfasts, lunches and snacks from before today.'), h('div', { className: 'btns' }, h('button', { className: 'main', onclick: () => act('ateAll', { yes: true }) }, small === 1 ? 'Yes' : 'Yes, all of them'), h('button', { onclick: () => act('ateAll', { yes: false }) }, small === 1 ? 'No' : 'No, clear them'))));
    return out;
  }
  function cal() {
    const s = s0 = c.state(), today = c.today(), now = X.dayNow(s);
    sel ||= now; month ||= sel.slice(0, 7);
    const items = X.dayItems(s, sel), sum = X.dayMacros(s, sel), out = [];
    if (!s.routine.set) out.push(h('div', { className: 'ask' }, h('h3', {}, 'Set up your days'), h('p', {}, 'Answer a few quick questions and the app plans your sleep, work, training and meals. The eating times you see now are just examples.'), h('div', { className: 'btns' }, h('button', { className: 'main', onclick: wizard }, 'Plan it for me'), h('button', { onclick: setup }, 'I\'ll set my own times'))));
    if (sel === now) out.push(...late(s, now));
    const gaps = [0, 1, 2, 3, 4, 5, 6].map(n => L.addDays(today, n)).reduce((n, d) => n + Object.keys(X.EATS).filter(k => !s.meals.some(m => m.date === d && m.slot === k) && !(k === 'dinner' && s.profile.busyDays.includes(L.weekday(d)))).length, 0);
    out.push(h('div', { className: 'dayhead' }, h('h2', {}, say(sel, { weekday: 'long', month: 'long', day: 'numeric' }))));
    if (sum.meals) out.push(h('dl', { className: 'macros' }, [['Calories', num(sum.all.kcal)], ['Protein', `${sum.all.protein} g`], ['Carbs', `${sum.all.carbs} g`], ['Fat', `${sum.all.fat} g`]].map(([k, v]) => h('div', {}, h('dd', {}, v), h('dt', {}, k)))));
    if (sum.unknown) out.push(h('p', { className: 'quiet' }, `${sum.unknown} ${sum.unknown === 1 ? 'meal isn\'t' : 'meals aren\'t'} counted, because the macros aren't known.`));
    out.push(items.length ? h('ul', { className: 'agenda' }, items.map(it => row(it, sel, today))) : h('p', { className: 'quiet' }, 'Nothing on this day yet.'));
    if (gaps && sel >= today) out.push(h('button', { className: 'wide main', onclick: () => act('planWeek') }, s.meals.some(m => m.date >= today) ? `Fill the ${gaps} empty ${gaps === 1 ? 'meal' : 'meals'} this week` : 'Fill my week with meals'));
    out.push(h('div', { className: 'btns' }, h('button', { onclick: () => blockSheet(null, sel) }, 'Add to this day'), sel >= today && h('button', { onclick: () => c.pickMeal(sel) }, 'Pick meals'), h('button', { onclick: setup }, 'Edit my times')));
    $('calbody').replaceChildren(...[s.routine.set && check(s, now, today)].filter(Boolean), h('div', { className: 'calwrap' }, grid(s, today), h('div', { className: 'dayview' }, ...out.filter(Boolean))));
  }

  // ---------- overview ----------
  /** Seven upright bars. rows: { date, solid, rest } ; the picked day's number is written above. */
  function bars(id, rows, { unit, goal, color, words, today }) {
    const top = Math.max(1, goal || 0, ...rows.map(r => r.solid + r.rest)) * 1.08;
    const now = rows.find(r => r.date === picked[id]) || rows.find(r => r.date === today) || rows[0];
    const readout = h('p', { className: 'readout', role: 'status' }), cols = rows.map(r => {
      const b = h('button', { className: `col ${color}`, ariaPressed: 'false', ariaLabel: `${say(r.date, { weekday: 'long' })}: ${words(r)}`, onclick: () => pick(r) }, h('span', { className: 'plot' }, r.rest > 0 && h('i', { className: 'rest', style: `height:${r.rest / top * 100}%` }), r.solid > 0 && h('i', { style: `height:${r.solid / top * 100}%` })), h('small', {}, say(r.date, { weekday: 'short' })));
      b.addEventListener('pointerenter', e => { if (e.pointerType === 'mouse') pick(r); });
      return b;
    });
    function pick(r) { picked[id] = r.date; readout.replaceChildren(h('b', {}, `${num(Math.round((r.solid + r.rest) * 10) / 10)} ${unit}`), ` ${say(r.date, { weekday: 'long' })}. ${words(r)}`); cols.forEach((b, i) => { b.ariaPressed = String(rows[i] === r); }); }
    pick(now);
    return h('div', { className: 'chart' }, readout, h('div', { className: 'cols' }, goal && h('div', { className: 'goalbox', ariaHidden: 'true' }, h('div', { className: 'goal', style: `bottom:${goal / top * 100}%` }, h('span', {}, `Goal ${num(goal)}`))), cols));
  }
  const METRICS = { protein: ['Protein', 'g'], kcal: ['Calories', 'calories'], carbs: ['Carbs', 'g'], fat: ['Fat', 'g'] };
  function overview() {
    const s = c.state(), today = c.today();
    week ||= X.weekStart(today);
    const { days, hours } = X.weekStats(s, week, today), end = L.addDays(week, 6), fed = days.filter(d => d.meals > d.unknown), avg = k => fed.length ? Math.round(fed.reduce((n, d) => n + d.all[k], 0) / fed.length) : null;
    const slept = days.filter(d => d.slept != null), planned = days.filter(d => d.sleepPlan), trains = days.filter(d => d.train), has = s.blocks.length > 0;
    const mean = (list, k) => list.reduce((n, d) => n + d[k], 0) / list.length;
    const tile = (label, value, note) => h('div', { className: 'tile' }, h('dt', {}, label), h('dd', {}, value), h('small', {}, note));
    const out = [h('div', { className: 'bar' }, h('h2', {}, `${say(week, { month: 'short', day: 'numeric' })} to ${say(end, { month: 'short', day: 'numeric' })}`), h('div', {}, week !== X.weekStart(today) && h('button', { className: 'small', onclick: () => { week = null; picked = {}; c.draw(); } }, 'This week'), arrow('Week before', LEFT, () => { week = L.addDays(week, -7); picked = {}; c.draw(); }), arrow('Next week', RIGHT, () => { week = L.addDays(week, 7); picked = {}; c.draw(); })))];
    out.push(h('dl', { className: 'tiles' },
      tile('Protein a day', avg('protein') == null ? 'None yet' : `${avg('protein')} g`, s.routine.goals.protein ? `Goal ${s.routine.goals.protein} g` : 'Average of planned meals'),
      tile('Calories a day', avg('kcal') == null ? 'None yet' : num(avg('kcal')), s.routine.goals.kcal ? `Goal ${num(s.routine.goals.kcal)}` : 'Average of planned meals'),
      tile('Sleep a night', slept.length ? hrs(mean(slept, 'slept')) : planned.length ? hrs(mean(planned, 'sleepPlan')) : 'Not set', slept.length ? `Logged ${slept.length} of 7 nights` : planned.length ? 'Planned, none logged yet' : 'Set your times first'),
      tile('Training', trains.length ? `${trains.filter(d => d.train === 'done').length} of ${trains.length}` : 'Not set', trains.length ? 'Days done' : 'Set your times first')));
    if (!has) out.push(h('div', { className: 'ask' }, h('h3', {}, 'See where your time goes'), h('p', {}, 'Add your sleep, work and training times, and this page shows how your week adds up.'), h('button', { className: 'main', onclick: wizard }, 'Plan it for me')));

    const [name, unit] = METRICS[metric], goal = s.routine.goals[metric];
    out.push(h('section', { className: 'panel' }, h('h2', {}, 'What you eat'), h('div', { className: 'seg', role: 'group', ariaLabel: 'Show' }, Object.entries(METRICS).map(([k, [n]]) => h('button', { ariaPressed: String(k === metric), onclick: () => { metric = k; c.draw(); } }, n))),
      fed.length ? [bars('food', days.map(d => ({ date: d.date, solid: d.eaten[metric], rest: d.all[metric] - d.eaten[metric], d })), { unit, goal, color: 'food', today, words: r => r.d.meals ? `${name}: ${num(r.solid)} eaten, ${num(r.rest)} still planned${r.d.unknown ? `, ${r.d.unknown} not counted` : ''}` : 'No meals' }), h('p', { className: 'key' }, h('span', {}, h('i', { className: 'food' }), 'Eaten'), h('span', {}, h('i', { className: 'food faint' }), 'Planned'))] : h('p', { className: 'quiet' }, 'No meals this week.')));

    if (has) out.push(h('section', { className: 'panel' }, h('h2', {}, 'Where your hours go'), h('p', { className: 'lead' }, `${Math.round(hours.free)} of 168 hours are free this week.`),
      h('div', { className: 'mapaxis', ariaHidden: 'true' }, ['12 AM', '6 AM', 'Noon', '6 PM', ''].map(t => h('span', {}, t))),
      h('div', { className: 'map' }, days.map(d => h('button', { className: 'maprow', ariaLabel: `${say(d.date, { weekday: 'long' })}: ${d.parts.map(p => `${p.title} ${time(p.from)} to ${time(p.to)}`).join(', ') || 'nothing set'}`, onclick: () => { go(d.date); c.show('cal'); } }, h('small', {}, say(d.date, { weekday: 'short' })),
        h('span', { className: 'track' }, d.parts.map(p => h('i', { className: COLOR[p.kind], title: `${p.title}, ${time(p.from)} to ${time(p.to)}`, style: `left:${p.from / 14.4}%;width:${(p.to - p.from) / 14.4}%` })), s.meals.map(m => [m, X.mins(X.eatTime(s, m))]).filter(([m, t]) => (t < 240 ? L.addDays(m.date, 1) : m.date) === d.date).map(([m, t]) => h('i', { className: 'bite', title: m.name, style: `left:${t / 14.4}%` })))))),
      h('p', { className: 'key' }, [['sleep', `Sleep ${hrs(hours.sleep)}`], ['work', `Work ${hrs(hours.work)}`], ['move', `Training and stretching ${hrs(hours.move)}`], hours.other && ['other', `Other ${hrs(hours.other)}`], ['food', 'Meals']].filter(Boolean).map(([k, n]) => h('span', {}, h('i', { className: k }), n)))));

    if (planned.length || slept.length) out.push(h('section', { className: 'panel' }, h('h2', {}, 'Sleep you got'), slept.length ? bars('sleep', days.map(d => ({ date: d.date, solid: d.slept || 0, rest: 0, d })), { unit: 'hours', color: 'sleep', today, goal: planned.length ? Math.round(mean(planned, 'sleepPlan') * 10) / 10 : null, words: r => r.d.slept == null ? 'Not logged' : r.d.sleepPlan ? `Planned ${hrs(r.d.sleepPlan)}` : 'Logged' }) : h('p', { className: 'quiet' }, 'Nothing logged this week. In the calendar, tap Wake up and say how long you slept.')));

    const cell = (st, label) => h('span', { className: `mark ${st || 'none'}`, role: 'img', ariaLabel: `${label}: ${st || 'nothing planned'}` }, st === 'done' ? svg(CHECK) : st === 'missed' ? svg('M7 7l10 10M17 7L7 17') : '');
    out.push(h('section', { className: 'panel' }, h('h2', {}, 'Did you do it?'), h('div', { className: 'habits' }, h('span'), days.map(d => h('small', {}, say(d.date, { weekday: 'narrow' }))),
      [['Training', d => d.train], ['Stretching', d => d.stretch], ['Meals eaten', d => !d.meals ? null : d.ate === d.meals ? 'done' : d.date < today ? 'missed' : 'planned']].flatMap(([n, get]) => [h('b', {}, n), days.map(d => cell(get(d), `${n}, ${say(d.date, { weekday: 'long' })}`))])),
      h('p', { className: 'quiet' }, 'Tick is done, cross is missed, circle is still planned.')));

    const costs = s.meals.filter(m => !m.fast && m.date >= week && m.date <= end).map(m => L.servingCost(s, m.of && s.meals.find(x => x.id === m.of) || m)), known = costs.filter(x => x != null), budget = L.weeklyBudget(s.profile), spent = Math.round(known.reduce((a, b) => a + b, 0) * s.profile.people);
    if (known.length) out.push(h('section', { className: 'panel' }, h('h2', {}, 'What it costs'), h('p', { className: 'lead' }, `About $${spent} of food in this week's meals${budget ? `, with $${budget} to spend` : ''}.`), budget && h('div', { className: 'meter', role: 'img', ariaLabel: `$${spent} of $${budget}` }, h('i', { style: `width:${Math.min(100, spent / budget * 100)}%` })), h('p', { className: 'quiet' }, `A guess from average Canadian prices, counting only what you use.${known.length < costs.length ? ` ${costs.length - known.length} meals have no price.` : ''}`)));
    const table = h('details', { className: 'panel', open: numbersOpen, ontoggle: e => { numbersOpen = e.target.open; } }, h('summary', {}, 'See all the numbers'), h('div', { className: 'scroll' }, h('table', {}, h('thead', {}, h('tr', {}, ['Day', 'Calories', 'Protein', 'Carbs', 'Fat', 'Slept'].map(t => h('th', {}, t)))), h('tbody', {}, days.map(d => h('tr', {}, [say(d.date, { weekday: 'short' }), num(d.all.kcal), `${d.all.protein} g`, `${d.all.carbs} g`, `${d.all.fat} g`, d.slept == null ? 'Not logged' : hrs(d.slept)].map(t => h('td', {}, t))))))));
    out.push(table, h('p', { className: 'quiet' }, 'Macros are estimates from everyday food tables, not from the labels on what you buy.'));
    $('overbody').replaceChildren(...out.filter(Boolean));
  }
  return { cal, overview, setup, guide, plans: PLANS };
}
