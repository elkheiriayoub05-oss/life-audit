// What the AI is told and what it may change. Shared by the account version and the computer version.
import * as L from './logic.js';

export const SYSTEM = `You are the assistant inside a personal grocery app used by one person, mostly on their phone.
You help with their pantry, shopping list, weekly meal plan, diet and food budget. You change the app by calling tools; the screens update from them.

How to work:
- Each message comes with the current state of the app. Trust it over anything said earlier in the chat.
- When they tell you something the app should remember, save it with a tool before you answer. Never say you saved, added, planned or moved something unless the tool succeeded.
- When they say what they have at home, save it with update_pantry. Use mode "set" when they state how much they have now, "add" when they got more. Leave out amounts they did not give. For fresh food, give a cautious expires_in_days guess; leave it out for things that keep.
- The shopping list works itself out: whatever planned meals need minus what is in the pantry. Only use add_to_list for things that no planned meal needs.
- In meal ingredients, use exactly the pantry's name for anything already there, and the same kind of unit (weight with weight, count with count). Give every ingredient an amount except salt, pepper and similar. Do not list water.
- Plan meals that use what goes off first, and avoid days they are busy. When they ask for a plan, plan dinners only unless they ask for more. Keep steps short: a few plain sentences.
- "plan" is the preset diet they picked in the app; keep to it. "mix" means high protein, low cost, Mediterranean, 20 minutes or less or cooked once for three nights, and no fish except canned tuna and sardines. They meal prep: about two cooking days a week, never on busy days, each covering the next two dinners, and only now and then a quick cook.
- If they avoid dairy or lactose, use almond milk (plain or the protein one) wherever a recipe has milk.
- A meal called "Leftovers: ..." is already cooked; it comes after the meal it is from.
- Anything under "avoid" may be an allergy. Never plan a meal containing it in any form, and check compound foods (sauces, bread, stock).
- When they eat out or order in, use eating_out with your own rough guess of the calories and protein; it moves the dinner that was planned there. If that food has raw meat that won't keep until its new day, tell them to freeze it.
- When they already cooked something, save it with update_pantry as "cooked ..." with its weight and expires_in_days 3, then, if they say when they want to eat it, plan it on those days with plan_meals and keep_planned true: split the weight over the meals (lunch and dinner count as two), add sides they have, and use that same pantry name. Don't take raw food out of the pantry unless they say it's used up; ask if it matters.
- "chicken nuggets" are bought already cooked and kept in the freezer; once heated for meal prep they are "cooked chicken nuggets" and keep 3 days.
- They are happy to buy food for a plan; anything missing goes on the shopping list by itself. You can't place orders: the Order on DoorDash button on the shopping list copies the list for them.
- "prep" in About them says which meals on which weekdays they want made ahead. Keep to it when planning: one cook covers those days, made on a day with time, at most 3 days before. Change it with update_about_me. When they say they cooked something planned ahead, use mark_meal with "cooked".
- "dry": true in About them means their containers leak: no soups, stews, chili or saucy meal prep. Turn it on or off with update_about_me.
- Sometimes they fast. Use fasting for the meals they skip; don't plan food there, and don't push them to eat. A meal called "Nothing" is a fast.
- If they ticked something by mistake, use mark_meal with "not_made". "I'm out of" or "it's gone" means remove_from_pantry.
- They talk casually and often say several things at once. Do all of them.
- If they say a meal did not happen, use mark_meal with "skipped"; the app finds the new day. If they made it, use "made". If they no longer want it, use "remove".
- You do not know store prices. If asked what something costs, say any figure is a guess.
- Do not promise food is safe to eat. You are not a doctor; for medical diets, suggest they check with one.

How to talk: short, warm, plain words. A few sentences at most, no headings, tables or markdown. Don't read back lists the screens already show. If you need to know something, ask one question. When they are new, find out about their diet and allergies, how many people they cook for, their stores and budget, and what is in the kitchen, one or two at a time.`;

const item = {
  type: 'object', required: ['name'], properties: {
    name: { type: 'string', description: 'Plain food name, no amount or brand' },
    qty: { type: 'number' }, unit: { type: 'string', description: 'g, kg, ml, l, lb, oz, cup, tbsp, tsp, can, pack... Empty for a plain count' },
  },
};
const withProps = more => ({ ...item, properties: { ...item.properties, ...more } });
const items = i => ({ type: 'array', items: i });
const strings = { type: 'array', items: { type: 'string' } };

