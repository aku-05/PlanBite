// Nutrition for 100 g of each ingredient (sodium in mg).
// gramsPerCup / gramsPerWhole turn "1 cup" or "1 banana" into grams.
// If an ingredient has no gramsPerCup or gramsPerWhole, that unit can't be calculated.

export type IngredientNutrition = {
  calories: number
  protein: number
  carbs: number
  fat: number
  sodium: number
  saturatedFat: number
  transFat: number
  gramsPerCup?: number
  gramsPerWhole?: number
}

export const ingredientNutrition: Record<string, IngredientNutrition> = {
  'Egg': { calories: 143, protein: 12.6, carbs: 0.7, fat: 9.5, sodium: 142, saturatedFat: 3.1, transFat: 0, gramsPerCup: 243, gramsPerWhole: 50 },
  'Milk': { calories: 50, protein: 3.3, carbs: 4.8, fat: 2.0, sodium: 47, saturatedFat: 1.2, transFat: 0, gramsPerCup: 258 },
  'Butter': { calories: 717, protein: 0.9, carbs: 0.1, fat: 81, sodium: 643, saturatedFat: 51, transFat: 3.3, gramsPerCup: 227 },
  'Cheddar Cheese': { calories: 403, protein: 24.9, carbs: 1.3, fat: 33.1, sodium: 653, saturatedFat: 21.1, transFat: 1.0, gramsPerCup: 113 },
  'Greek Yogurt': { calories: 73, protein: 9.9, carbs: 3.9, fat: 1.9, sodium: 34, saturatedFat: 1.2, transFat: 0, gramsPerCup: 245 },
  'Bread': { calories: 265, protein: 9, carbs: 49, fat: 3.2, sodium: 491, saturatedFat: 0.7, transFat: 0, gramsPerWhole: 30 },
  'Rice (uncooked)': { calories: 365, protein: 7.1, carbs: 80, fat: 0.7, sodium: 5, saturatedFat: 0.2, transFat: 0, gramsPerCup: 185 },
  'Pasta (dry)': { calories: 371, protein: 13, carbs: 75, fat: 1.5, sodium: 6, saturatedFat: 0.3, transFat: 0, gramsPerCup: 105 },
  'Rolled Oats': { calories: 379, protein: 13.2, carbs: 67.7, fat: 6.5, sodium: 6, saturatedFat: 1.1, transFat: 0, gramsPerCup: 81 },
  'Flour Tortilla': { calories: 310, protein: 8.3, carbs: 50.4, fat: 7.9, sodium: 740, saturatedFat: 2.4, transFat: 0, gramsPerWhole: 50 },
  'Black Beans (canned)': { calories: 91, protein: 6.0, carbs: 16.6, fat: 0.3, sodium: 237, saturatedFat: 0.1, transFat: 0, gramsPerCup: 240 },
  'Chickpeas (canned)': { calories: 139, protein: 7.0, carbs: 22.5, fat: 2.8, sodium: 245, saturatedFat: 0.3, transFat: 0, gramsPerCup: 240 },
  'Chicken Breast': { calories: 120, protein: 22.5, carbs: 0, fat: 2.6, sodium: 45, saturatedFat: 0.6, transFat: 0, gramsPerCup: 140, gramsPerWhole: 170 },
  'Ground Beef': { calories: 215, protein: 18.6, carbs: 0, fat: 15, sodium: 66, saturatedFat: 5.9, transFat: 0.8, gramsPerCup: 225 },
  'Salmon Fillet': { calories: 208, protein: 20.4, carbs: 0, fat: 13.4, sodium: 59, saturatedFat: 3.1, transFat: 0, gramsPerWhole: 150 },
  'Tomato': { calories: 18, protein: 0.9, carbs: 3.9, fat: 0.2, sodium: 5, saturatedFat: 0, transFat: 0, gramsPerCup: 180, gramsPerWhole: 120 },
  'Onion': { calories: 40, protein: 1.1, carbs: 9.3, fat: 0.1, sodium: 4, saturatedFat: 0, transFat: 0, gramsPerCup: 160, gramsPerWhole: 110 },
  'Garlic': { calories: 149, protein: 6.4, carbs: 33, fat: 0.5, sodium: 17, saturatedFat: 0.1, transFat: 0, gramsPerCup: 136, gramsPerWhole: 3 },
  'Spinach': { calories: 23, protein: 2.9, carbs: 3.6, fat: 0.4, sodium: 79, saturatedFat: 0.1, transFat: 0, gramsPerCup: 30 },
  'Bell Pepper': { calories: 26, protein: 1.0, carbs: 6.0, fat: 0.3, sodium: 4, saturatedFat: 0.1, transFat: 0, gramsPerCup: 150, gramsPerWhole: 120 },
  'Carrot': { calories: 41, protein: 0.9, carbs: 9.6, fat: 0.2, sodium: 69, saturatedFat: 0, transFat: 0, gramsPerCup: 128, gramsPerWhole: 60 },
  'Broccoli': { calories: 34, protein: 2.8, carbs: 6.6, fat: 0.4, sodium: 33, saturatedFat: 0.1, transFat: 0, gramsPerCup: 91 },
  'Potato': { calories: 77, protein: 2.0, carbs: 17.5, fat: 0.1, sodium: 6, saturatedFat: 0, transFat: 0, gramsPerCup: 150, gramsPerWhole: 170 },
  'Cucumber': { calories: 15, protein: 0.7, carbs: 3.6, fat: 0.1, sodium: 2, saturatedFat: 0, transFat: 0, gramsPerCup: 104, gramsPerWhole: 300 },
  'Banana': { calories: 89, protein: 1.1, carbs: 22.8, fat: 0.3, sodium: 1, saturatedFat: 0.1, transFat: 0, gramsPerCup: 150, gramsPerWhole: 118 },
  'Blueberries': { calories: 57, protein: 0.7, carbs: 14.5, fat: 0.3, sodium: 1, saturatedFat: 0, transFat: 0, gramsPerCup: 148 },
  'Lemon': { calories: 29, protein: 1.1, carbs: 9.3, fat: 0.3, sodium: 2, saturatedFat: 0, transFat: 0, gramsPerCup: 244, gramsPerWhole: 58 },
  'Soy Sauce': { calories: 53, protein: 8.1, carbs: 4.9, fat: 0.6, sodium: 5493, saturatedFat: 0.1, transFat: 0, gramsPerCup: 255 },
  'Tomato Sauce': { calories: 24, protein: 1.2, carbs: 5.3, fat: 0.3, sodium: 258, saturatedFat: 0, transFat: 0, gramsPerCup: 245 },
  'Honey': { calories: 304, protein: 0.3, carbs: 82.4, fat: 0, sodium: 4, saturatedFat: 0, transFat: 0, gramsPerCup: 339 },
  'Salt': { calories: 0, protein: 0, carbs: 0, fat: 0, sodium: 38758, saturatedFat: 0, transFat: 0, gramsPerCup: 288 },
  'Olive Oil': { calories: 884, protein: 0, carbs: 0, fat: 100, sodium: 2, saturatedFat: 13.8, transFat: 0, gramsPerCup: 216 },
  'Vegetable oil': { calories: 884, protein: 0, carbs: 0, fat: 100, sodium: 0, saturatedFat: 7.1, transFat: 0.4, gramsPerCup: 218 },
  'Basil': { calories: 23, protein: 3.2, carbs: 2.7, fat: 0.6, sodium: 4, saturatedFat: 0, transFat: 0, gramsPerCup: 24 },
  'Mango': { calories: 60, protein: 0.8, carbs: 15, fat: 0.4, sodium: 1, saturatedFat: 0.1, transFat: 0, gramsPerCup: 165, gramsPerWhole: 200 },
}


