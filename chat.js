// Asks Claude through the page, on your own Claude plan.
import * as L from './logic.js';
import { SYSTEM, TOOLS as FOOD_TOOLS, snapshot } from './brain.js';
import * as X from './life.js';

const DOING = { fasting: 'Putting that on your calendar', eating_out: 'Putting that on your calendar', mark_activity: 'Ticking that off', log_sleep: 'Saving your sleep', save_my_meal: 'Saving your meal', update_pantry: 'Updating your pantry', remove_from_pantry: 'Updating your pantry', add_to_list: 'Updating your list', remove_from_list: 'Updating your list', plan_meals: 'Putting meals on your week', mark_meal: 'Sorting out your week', move_meal: 'Moving a meal', update_about_me: 'Remembering that', add_to_calendar: 'Updating your calendar', remove_from_calendar: 'Updating your calendar', set_eating_times: 'Updating your eating times' };
const time = { type: 'string', description: '24-hour time like 07:30' };
const TOOLS = [...FOOD_TOOLS,
  { name: 'add_to_calendar', description: 'Add sleep, work, training, stretching or something else to the calendar, every week on days or once on a date. Pass id to change one that exists.', input_schema: { type: 'object', required: ['kind', 'from', 'to'], properties: { id: { type: 'string' }, kind: { type: 'string', enum: Object.keys(X.KINDS) }, title: { type: 'string' }, days: { type: 'array', items: { type: 'string' }, description: 'Weekdays in English. For sleep, the evening they go to bed' }, date: { type: 'string', description: 'YYYY-MM-DD, only for a single day' }, from: time, to: time } },
    run: (s, i) => { if (i.id && !s.blocks.some(b => b.id === i.id)) throw new Error('No calendar item has that id.'); X.saveBlock(s, i); s.routine.set = true; return 'Saved.'; } },
  { name: 'mark_activity', description: 'Tick or untick training, stretching or something else on their calendar.', input_schema: { type: 'object', required: ['id', 'date', 'done'], properties: { id: { type: 'string', description: 'The calendar item\'s id' }, date: { type: 'string', description: 'YYYY-MM-DD' }, done: { type: 'boolean' } } }, run: (s, i) => { if (!s.blocks.some(b => b.id === i.id) || !L.isDate(i.date)) throw new Error('No calendar item has that id, or the date is wrong.'); X.setDone(s, i.date, i.id, i.done); return 'Saved.'; } },
  { name: 'log_sleep', description: 'Save how many hours they slept, naps too. date is the day they woke up.', input_schema: { type: 'object', required: ['date', 'hours'], properties: { date: { type: 'string', description: 'YYYY-MM-DD' }, hours: { type: 'number' } } }, run: (s, i) => { if (!L.isDate(i.date)) throw new Error('The date is wrong.'); X.setSlept(s, i.date, i.hours); return 'Saved.'; } },
  { name: 'save_my_meal', description: 'Save a meal of their own under My meals, to reuse later. Only when they ask to save or remember a meal.', input_schema: { type: 'object', required: ['name', 'slot', 'makes', 'ingredients'], properties: { name: { type: 'string' }, slot: { type: 'string', enum: L.SLOTS }, makes: { type: 'number', description: 'How many meals the whole pot makes, 1 to 4' }, ingredients: { type: 'array', items: { type: 'string' }, description: 'For the whole pot, like "400 g chicken"' }, steps: { type: 'string' } } }, run: (s, i) => { L.saveRecipe(s, { ...i, nights: i.makes, food: i.ingredients.join('\n') }); return 'Saved under My meals.'; } },
  { name: 'remove_from_calendar', description: 'Delete a calendar item.', input_schema: { type: 'object', required: ['id'], properties: { id: { type: 'string' } } }, run: (s, i) => { if (!s.blocks.some(b => b.id === i.id)) throw new Error('No calendar item has that id.'); X.removeBlock(s, i.id); return 'Removed.'; } },
  { name: 'set_eating_times', description: 'Change when they eat, when they meal prep, or their daily goals. Send only what changes.', input_schema: { type: 'object', properties: { prepAt: { type: 'object', description: 'When meal prep starts on a weekday, like {"Monday":"18:00"}; "auto" lets the app pick' }, eatDays: { type: 'object', description: 'Times for weekdays that differ, like {"Friday":{"lunch":"17:00"}}' }, eat: { type: 'object', properties: Object.fromEntries(Object.keys(X.EATS).map(k => [k, time])) }, goals: { type: 'object', properties: { kcal: { type: 'number' }, protein: { type: 'number' } } } } }, run: (s, i) => { X.setRoutine(s, i); return 'Saved.'; } },
];
const RULES = SYSTEM + `

The app is also a calendar of their life: sleep, work, training, stretching and eating times. Save those with add_to_calendar and set_eating_times. Never guess times they did not give; ask.

When they say they are starting or doing their meal prep, walk them through it: use the steps under "Next meal prep, best order", shift the times to now, keep the order (shared pots first, all chopping at once, slow dishes before quick ones), short numbered lines. If something is missing or they are running late, rework it. When they say "next" or "done", give only the next step, and mark a meal "cooked" with mark_meal once they say it is made.

Write nothing before or between tool calls; answer once, at the end. Do as much as you can in one round: call several tools together, and plan a whole week with a single plan_meals call.`;

