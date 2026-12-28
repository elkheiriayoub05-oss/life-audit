// Things to tap in the welcome and the pantry.
export const FOODS = [
  ['Fridge', ['Eggs', 'Almond milk', 'Protein almond milk', 'Milk', 'Butter', 'Cheese', 'Yogurt', 'Chicken', 'Ground beef', 'Tofu']],
  ['Vegetables and fruit', ['Onions', 'Garlic', 'Potatoes', 'Carrots', 'Tomatoes', 'Peppers', 'Spinach', 'Broccoli', 'Bananas', 'Apples', 'Lemons']],
  ['Cupboard', ['Rice', 'Pasta', 'Bread', 'Flour', 'Oats', 'Canned beans', 'Canned tomatoes', 'Chickpeas', 'Lentils', 'Canned tuna', 'Canned sardines', 'Peanut butter']],
  ['Basics', ['Olive oil', 'Salt', 'Black pepper', 'Sugar', 'Soy sauce', 'Vinegar', 'Stock cubes', 'Coffee']],
  ['Freezer', ['Frozen peas', 'Frozen berries', 'Frozen fish', 'Frozen chicken']],
];
// label -> [diet words, foods to avoid]
export const DIETS = {
  'Halal': ['halal', ['pork']], 'No pork': ['', ['pork']], 'No red meat': ['', ['red meat']], 'No dairy': ['', ['dairy']], 'No gluten': ['', ['gluten']],
  'No nuts': ['', ['nuts']], 'Only canned fish': ['', ['fresh fish']], 'No fish': ['', ['fish']], 'No shellfish': ['', ['shellfish']], 'No eggs': ['', ['eggs']], 'No soy': ['', ['soy']],
};
/** A usual amount for one plate, to fill in when someone taps a food for their own meal. */
export const USUAL = {
  'egg': [3, ''], 'chicken': [200, 'g'], 'frozen chicken': [200, 'g'], 'ground beef': [150, 'g'], 'ground turkey': [150, 'g'], 'tofu': [175, 'g'], 'canned tuna': [1, 'can'], 'canned sardine': [1, 'can'], 'canned bean': [0.5, 'can'], 'white bean': [0.5, 'can'], 'chickpea': [0.5, 'can'], 'canned tomato': [0.5, 'can'], 'lentil': [75, 'g'],
  'rice': [75, 'g'], 'pasta': [100, 'g'], 'bread': [2, 'slices'], 'pita': [1, ''], 'tortilla': [2, ''], 'oat': [50, 'g'], 'potato': [250, 'g'], 'onion': [0.5, ''], 'garlic': [2, 'cloves'], 'carrot': [1, ''], 'tomato': [100, 'g'], 'pepper': [1, ''], 'spinach': [50, 'g'], 'broccoli': [150, 'g'], 'banana': [1, ''], 'apple': [1, ''], 'lemon': [0.5, ''],
  'almond milk': [250, 'ml'], 'protein almond milk': [250, 'ml'], 'cheese': [25, 'g'], 'hummus': [50, 'g'], 'peanut butter': [1, 'tbsp'], 'soy sauce': [1, 'tbsp'], 'honey': [0.5, 'tbsp'], 'frozen pea': [75, 'g'], 'frozen berry': [75, 'g'],
};
export const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