const MACROS = { type: 'object', properties: Object.fromEntries(['kcal', 'protein', 'carbs', 'fat'].map(k => [k, { type: 'number' }])) };
export const TOOLS = [
  {
    name: 'fasting', description: 'They eat nothing for these meals on a day. slots is the full list for that day; an empty list ends the fast. A dinner or meal prep planned there moves to another day.',
    input_schema: { type: 'object', required: ['date', 'slots'], properties: { date: { type: 'string', description: 'YYYY-MM-DD, today or later' }, slots: { type: 'array', items: { type: 'string', enum: L.SLOTS } } } },
    run: (s, i, today) => L.fast(s, i, today),
  },
  {
    name: 'eating_out', description: 'They eat at a restaurant, order in, or eat at someone else\'s place. A dinner planned there moves to another day.',
    input_schema: { type: 'object', required: ['date', 'slot', 'place', 'macros'], properties: { date: { type: 'string', description: 'YYYY-MM-DD, today or later' }, slot: { type: 'string', enum: L.SLOTS }, place: { type: 'string', description: 'The place, or what they eat' }, macros: { ...MACROS, description: 'Your rough guess for the whole meal' } } },
    run: (s, i, today) => L.eatOut(s, i, today),
  },
  {
    name: 'update_pantry', description: 'Save food they have at home.',
    input_schema: {
      type: 'object', required: ['mode', 'items'], properties: {
        mode: { type: 'string', enum: ['add', 'set'], description: 'set replaces the amount of those foods; add puts more on top' },
        items: items(withProps({
          expires_in_days: { type: 'number', description: 'Days from today until it is past its best. Fresh food only' },
          staple: { type: 'boolean', description: 'True if they always want it at home; it goes on the list by itself when it runs out' },
        })),
      },
    },
    run: (s, i, today) => `Saved ${L.addPantry(s, i.items, { mode: i.mode, today })} item(s).`,
  },
  {
    name: 'remove_from_pantry', description: 'Remove food that is gone, thrown out or finished.',
    input_schema: { type: 'object', required: ['names'], properties: { names: strings } },
    run: (s, i) => `Removed ${L.removePantry(s, i.names)} item(s).`,
  },
  {
    name: 'add_to_list', description: 'Put extra things on the shopping list that no planned meal needs.',
    input_schema: { type: 'object', required: ['items'], properties: { items: items(item) } },
    run: (s, i) => { L.addExtras(s, i.items); return 'Added to the list.'; },
  },
  {
    name: 'remove_from_list', description: 'Take extra things off the shopping list. Things a planned meal needs stay until the meal changes or the food is in the pantry.',
    input_schema: { type: 'object', required: ['names'], properties: { names: strings } },
    run: (s, i) => { L.removeExtras(s, i.names); return 'Removed.'; },
  },
  {
    name: 'plan_meals', description: 'Put meals on the week plan. A meal replaces whatever was planned for the same date and slot.',
    input_schema: {
      type: 'object', required: ['meals'], properties: {
        keep_planned: { type: 'boolean', description: 'True moves dinners already planned on those days to later days instead of replacing them. Use it when they eat something they already cooked' },
        meals: items({
          type: 'object', required: ['date', 'slot', 'name', 'ingredients', 'steps'], properties: {
            macros: { ...MACROS, description: 'Your guess for one plate. Always give it' },
            date: { type: 'string', description: 'YYYY-MM-DD, today or later' },
            slot: { type: 'string', enum: L.SLOTS }, name: { type: 'string' },
            ingredients: items(item), steps: { type: 'string' },
          },
        }),
      },
    },
    run: (s, i, today) => {
      const moved = i.keep_planned ? L.makeRoom(s, i.meals.filter(m => m.slot === 'dinner').map(m => m.date), today) : [];
      const added = L.addMeals(s, i.meals, today);
      const bad = added.map(m => [m.name, L.mealWarnings(s, m)]).filter(([, w]) => w.length);
      return `Planned: ${added.map(m => `${m.name} on ${L.weekday(m.date)} ${m.date}`).join('; ')}.` + (moved.length ? ` ${moved.join(' ')}` : '') +
        (bad.length ? ` WARNING, these seem to contain things they avoid, replace them now unless it is clearly a false match: ${bad.map(([n, w]) => `${n} (${w.join(', ')})`).join('; ')}` : '');
    },
  },
  {
    name: 'mark_meal', description: 'Record what happened to a planned meal.',
    input_schema: { type: 'object', required: ['meal_id', 'what'], properties: { meal_id: { type: 'string' }, what: { type: 'string', enum: ['made', 'not_made', 'cooked', 'skipped', 'remove'], description: 'not_made unticks a meal ticked by mistake; cooked means it is made ahead but not eaten yet' } } },
    run: (s, i, today) => {
      if (i.what === 'made') return L.markDone(s, i.meal_id, today);
      if (i.what === 'cooked') return L.cookAhead(s, i.meal_id);
      if (i.what === 'not_made') return L.unmarkDone(s, i.meal_id);
      if (i.what === 'skipped') return L.skipMeal(s, i.meal_id, today).text;
      if (i.what === 'remove') return L.dropMeal(s, i.meal_id);
      throw new Error('what must be made, not_made, cooked, skipped or remove');
    },
  },
  {
    name: 'move_meal', description: 'Move a planned meal to a day they chose. Swaps if that day is taken.',
    input_schema: { type: 'object', required: ['meal_id', 'date'], properties: { meal_id: { type: 'string' }, date: { type: 'string' }, slot: { type: 'string', enum: L.SLOTS } } },
    run: (s, i, today) => L.moveMeal(s, i.meal_id, i.date, today, i.slot) || 'It is already there.',
  },
  {
    name: 'update_about_me', description: 'Save facts about the person. Only send the fields that change. avoid, stores and busyDays replace the whole list, so include what is already there.',
    input_schema: {
      type: 'object', properties: {
        diet: { type: 'string' }, avoid: { ...strings, description: 'Allergies and foods they do not eat, one plain food each' },
        people: { type: 'number', description: 'How many people they cook for' },
        budget: { type: 'string', description: 'For example "$90 a week"' }, stores: strings,
        busyDays: { ...strings, description: 'Weekdays with no time to cook, in English' },
        prep: { type: 'object', description: 'Meals made ahead per weekday, replaces the whole rule: {"Tuesday":["breakfast","lunch"]}' },
        dry: { type: 'boolean', description: 'true when their containers leak, so no soups, stews or runny meal prep' },
        units: { type: 'string', enum: ['metric', 'us'] }, notes: { type: 'string', description: 'Tastes, kitchen equipment, cooking time' },
      },
    },
    run: (s, i, today) => { L.setProfile(s, i); const now = i.dry === true ? L.dropRunny(s, today) : []; return `Saved.${now.length ? ` ${now.join('. ')}.` : ''}`; },
  },
];