// Units that make sense for each ingredient. The first one is picked automatically.
export const ingredientUnits: Record<string, string[]> = {
  'Egg': ['whole', 'g'],
  'Milk': ['cup', 'ml', 'tbsp', 'tsp', 'g'],
  'Butter': ['tbsp', 'tsp', 'cup', 'g'],
  'Cheddar Cheese': ['cup', 'g'],
  'Greek Yogurt': ['cup', 'tbsp', 'tsp', 'g'],
  'Bread': ['whole', 'g'],
  'Rice (uncooked)': ['cup', 'g'],
  'Pasta (dry)': ['cup', 'g'],
  'Rolled Oats': ['cup', 'tbsp', 'g'],
  'Flour Tortilla': ['whole', 'g'],
  'Black Beans (canned)': ['cup', 'g'],
  'Chickpeas (canned)': ['cup', 'g'],
  'Chicken Breast': ['whole', 'g'],
  'Ground Beef': ['g', 'cup'],
  'Salmon Fillet': ['whole', 'g'],
  'Tomato': ['whole', 'cup', 'g'],
  'Onion': ['whole', 'cup', 'g'],
  'Garlic': ['whole', 'tsp', 'g'],
  'Spinach': ['cup', 'g'],
  'Bell Pepper': ['whole', 'cup', 'g'],
  'Carrot': ['whole', 'cup', 'g'],
  'Broccoli': ['cup', 'g'],
  'Potato': ['whole', 'cup', 'g'],
  'Cucumber': ['whole', 'cup', 'g'],
  'Banana': ['whole', 'cup', 'g'],
  'Blueberries': ['cup', 'g'],
  'Lemon': ['whole', 'tbsp', 'tsp', 'g'],
  'Soy Sauce': ['tbsp', 'tsp', 'cup', 'ml', 'g'],
  'Tomato Sauce': ['cup', 'tbsp', 'ml', 'g'],
  'Honey': ['tbsp', 'tsp', 'cup', 'g'],
  'Salt': ['tsp', 'tbsp', 'g'],
  'Olive Oil': ['tbsp', 'tsp', 'cup', 'ml', 'g'],
  'Vegetable oil': ['tbsp', 'tsp', 'cup', 'ml', 'g'],
  'Basil': ['cup', 'tbsp', 'tsp', 'g'],
  'Mango': ['whole', 'cup', 'g'],
}