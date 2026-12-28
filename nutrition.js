// Rough macros from everyday food tables. Per 100 g (or ml) as bought, canned food drained: protein, carbs, fat.
// "each" is the weight in grams of one of the units recipes use.
const T = {
  'chicken': [21, 0, 4], 'ground beef': [18, 0, 17], 'beef strip': [21, 0, 7], 'ground turkey': [19, 0, 8], 'salmon': [20, 0, 13], 'white fish': [18, 0, 1], 'shrimp': [20, 0, 1], 'tofu': [13, 3, 8],
  'cooked chicken': [30, 0, 4], 'chicken nugget': [17, 15, 10], 'cooked chicken nugget': [17, 15, 10], 'cooked rice': [2.7, 28, 0.3], 'cooked pasta': [5, 30, 1], 'cooked ground beef': [25, 0, 17],
  'canned tuna': [25, 0, 8, { can: 100 }], 'canned sardine': [24, 0, 12, { can: 85 }], 'egg': [12.5, 1, 9.5, { '': 50 }],
  'canned bean': [7, 20, 0.5, { can: 250 }], 'white bean': [7, 20, 0.5, { can: 250 }], 'chickpea': [7, 20, 2.5, { can: 250 }], 'canned lentil': [8, 18, 0.5, { can: 250 }], 'lentil': [24, 60, 1],
  'rice': [7, 79, 0.7], 'pasta': [13, 73, 1.5], 'couscous': [13, 77, 0.6], 'oat': [13, 66, 7], 'bread': [9, 48, 3.5, { slice: 38 }], 'pita': [9, 55, 1.5, { '': 60 }], 'tortilla': [8, 50, 8, { '': 45 }],
  'potato': [2, 17, 0.1, { '': 200 }], 'sweet potato': [1.6, 20, 0.1, { '': 200 }],
  'almond milk': [0.5, 0.5, 1.2], 'protein almond milk': [3.5, 1, 2], 'coconut milk': [2, 3, 20, { can: 400 }], 'cream': [2, 3, 35], 'cheese': [25, 1, 33], 'feta': [14, 4, 21], 'mozzarella': [22, 2, 22], 'halloumi cheese': [22, 2, 25],
  'hummus': [7, 14, 15], 'olive': [1, 6, 11], 'avocado': [2, 9, 15, { '': 150 }], 'peanut butter': [25, 20, 50, { tbsp: 16 }], 'honey': [0, 82, 0, { tbsp: 21 }], 'soy sauce': [8, 5, 0, { tbsp: 16 }],
  'canned tomato': [1.2, 5, 0.2, { can: 796 }], 'tomato': [0.9, 3.9, 0.2], 'onion': [1.1, 9, 0.1, { '': 150 }], 'garlic': [6, 33, 0.5, { clove: 4 }], 'pepper': [1, 6, 0.3, { '': 150 }], 'carrot': [0.9, 10, 0.2, { '': 70 }],
  'spinach': [2.9, 3.6, 0.4], 'broccoli': [2.8, 7, 0.4], 'cauliflower': [1.9, 5, 0.3, { '': 600 }], 'cucumber': [0.7, 3.6, 0.1, { '': 300 }], 'lettuce': [1.4, 3, 0.2, { '': 300 }], 'zucchini': [1.2, 3, 0.3, { '': 200 }], 'eggplant': [1, 6, 0.2, { '': 400 }],
  'green bean': [1.8, 7, 0.2], 'frozen pea': [5, 14, 0.4], 'large mushroom': [3, 4, 0.3, { '': 80 }], 'mushroom': [3, 3, 0.3], 'lemon': [1, 9, 0.3, { '': 60 }], 'lime': [0.7, 10, 0.2, { '': 60 }], 'pickle': [0.5, 2, 0.2, { '': 60 }],
  'banana': [1.1, 23, 0.3, { '': 118 }], 'apple': [0.3, 14, 0.2, { '': 180 }], 'frozen berry': [0.8, 12, 0.4],
};
// Counted per plate even though recipes give no amount: about half a tablespoon of oil, or one good squeeze of sauce.
const PER_PLATE = { 'olive oil': [0, 0, 7], 'bbq sauce': [0, 6, 0], 'ketchup': [0, 4, 0], 'spicy mayo': [0, 1, 8] };
const FREE = new Set(['salt', 'black pepper', 'chili flake', 'chili powder', 'oregano', 'paprika', 'cumin', 'basil', 'curry powder', 'mustard', 'flour', 'vinegar', 'hot sauce', 'cinnamon']);

/** "frozen chicken" and "chicken breast" count as chicken. */
export const plain = name => name.replace(/^frozen (?=chicken|ground)/, '').replace(/^chicken (breast|thigh)$/, 'chicken');
/** { kcal, protein, carbs, fat } for one plate, or null when a food or amount isn't known. */
export function plateOf(ingredients, plates, { norm, unitInfo }) {
  const sum = [0, 0, 0];
  if (!ingredients.length) return null;
  for (const i of ingredients) {
    const name = norm(i.name);
    if (FREE.has(name)) continue;
    if (i.qty == null && PER_PLATE[name]) { PER_PLATE[name].forEach((x, n) => { sum[n] += x; }); continue; }
    const f = T[name] || T[plain(name)], u = unitInfo(i.unit), own = f?.[3]?.[norm(i.unit || '')];
    const grams = i.qty == null || !f ? null : own ? i.qty * own : u.dim === 'g' || u.dim === 'ml' ? i.qty * u.f : f[3]?.[u.dim] ? i.qty * u.f * f[3][u.dim] : null;
    if (grams == null) return null;
    for (let n = 0; n < 3; n++) sum[n] += f[n] * grams / 100 / plates;
  }
  const [protein, carbs, fat] = sum.map(Math.round);
  return { kcal: Math.round((protein * 4 + carbs * 4 + fat * 9) / 10) * 10, protein, carbs, fat };
}
