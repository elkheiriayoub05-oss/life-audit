// The Meals screen: a week on top, and meals below to drag onto it. Works with a finger, a mouse, or by tapping.
import * as L from './logic.js';
import * as X from './life.js';
import { DAYS, USUAL } from './foods.js';

const SLOTS = Object.keys(X.EATS);
const say = (s, o) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d, 12).toLocaleDateString('en-CA', o); };
const HOLD = 220; // ms a finger rests on a card before it lifts, so a swipe still scrolls

export function mealScreen(c) {
  const { h, act, sheet, shut } = c, $ = id => document.getElementById(id);
  let date = null, page = 0, filter = 'all', shopping = false, drag = null, ended = 0, stale = false;
  const days = {}, boxes = {};
  let strip, title;

  // ---------- the week on top ----------
  function build() {
    strip = h('div', { className: 'strip' }); title = h('h2', {});
    const slots = h('div', { className: 'slots' }, SLOTS.map(slot => {
      const b = boxes[slot] = h('button', { className: 'slot', onclick: () => { const m = mealAt(date, slot); if (m) c.openMeal(m); else { filter = slot; tray(); } } });
      b.dataset.slot = slot; grab(b, () => { const m = mealAt(date, slot); return m?.status === 'planned' && { id: m.id, name: m.name }; });
      return b;
    }));
    const arrow = (label, n, path) => { const b = h('button', { className: 'icon', ariaLabel: label, onclick: () => { page = Math.max(0, page + n); date = L.addDays(c.today(), page * 7); board(); } }); b.innerHTML = `<svg viewBox="0 0 24 24"><path d="${path}"/></svg>`; return b; };
    $('mealsbody').replaceChildren(h('div', { className: 'board' }, h('div', { className: 'bar' }, title, h('div', {}, arrow('Week before', -1, 'M15 5l-7 7 7 7'), arrow('Next week', 1, 'M9 5l7 7-7 7'))), strip, slots), h('div', { id: 'tray' }));
  }
  const mealAt = (d, slot) => { const all = c.state().meals.filter(m => m.date === d && m.slot === slot); return all.find(m => m.status === 'planned') || all[0]; };
  function board() {
    const today = c.today(), week = [0, 1, 2, 3, 4, 5, 6].map(n => L.addDays(today, page * 7 + n));
    if (!week.includes(date)) date = week[0];
    title.textContent = say(date, { weekday: 'long', month: 'short', day: 'numeric' });
    if (strip.dataset.from !== week[0]) {
      strip.dataset.from = week[0];
      strip.replaceChildren(...week.map(d => { const b = days[d] = h('button', { className: 'dayb', ariaLabel: say(d, { weekday: 'long', month: 'long', day: 'numeric' }), onclick: () => { date = d; board(); } }, h('small', {}, say(d, { weekday: 'short' })), h('b', {}, String(Number(d.slice(8)))), h('span', {})); b.dataset.day = d; return b; }));
    }
    for (const d of week) { days[d].ariaPressed = String(d === date); days[d].lastChild.replaceChildren(...SLOTS.map(s => h('i', { className: mealAt(d, s) ? 'on' : '' }))); }
    for (const s of SLOTS) {
      const m = mealAt(date, s), b = boxes[s];
      b.className = `slot${m ? '' : ' empty'}${m?.status === 'done' ? ' done' : ''}`; b.ariaLabel = `${X.EATS[s]}: ${m ? m.name : 'empty'}`;
      b.replaceChildren(h('small', {}, X.EATS[s]), h('b', {}, m ? m.name : 'Drop here'));
    }
  }

  // ---------- the meals below ----------
  const facts = r => [r.mins && `${r.mins} min`, r.macros && `${r.macros.protein} g protein`].filter(Boolean).join(', ');
  function card(r) {
    const b = h('button', { className: 'card', onclick: () => open(r) }, h('span', { className: 'grip', ariaHidden: 'true' }), h('b', {}, r.name), h('small', {}, facts(r)), r.nights > 1 && h('small', { className: 'tag' }, `Makes ${r.nights} meals`), c.state().profile.dry && r.nights > 1 && L.runny(r) && h('small', { className: 'need' }, 'Runny, needs a tight lid'), r.missing.length > 0 && h('small', { className: 'need' }, `Buy ${r.missing.join(', ')}`));
    grab(b, () => ({ key: r.key, name: r.name, slot: r.slot }));
    return b;
  }
  function tray() {
    const all = L.mealBook(c.state(), c.today()), can = all.filter(r => !r.missing.length), pool = shopping ? all : can;
    const groups = [['mine', 'My meals', r => r.mine], ['prep', 'Meal prep', r => !r.mine && r.nights > 1], ...[['breakfast', 'Breakfast'], ['lunch', 'Lunch'], ['snack', 'Snacks'], ['dinner', 'Dinner']].map(([k, n]) => [k, n, r => !r.mine && r.nights === 1 && r.slot === k])];
    const out = [h('div', { className: 'bar' }, h('h2', {}, shopping ? 'All meals' : 'You can make now'), h('div', {}, h('button', { className: 'small main', onclick: () => edit() }, 'Make my own')))], fastBtn = h('button', { onclick: () => fasting() }, 'Nothing, I\'m fasting'), outBtn = h('div', { className: 'btns' }, h('button', { onclick: eatOut }, 'I\'m eating out'), fastBtn, h('button', { onclick: prepSheet }, 'My meal prep days'));
    grab(fastBtn, () => ({ fast: true, name: 'Nothing' }));
    out.push(h('p', { className: 'quiet' }, 'Hold a meal and drag it to a day, or tap it.'), outBtn);
    out.push(h('div', { className: 'filters', role: 'group', ariaLabel: 'Show' }, [['all', 'All'], ...groups].map(([k, n]) => h('button', { ariaPressed: String(k === filter), onclick: () => { filter = k; tray(); } }, n))));
    let shown = 0;
    for (const [k, n, test] of groups) {
      if (filter !== 'all' && filter !== k) continue;
      const list = pool.filter(test).sort((a, b) => a.missing.length - b.missing.length); shown += list.length;
      if (k === 'mine' && !all.some(r => r.mine)) { if (filter === k) out.push(h('p', { className: 'quiet' }, 'Nothing here yet. Tap Make my own to add a meal you like.')); continue; }
      const hidden = k === 'mine' ? all.filter(test).length - list.length : 0;
      if (list.length || hidden) out.push(h('h3', {}, n), h('div', { className: 'cards' }, list.map(card)));
      if (hidden) out.push(h('p', { className: 'quiet' }, `${hidden} of your own ${hidden === 1 ? 'needs' : 'need'} something you don't have.`));
    }
    if (!shown && filter !== 'mine') out.push(h('p', { className: 'quiet' }, c.state().pantry.length ? 'Nothing here fits what you have at home right now.' : 'Your pantry is empty. Add what you have, and the meals you can make show up here.'));
    const more = all.length - can.length;
    out.push(h('div', { className: 'btns' }, (more > 0 || shopping) && h('button', { onclick: () => { shopping = !shopping; tray(); } }, shopping ? 'Only what I can make' : `Show ${more} more I'd need to shop for`), h('button', { onclick: () => c.show('pantry') }, 'Update my pantry')));
    $('tray').replaceChildren(...out.filter(Boolean));
  }
  function open(r) {
    if (Date.now() - ended < 400) return;
    const put = slot => { shut(); act('placeRecipe', { key: r.key, date, slot }); };
    sheet(h('h2', {}, r.name), h('p', { className: 'quiet' }, [facts(r), r.nights > 1 && `Makes ${r.nights} meals`].filter(Boolean).join('. ')),
      h('h3', {}, `Put it on ${say(date, { weekday: 'long' })}`), h('div', { className: 'pick' }, SLOTS.map(s => h('button', { onclick: () => put(s), ariaPressed: String(s === r.slot) }, X.EATS[s]))),
      r.missing.length > 0 && h('p', { className: 'warn' }, `You'd need to buy ${r.missing.join(', ')}.`), r.nice.length > 0 && h('p', { className: 'quiet' }, `Better with ${r.nice.join(', ')}, but fine without.`),
      r.steps && h('p', { className: 'steps' }, r.steps), h('h3', {}, 'What goes in'), h('ul', {}, r.ingredients.map(i => h('li', { className: 'row pan' }, h('span', {}, i.name), h('span', { className: 'qty' }, i.qty == null ? '' : `${i.qty}${i.unit ? ` ${i.unit}` : ''}`)))),
      h('div', { className: 'btns' }, r.mine && h('button', { onclick: () => { shut(); edit(r); } }, 'Edit'), r.mine && h('button', { onclick: () => { shut(); act('deleteRecipe', { id: r.key }); } }, 'Delete'), h('button', { onclick: shut }, 'Close')));
  }
  /** Which meals on which weekdays get made ahead. */
  function prepSheet() {
    if (Date.now() - ended < 400) return;
    const now = c.state().profile.prep || {}, on = Object.fromEntries(DAYS.map(d => [d, new Set(now[d])]));
    const row = d => h('div', { className: 'preprow', role: 'group', ariaLabel: d }, h('b', {}, d.slice(0, 3)), SLOTS.map(s => { const b = h('button', { type: 'button', ariaPressed: String(on[d].has(s)), ariaLabel: `${d} ${X.EATS[s]}`, onclick: () => { on[d].has(s) ? on[d].delete(s) : on[d].add(s); b.ariaPressed = String(on[d].has(s)); } }, X.EATS[s] === 'Breakfast' ? 'Bfast' : X.EATS[s]); return b; }));
    const dry = h('input', { type: 'checkbox', checked: !!c.state().profile.dry });
    sheet(h('h2', {}, 'What do you meal prep?'), h('p', { className: 'quiet' }, 'Tap the meals you want made ahead. Days in a row share one cook, on a day you have time.'), h('div', { className: 'prepgrid' }, DAYS.map(row)), h('label', { className: 'check' }, dry, 'My containers leak, so no soups or stews'),
      h('div', { className: 'btns' }, h('button', { className: 'main', onclick: () => { if (act('setPrep', { prep: Object.fromEntries(DAYS.map(d => [d, [...on[d]]])), dry: dry.checked })) shut(); } }, 'Save'), h('button', { onclick: shut }, 'Close')));
  }
  /** Skip some meals, or all of them, on the open day. */
  function fasting(dropped) {
    if (!dropped && Date.now() - ended < 400) return;
    const on = new Set(SLOTS.filter(s => mealAt(date, s)?.fast)), pick = h('div', { className: 'pick', role: 'group', ariaLabel: 'Meals to skip' });
    const draw = () => pick.replaceChildren(...SLOTS.map(s => h('button', { type: 'button', ariaPressed: String(on.has(s)), onclick: () => { on.has(s) ? on.delete(s) : on.add(s); draw(); } }, X.EATS[s])), h('button', { type: 'button', ariaPressed: String(on.size === SLOTS.length), onclick: () => { const all = on.size === SLOTS.length; SLOTS.forEach(s => all ? on.delete(s) : on.add(s)); draw(); } }, 'Whole day'));
    draw();
    sheet(h('h2', {}, `Fasting on ${say(date, { weekday: 'long' })}`), h('p', { className: 'quiet' }, 'Tap the meals you\'re skipping. Food planned for them stays in your kitchen, and a dinner or meal prep moves to another day.'), pick,
      h('div', { className: 'btns' }, h('button', { className: 'main', onclick: () => { if (act('fast', { date, slots: [...on] })) shut(); } }, 'Save'), h('button', { onclick: shut }, 'Close')));
  }
  /** Eating somewhere else on the open day. */
  function eatOut() {
    if (Date.now() - ended < 400) return;
    let slot = 'dinner', size = 900; const SIZES = { 600: 25, 900: 35, 1200: 45 };
    const place = h('input', { placeholder: 'The place, or what you\'re having', maxLength: 80 }), kcal = h('input', { inputMode: 'numeric', placeholder: 'If you know it' });
    const group = (label, list, get, set) => { const bs = list.map(([v, n]) => h('button', { type: 'button', ariaPressed: String(v === get()), onclick: () => { set(v); bs.forEach((b, i) => { b.ariaPressed = String(list[i][0] === v); }); } }, n)); return [h('h3', {}, label), h('div', { className: 'pick', role: 'group', ariaLabel: label }, bs)]; };
    sheet(h('h2', {}, `Eating out on ${say(date, { weekday: 'long' })}`), h('form', { onsubmit: e => { e.preventDefault(); const k = Number(kcal.value); if (act('eatOut', { date, slot, place: place.value, macros: k > 0 ? { kcal: k } : { kcal: size, protein: SIZES[size] } })) shut(); } },
      h('label', {}, 'Where?', place), group('Which meal?', SLOTS.map(s => [s, X.EATS[s]]), () => slot, v => { slot = v; }), group('How big?', [[600, 'Light'], [900, 'Normal'], [1200, 'Big']], () => size, v => { size = v; }), h('label', {}, 'Calories (optional)', kcal),
      h('p', { className: 'quiet' }, 'A dinner already planned that day moves to another day.'), h('div', { className: 'btns' }, h('button', { className: 'main' }, 'Save'), h('button', { type: 'button', onclick: shut }, 'Close'))));
  }
  /** Make a meal, or change one of theirs. */
  function edit(r) {
    let slot = r?.slot || 'dinner', makes = r?.nights || 1;
    const line = i => `${i.qty == null ? '' : `${i.qty} ${i.unit ? `${i.unit} ` : ''}`}${i.name}`;
    const name = h('input', { value: r?.name || '', required: true, maxLength: 80, placeholder: 'Mom\'s chicken and rice' }), food = h('textarea', { rows: 5, required: true, value: r ? r.ingredients.map(line).join('\n') : '', placeholder: '200 g chicken\n75 g rice' }), how = h('textarea', { rows: 3, value: r?.steps || '' });
    const group = (label, list, get, set) => { const bs = list.map(([v, n]) => h('button', { type: 'button', ariaPressed: String(v === get()), onclick: () => { set(v); bs.forEach((b, i) => { b.ariaPressed = String(list[i][0] === v); }); } }, n)); return [h('h3', {}, label), h('div', { className: 'pick', role: 'group', ariaLabel: label }, bs)]; };
    const names = [...new Map(c.state().pantry.map(p => [L.norm(p.name), p.name])).values()].sort();
    const add = n => { const u = USUAL[L.norm(n)], times = u && u[0] * makes * c.state().profile.people; food.value = `${food.value.trimEnd()}${food.value.trim() ? '\n' : ''}${u ? `${times} ${u[1] ? `${u[1]} ` : ''}` : ''}${n.toLowerCase()}`; };
    sheet(h('h2', {}, r ? 'Change this meal' : 'Make my own meal'), h('form', { onsubmit: e => { e.preventDefault(); if (act('saveRecipe', { id: r?.key, name: name.value, slot, nights: makes, food: food.value, steps: how.value })) { shut(); filter = 'all'; tray(); } } },
      h('label', {}, 'What is it called?', name), group('When do you eat it?', SLOTS.map(s => [s, X.EATS[s]]), () => slot, v => { slot = v; }), group('How many meals does it make?', [[1, '1'], [2, '2'], [3, '3'], [4, '4']], () => makes, v => { makes = v; }),
      names.length > 0 && [h('h3', {}, 'Tap what goes in'), h('div', { className: 'pick small' }, names.map(n => h('button', { type: 'button', onclick: () => add(n) }, n)))],
      h('label', {}, 'Everything that goes in, one per line', food), h('p', { className: 'quiet' }, 'With amounts, the app can count the calories and protein.'), h('label', {}, 'How to make it (optional)', how),
      h('div', { className: 'btns' }, h('button', { className: 'main' }, 'Save'), h('button', { type: 'button', onclick: shut }, 'Close'))));
  }

  // ---------- dragging ----------
  /** Let el be dragged. what() says what it carries, or something falsy when it can't be dragged. */
  function grab(el, what) {
    el.addEventListener('contextmenu', e => { if (e.pointerType !== 'mouse') e.preventDefault(); });
    el.addEventListener('pointerdown', e => {
      if (drag || !e.isPrimary || e.button) return;
      const load = what(); if (!load) return;
      const touch = e.pointerType !== 'mouse', x0 = e.clientX, y0 = e.clientY, grip = !!e.target.closest('.grip');
      let timer = 0, last = e;
      const go = () => { stopWaiting(); lift(el, load, last); };
      const move = m => { if (m.pointerId !== e.pointerId) return; last = m; const far = Math.hypot(m.clientX - x0, m.clientY - y0); if (touch && !grip) { if (far > 10) stopWaiting(); } else if (far > 5) go(); };
      const stopWaiting = () => { clearTimeout(timer); removeEventListener('pointermove', move); removeEventListener('pointerup', stopWaiting); removeEventListener('pointercancel', stopWaiting); };
      addEventListener('pointermove', move); addEventListener('pointerup', stopWaiting); addEventListener('pointercancel', stopWaiting);
      if (touch && !grip) timer = setTimeout(go, HOLD);
    });
  }
  function lift(el, load, e) {
    const ghost = h('div', { className: 'ghost' }, load.name); document.body.append(ghost);
    drag = { el, load, ghost, id: e.pointerId, over: null, timer: 0 };
    el.classList.add('lifted'); $('meals').classList.add('dragging'); navigator.vibrate?.(12); getSelection()?.removeAllRanges();
    addEventListener('pointermove', follow); addEventListener('pointerup', drop); addEventListener('pointercancel', cancel); addEventListener('keydown', escape);
    follow(e);
  }
  function follow(e) {
    if (e.pointerId !== drag?.id) return;
    drag.ghost.style.transform = `translate(${Math.max(4, Math.min(innerWidth - drag.ghost.offsetWidth - 4, e.clientX - drag.ghost.offsetWidth / 2))}px,${e.clientY - drag.ghost.offsetHeight - 14}px)`;
    const over = document.elementFromPoint(e.clientX, e.clientY)?.closest?.('.slot,.dayb') || null;
    if (over === drag.over) return;
    drag.over?.classList.remove('over'); over?.classList.add('over'); drag.over = over; clearTimeout(drag.timer);
    // Resting on a day opens it, so the meal can go on any of its four spots.
    if (over?.dataset.day && over.dataset.day !== date) drag.timer = setTimeout(() => { date = over.dataset.day; board(); over.classList.add('over'); }, 350);
  }
  const escape = e => { if (e.key === 'Escape') cancel(); };
  function cancel(e) {
    if (!drag || (e?.pointerId != null && e.pointerId !== drag.id)) return null;
    const was = drag; drag = null; ended = Date.now(); clearTimeout(was.timer);
    removeEventListener('pointermove', follow); removeEventListener('pointerup', drop); removeEventListener('pointercancel', cancel); removeEventListener('keydown', escape);
    was.ghost.remove(); was.el.classList.remove('lifted'); was.over?.classList.remove('over'); $('meals').classList.remove('dragging');
    if (stale) { stale = false; draw(); }
    return was;
  }
  function drop(e) {
    const was = cancel(e); if (!was?.over) return;
    const { day, slot } = was.over.dataset, to = day || date, { key, id } = was.load;
    if (day) date = day;
    if (was.load.fast) { if (slot) act('fast', { date: to, slots: [slot], only: true }); else { board(); fasting(true); } }
    else if (key) act('placeRecipe', { key, date: to, slot: slot || was.load.slot });
    else act('placeMeal', { id, date: to, slot: slot || c.state().meals.find(m => m.id === id)?.slot });
    board();
  }
  $('meals').addEventListener('touchmove', e => { if (drag) e.preventDefault(); }, { passive: false });
  $('meals').addEventListener('click', e => { if (Date.now() - ended < 400) { e.stopPropagation(); e.preventDefault(); } }, true);

  function draw() {
    if (drag) { stale = true; return; }
    if (!strip) build();
    board(); tray();
  }
  return { draw, open: d => { date = d; page = Math.max(0, Math.floor(Math.round((new Date(`${d}T12:00`) - new Date(`${c.today()}T12:00`)) / 864e5) / 7)); c.show('meals'); } };
}
