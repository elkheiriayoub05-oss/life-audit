// Where food keeps best. Words are matched against the start or end of a food's name.
const TIPS = [
  ['Freezer', 'frozen', 'Keep it frozen. Thaw overnight in the fridge, not on the counter.'],
  ['Fridge', 'chicken|turkey', 'Bottom shelf. Cook it within 2 days, or freeze it in single portions, pressed flat.'],
  ['Fridge', 'beef|ground beef|ground turkey', 'Bottom shelf. Cook it within 1 to 2 days, or freeze it flat in a bag.'],
  ['Fridge', 'egg', 'In their carton on a shelf, not in the door.'],
  ['Fridge', 'spinach|lettuce', 'Put a paper towel in the bag to soak up water. Lasts days longer.'],
  ['Fridge', 'broccoli|pepper|cucumber|mushroom', 'Keep dry and wash only when you use it.'],
  ['Fridge', 'carrot', 'In a closed bag, away from apples.'],
  ['Fridge', 'lemon|lime', 'In a closed bag. They last weeks longer than on the counter.'],
  ['Fridge', 'hummus|tofu|yogurt|cheese|butter|pickle|olives', 'Close it well. Once open, use it within about a week (pickles and olives last longer).'],
  ['Fridge', 'almond milk', 'Cupboard until opened if it came from the shelf. Once open, fridge, and use within a week.'],
  ['Cupboard', 'potato', 'Somewhere dark and cool, not next to onions. No fridge needed.'],
  ['Cupboard', 'onion|garlic', 'Somewhere dry with air, not in plastic. No fridge needed.'],
  ['Cupboard', 'tomato|banana', 'On the counter. Fridge only once very ripe.'],
  ['Cupboard', 'bread|pita|tortilla', 'Freeze what you won\'t eat in 3 days. Toast or warm it straight from frozen.'],
  ['Cupboard', 'canned|chickpea|white bean', 'Any cupboard, stacked. Once open, move leftovers to a container in the fridge.'],
  ['Cupboard', 'rice|pasta|lentil|flour|oat|sugar', 'Closed bag or jar, dry.'],
];
/** { place, tip } for a food name, or null. */
export function storeTip(name) {
  const n = ` ${name.toLowerCase()} `;
  const starts = TIPS.find(([, w]) => w.split('|').some(x => n.startsWith(` ${x}`))), any = TIPS.find(([, w]) => w.split('|').some(x => n.includes(` ${x}`)));
  const hit = starts || any;
  return hit ? { place: hit[0], tip: hit[2] } : null;
}
/** Plain steps for someone who has never been shown how. */
export const GUIDES = [
  ['When you get home from the store', ['Put cold food away first: meat, eggs, almond milk, vegetables.', 'Meat goes on the bottom shelf, on a plate, so it can\'t drip on other food.', 'Won\'t cook the meat within 2 days? Put one dinner\'s worth in each zip bag, press it flat, write the date on it and freeze it.', 'Leave vegetables unwashed. Put a paper towel in the bag with spinach and lettuce.', 'Rice, pasta, cans, onions, garlic and potatoes stay out of the fridge. Keep onions away from potatoes.']],
  ['After you cook', ['Eat your plate. Split the rest right away: one dinner per container.', 'Use small, shallow containers so it cools fast. You can put it in the fridge while it is still warm.', 'Get it in the fridge within 2 hours.', 'Write the day on it with tape and a marker.', 'It keeps 3 days in the fridge. Later than that? Freeze it the same day. It stays good for 2 to 3 months.']],
  ['When you eat it later', ['Frozen? Move it to the fridge the night before.', 'Heat it until it steams all the way through, and stir halfway.', 'Only heat what you\'ll eat now.', 'Smells off, slimy, or you forgot how old it is? Throw it out.']],
  ['All you need', ['4 to 6 small containers with lids', 'A box of zip freezer bags', 'Tape and a marker']],
];