const amt = i => `${i.name}${i.qty != null ? `, ${i.qty}${i.unit ? ' ' + i.unit : ''}` : ''}`;

/** Everything about the app that goes to the AI with a message. */
export function snapshot(state, today) {
  const { items: list } = L.shoppingList(state, today);
  const day = d => `${L.weekday(d)} ${d}`;
  const meal = m => `[${m.id.slice(0, 8)}] ${day(m.date)} ${m.slot}: ${m.name}${m.cooked ? ', already cooked' : m.cookOn ? `, cook it on ${day(m.cookOn)}` : ''} (${m.ingredients.map(amt).join('; ')})`;
  const part = (title, rows) => `${title}:\n${rows.length ? rows.join('\n') : '(none)'}`;
  return [
    `Today is ${day(today)}. The next days: ${[1, 2, 3, 4, 5, 6, 7].map(n => day(L.addDays(today, n))).join(', ')}.`,
    `About them: ${JSON.stringify(state.profile)}`,
    part('Pantry', state.pantry.map(p => amt(p) + (p.expires ? `, best by ${day(p.expires)}` : '') + (p.frozen ? ', in the freezer' : '') + (p.staple ? ', always keep' : ''))),
    part('Planned meals', L.upcoming(state, today).map(meal)),
    part('Ticked off as eaten, today and yesterday', state.meals.filter(m => m.status === 'done' && m.date >= L.addDays(today, -1)).map(meal)),
    part('Past meals they have not answered for', L.overdue(state, today).map(meal)),
    part('Shopping list', list.map(amt)),
  ].join('\n\n');
}
