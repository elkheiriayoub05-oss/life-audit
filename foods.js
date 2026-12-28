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
export const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