/** getState() gives the live data; changed() saves it after each tool. */
export async function ask({ sample, getState, text, today, changed, doing, writing, signal }) {
  const say = [{ role: 'user', content: RULES }];
  let past = getState().chat.slice(-16).map(m => ({ role: m.role, content: m.text }));
  while (past.length && past[0].role !== 'user') past = past.slice(1);
  say.push(...past, { role: 'user', content: `<app_state>\n${snapshot(getState(), today)}\n\nCalendar items:\n${getState().blocks.map(b => JSON.stringify(b)).join('\n') || '(none)'}\nIt is ${new Date().toTimeString().slice(0, 5)} now. The day they are still in: ${X.dayNow(getState())}. "Tonight" and "today" mean that day.\nTicked off lately: ${JSON.stringify(getState().logs.filter(l => l.id >= L.addDays(today, -1)))}\nMeal prep sessions: ${[0, 1, 2, 3, 4, 5, 6].map(n => L.addDays(today, n)).map(d => [d, X.prepOf(getState(), d)]).filter(x => x[1]).map(([d, p]) => `${d} (${L.weekday(d)}) at ${X.clock(p.at)}, about ${p.mins} minutes: ${p.cooks.map(m => m.name).join(', ')}`).join('; ') || '(none)'}\nNext meal prep, best order: ${[0, 1, 2, 3, 4, 5, 6].map(n => L.addDays(X.dayNow(getState()), n)).map(d => [d, X.prepText(getState(), d)]).filter(x => x[1]).slice(0, 1).map(([d, t]) => `${d}\n${t}`)[0] || '(none)'}\nEating times and goals: ${JSON.stringify(getState().routine)}\n</app_state>\n\n${text}` });
  const tools = TOOLS.map(t => ({
    name: t.name, description: t.description, inputSchema: t.input_schema,
    execute(input) {
      if (signal.aborted) throw new Error('They stopped this.');
      const missing = (t.input_schema.required || []).filter(k => input?.[k] === undefined);
      if (missing.length) throw new Error(`Missing: ${missing.join(', ')}`);
      doing(DOING[t.name]);
      const s = getState(), before = structuredClone(s);
      try { const out = t.run(s, input, today); changed(); return out; }
      catch (e) { Object.assign(s, before); throw e; }
    },
  }));
  const r = await sample(say, { tools, cache: false, signal, onText: ({ text: t }) => writing(t) });
  return r.text.trim() + (r.truncated ? '\n\n(That answer got cut off. Try asking for less at once.)' : '');
}

export function explain(e) {
  switch (e?.code) {
    case 'cancelled': return '';
    case 'not_granted': return "Claude isn't allowed on this page yet. Reload the page, send a message, and choose Allow when it asks.";
    case 'sampling_disabled': case 'not_declared': case 'capability_disabled': case 'capability_removed': case 'tools_unavailable':
      return "The chat can't run here. Try opening this page in the Claude app or at claude.ai. Everything else still works.";
    case 'bad_key': return 'The AI key wasn\'t accepted. Go to You, tap the AI button and paste the whole key again.';
    case 'no_credit': return 'Your AI account is out of credit. Add some at platform.claude.com under Billing.';
    case 'offline': return 'Couldn\'t reach the AI. Check your internet and try again.';
    case 'rate_limited': return e.reason === 'usage_limit' ? "You've reached your Claude plan's limit for now. The chat works again when it resets; everything else still works." : 'Too many messages at once. Wait a minute and try again.';
    case 'session_expired': return 'Sign in to Claude again, then retry.';
    case 'refused': return 'Claude declined to answer that one. Try saying it another way.';
    case 'empty_completion': case 'prompt_too_large': return 'That was too much in one go. Try a shorter message.';
    default: return "Claude didn't answer. Check your internet and try again.";
  }
}
