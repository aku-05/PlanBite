-- Nutrition per serving, calculated from the Canadian Nutrient File (Health Canada) via its public API.
-- Estimates only: values are per-100 g CNF averages scaled to the recipe quantities.
-- Generated 2026-10-02 by scripts/cnf/cnf.ts - review before running.
begin;
update recipes set calories = 477, protein_g = 27.9, carbs_g = 37.7, fat_g = 22.9, sodium_mg = 555, saturated_fat_g = 8.2, trans_fat_g = 0.4 where id = 1; -- Scrambled Eggs on Toast
update recipes set calories = 314, protein_g = 11.8, carbs_g = 55.2, fat_g = 6.6, sodium_mg = 123, saturated_fat_g = 3.6, trans_fat_g = 0.2 where id = 2; -- Banana Oatmeal
update recipes set calories = 312, protein_g = 26.2, carbs_g = 43.9, fat_g = 5.8, sodium_mg = 131, saturated_fat_g = 3, trans_fat_g = 0.4 where id = 3; -- Berry Yogurt Bowl
update recipes set calories = 400, protein_g = 27.1, carbs_g = 5, fat_g = 30, sodium_mg = 448, saturated_fat_g = 13.1, trans_fat_g = 0.7 where id = 4; -- Veggie Omelette
update recipes set calories = 550, protein_g = 35.7, carbs_g = 63.7, fat_g = 15.4, sodium_mg = 1027, saturated_fat_g = 3.4, trans_fat_g = 0.2 where id = 5; -- Chicken Fried Rice
update recipes set calories = 725, protein_g = 30.9, carbs_g = 78.2, fat_g = 32.2, sodium_mg = 1341, saturated_fat_g = 14, trans_fat_g = 0.7 where id = 6; -- Black Bean Quesadilla
update recipes set calories = 118, protein_g = 2.7, carbs_g = 12.4, fat_g = 7.4, sodium_mg = 607, saturated_fat_g = 1, trans_fat_g = 0 where id = 7; -- Tomato Basil Soup
update recipes set calories = 225, protein_g = 8, carbs_g = 30.1, fat_g = 9.6, sodium_mg = 211, saturated_fat_g = 1.2, trans_fat_g = 0 where id = 8; -- Chickpea Cucumber Salad
update recipes set calories = 468, protein_g = 14.9, carbs_g = 82.6, fat_g = 8.8, sodium_mg = 620, saturated_fat_g = 1.3, trans_fat_g = 0 where id = 9; -- Tomato Garlic Pasta
update recipes set calories = 408, protein_g = 33.4, carbs_g = 7.5, fat_g = 27.4, sodium_mg = 713, saturated_fat_g = 5.6, trans_fat_g = 0 where id = 10; -- Baked Salmon with Broccoli
update recipes set calories = 643, protein_g = 33, carbs_g = 58.5, fat_g = 30, sodium_mg = 660, saturated_fat_g = 12.3, trans_fat_g = 0.9 where id = 11; -- Beef Tacos
update recipes set calories = 370, protein_g = 33.1, carbs_g = 43.2, fat_g = 7, sodium_mg = 101, saturated_fat_g = 1.3, trans_fat_g = 0 where id = 12; -- Slow Cooker Chicken and Potatoes
commit;
