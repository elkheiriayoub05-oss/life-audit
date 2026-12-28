// Rough Canadian prices in dollars, to guess what a shop costs. Not store prices.
// name: [price, pack size, unit, sold loose?]. Mostly Statistics Canada averages for June to October 2026.
const STATCAN = {
  'chicken': [14.03, 1000, 'g', 1], 'ground beef': [16.96, 1000, 'g', 1], 'egg': [4.78, 12, ''], 'canned tuna': [1.64, 1, 'can'], 'canned beans': [1.74, 1, 'can'], 'white beans': [1.74, 1, 'can'],
  'chickpeas': [1.74, 1, 'can'], 'canned lentils': [1.74, 1, 'can'], 'lentils': [3.6, 900, 'g'], 'canned tomatoes': [2.33, 1, 'can'], 'rice': [9.54, 2000, 'g'], 'pasta': [3.42, 500, 'g'], 'bread': [3.62, 20, 'slice'],
  'potatoes': [4.99, 1000, 'g', 1], 'sweet potatoes': [4.65, 1000, 'g', 1], 'tomatoes': [5.26, 1000, 'g', 1], 'broccoli': [2.8, 350, 'g'], 'cucumber': [1.28, 1, ''], 'lettuce': [3.19, 1, ''], 'lemon': [1.12, 1, ''], 'lime': [0.99, 1, ''],
  'peppers': [1.35, 1, ''], 'onion': [0.8, 1, ''], 'carrots': [0.4, 1, ''], 'tofu': [2.92, 350, 'g'], 'hummus': [3.74, 227, 'g'], 'almond milk': [4.38, 1890, 'ml'], 'olive oil': [11.79, 1, 'bottle'], 'frozen peas': [3.85, 750, 'g'], 'mushrooms': [2.28, 227, 'g'],
};
// No average was found for these, so they are plain guesses.
const GUESS = {
  'chicken nuggets': [13, 800, 'g'], 'hot sauce': [4, 1, 'bottle'], 'bbq sauce': [4, 1, 'bottle'], 'spicy mayo': [5.5, 1, 'bottle'], 'ketchup': [4, 1, 'bottle'],   'ground turkey': [13, 1000, 'g', 1], 'canned sardines': [2.5, 1, 'can'], 'spinach': [4, 300, 'g'], 'garlic': [1, 10, 'clove'], 'oats': [4, 1000, 'g'], 'bananas': [0.35, 1, ''], 'apples': [0.9, 1, ''], 'peanut butter': [5.5, 930, 'ml'], 'frozen berries': [6, 600, 'g'], 'pitas': [3.5, 6, ''], 'tortillas': [4, 10, ''], 'pickles': [4.5, 15, ''], 'honey': [7, 350, 'ml'], 'olives': [4, 375, 'g'], 'soy sauce': [3.5, 450, 'ml'], 'protein almond milk': [5.5, 1890, 'ml'],
  'salt': [2, 1, 'pack'], 'vinegar': [3, 1, 'bottle'], 'flour': [5, 1, 'pack'], ...Object.fromEntries(['black pepper', 'cinnamon', 'mustard', 'oregano', 'cumin', 'paprika', 'chili powder', 'chili flakes', 'curry powder', 'basil'].map(n => [n, [2.5, 1, 'pack']])),
};
export const PRICES = { ...STATCAN, ...GUESS };
/** What one adult in Canada spends on all groceries in a week: the average for men and women 31 to 50 in Canada's Food Price Report 2027. */
export const TYPICAL_WEEK = 83;
