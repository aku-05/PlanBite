-- =====================================================================
-- PlanBite seed data (Sprint 1 starter set)
--
-- Run ONCE, on empty tables, AFTER planbite_schema.sql Section 1.
-- Save in the repo as supabase/seed.sql.
--
-- What it loads:
--   10 ingredient categories, 34 ingredients, 6 equipment items,
--   12 recipes (4 breakfast, 4 lunch, 4 dinner),
--   61 recipe_ingredients rows, 12 recipe_equipment rows.
--   (meal_times is already filled by the schema script.)
--
-- Everything is looked up BY NAME, so the generated ids do not matter.
-- If a name is misspelled the row would be silently dropped by a join,
-- so the checks at the bottom stop the whole script (nothing is saved)
-- when any count is wrong.
--
-- Nutrition columns and image_url are left empty on purpose:
--   * nutrition is filled later from the Canadian Nutrient File
--     (scripts/cnf -> supabase/nutrition_update.sql)
--   * image_url is added by the admin or by hand in Supabase Storage
--
-- Ingredient rules (important for the nutrition step):
--   * Ingredients are the RAW / AS-PURCHASED form, e.g. "Rice (uncooked)",
--     "Pasta (dry)", "Chicken Breast" = raw. Cooking changes weight but not
--     the nutrients, so raw weights give the right totals.
--   * unit 'whole' means one piece: one egg, one slice of bread, one
--     garlic clove, one tomato.
--   * A cup is the Canadian metric cup (250 ml).
-- =====================================================================

begin;

-- ---------------------------------------------------------------------
-- Reference data
-- ---------------------------------------------------------------------

insert into ingredient_categories (name) values
  ('Dairy & Eggs'),
  ('Grains & Bread'),
  ('Legumes'),
  ('Meat & Poultry'),
  ('Seafood'),
  ('Vegetables'),
  ('Fruit'),
  ('Pantry & Sauces'),
  ('Oils & Fats'),
  ('Herbs & Spices');

insert into equipment (name) values
  ('Stovetop'),
  ('Oven'),
  ('Microwave'),
  ('Toaster'),
  ('Blender'),
  ('Slow Cooker');

insert into ingredients (name, category_id)
select v.name, c.id
from (values
  ('Egg',                    'Dairy & Eggs'),
  ('Milk',                   'Dairy & Eggs'),
  ('Butter',                 'Dairy & Eggs'),
  ('Cheddar Cheese',         'Dairy & Eggs'),
  ('Greek Yogurt',           'Dairy & Eggs'),
  ('Bread',                  'Grains & Bread'),
  ('Rice (uncooked)',        'Grains & Bread'),
  ('Pasta (dry)',            'Grains & Bread'),
  ('Rolled Oats',            'Grains & Bread'),
  ('Flour Tortilla',         'Grains & Bread'),
  ('Black Beans (canned)',   'Legumes'),
  ('Chickpeas (canned)',     'Legumes'),
  ('Chicken Breast',         'Meat & Poultry'),
  ('Ground Beef',            'Meat & Poultry'),
  ('Salmon Fillet',          'Seafood'),
  ('Tomato',                 'Vegetables'),
  ('Onion',                  'Vegetables'),
  ('Garlic',                 'Vegetables'),
  ('Spinach',                'Vegetables'),
  ('Bell Pepper',            'Vegetables'),
  ('Carrot',                 'Vegetables'),
  ('Broccoli',               'Vegetables'),
  ('Potato',                 'Vegetables'),
  ('Cucumber',               'Vegetables'),
  ('Banana',                 'Fruit'),
  ('Blueberries',            'Fruit'),
  ('Lemon',                  'Fruit'),
  ('Soy Sauce',              'Pantry & Sauces'),
  ('Tomato Sauce',           'Pantry & Sauces'),
  ('Honey',                  'Pantry & Sauces'),
  ('Salt',                   'Pantry & Sauces'),
  ('Olive Oil',              'Oils & Fats'),
  ('Vegetable Oil',          'Oils & Fats'),
  ('Basil',                  'Herbs & Spices')
) as v(name, category)
join ingredient_categories c on c.name = v.category;

-- ---------------------------------------------------------------------
-- Recipes
-- ---------------------------------------------------------------------

insert into recipes (name, description, instructions, servings, prep_minutes, meal_time_id)
select v.name, v.description, v.instructions, v.servings, v.prep_minutes, m.id
from (values
  -- BREAKFAST
  ('Scrambled Eggs on Toast',
   'Soft scrambled eggs on buttered toast.',
   E'1. Whisk the eggs with the milk.\n2. Toast the bread.\n3. Melt the butter in a pan over medium-low heat, add the eggs and stir gently until just set.\n4. Serve the eggs on the toast.',
   1, 10, 'Breakfast'),

  ('Banana Oatmeal',
   'Creamy microwave oatmeal topped with banana and honey.',
   E'1. Combine the oats and milk in a microwave-safe bowl.\n2. Microwave for 2 to 3 minutes, stirring halfway.\n3. Slice the banana on top and drizzle with honey.',
   1, 8, 'Breakfast'),

  ('Berry Yogurt Bowl',
   'No-cook breakfast bowl with yogurt, blueberries and oats.',
   E'1. Spoon the yogurt into a bowl.\n2. Top with the blueberries and oats.\n3. Drizzle with honey and serve.',
   1, 5, 'Breakfast'),

  ('Veggie Omelette',
   'Fluffy omelette with spinach, bell pepper and cheddar.',
   E'1. Beat the eggs. Chop the bell pepper and spinach.\n2. Melt the butter in a pan over medium heat and soften the pepper for 2 minutes.\n3. Pour in the eggs, then add the spinach and cheese.\n4. Fold the omelette when set and serve.',
   1, 12, 'Breakfast'),

  -- LUNCH
  ('Chicken Fried Rice',
   'Classic fried rice with chicken, egg and vegetables.',
   E'1. Cook the rice according to the package, then let it cool.\n2. Dice the chicken, carrot and onion.\n3. Heat the oil in a pan and cook the chicken until done.\n4. Add the vegetables, push everything aside and scramble the eggs.\n5. Stir in the rice and soy sauce and cook for 3 minutes.',
   2, 30, 'Lunch'),

  ('Black Bean Quesadilla',
   'Crispy tortilla filled with black beans, pepper and cheese.',
   E'1. Mash the black beans lightly and mix with diced bell pepper.\n2. Spread over one tortilla, add the cheese and top with the second tortilla.\n3. Heat the oil in a pan and cook 2 to 3 minutes per side until golden.\n4. Cut into wedges.',
   1, 15, 'Lunch'),

  ('Tomato Basil Soup',
   'Smooth tomato soup finished with fresh basil.',
   E'1. Chop the tomatoes, onion and garlic.\n2. Heat the oil in a pot and cook the onion and garlic until soft.\n3. Add the tomatoes and salt, cover and simmer for 20 minutes.\n4. Add the basil and blend until smooth.',
   2, 35, 'Lunch'),

  ('Chickpea Cucumber Salad',
   'Fresh no-cook salad with chickpeas, cucumber and tomato.',
   E'1. Drain and rinse the chickpeas.\n2. Dice the cucumber and tomatoes.\n3. Toss everything with the olive oil and the juice of the lemon half.',
   2, 10, 'Lunch'),

  -- DINNER
  ('Tomato Garlic Pasta',
   'Simple pasta in a garlicky tomato sauce.',
   E'1. Cook the pasta in salted water until al dente.\n2. Heat the oil and cook the minced garlic for 1 minute.\n3. Add the tomato sauce and simmer for 10 minutes.\n4. Toss with the pasta and fresh basil.',
   2, 25, 'Dinner'),

  ('Baked Salmon with Broccoli',
   'Sheet-pan salmon and broccoli with lemon.',
   E'1. Heat the oven to 200 C (400 F).\n2. Place the salmon and broccoli florets on a baking tray.\n3. Drizzle with oil, sprinkle with salt and add lemon juice.\n4. Bake for 15 to 18 minutes.',
   2, 25, 'Dinner'),

  ('Beef Tacos',
   'Seasoned ground beef tacos with tomato and cheddar.',
   E'1. Brown the beef with the diced onion in a pan and drain any fat.\n2. Warm the tortillas.\n3. Fill with the beef, diced tomato and cheese.',
   3, 25, 'Dinner'),

  ('Slow Cooker Chicken and Potatoes',
   'Hands-off chicken with potatoes and carrots.',
   E'1. Cut the potatoes, carrots and onion into chunks and place in the slow cooker.\n2. Add the garlic and chicken and drizzle with oil.\n3. Cook on low for 6 to 8 hours.\n4. Shred or slice the chicken and serve with the vegetables.',
   4, 20, 'Dinner')
) as v(name, description, instructions, servings, prep_minutes, meal_time)
join meal_times m on m.name = v.meal_time;

-- ---------------------------------------------------------------------
-- Recipe ingredients (recipe, ingredient, quantity, unit)
-- units: g, ml, cup, tbsp, tsp, whole
-- ---------------------------------------------------------------------

insert into recipe_ingredients (recipe_id, ingredient_id, quantity, unit)
select r.id, i.id, v.quantity, v.unit
from (values
  -- Scrambled Eggs on Toast
  ('Scrambled Eggs on Toast', 'Egg',               3,    'whole'),
  ('Scrambled Eggs on Toast', 'Bread',             2,    'whole'),
  ('Scrambled Eggs on Toast', 'Butter',            1,    'tsp'),
  ('Scrambled Eggs on Toast', 'Milk',              2,    'tbsp'),
  -- Banana Oatmeal
  ('Banana Oatmeal', 'Rolled Oats',                0.5,  'cup'),
  ('Banana Oatmeal', 'Milk',                       1,    'cup'),
  ('Banana Oatmeal', 'Banana',                     1,    'whole'),
  ('Banana Oatmeal', 'Honey',                      1,    'tsp'),
  -- Berry Yogurt Bowl
  ('Berry Yogurt Bowl', 'Greek Yogurt',            1,    'cup'),
  ('Berry Yogurt Bowl', 'Blueberries',             0.5,  'cup'),
  ('Berry Yogurt Bowl', 'Rolled Oats',             0.25, 'cup'),
  ('Berry Yogurt Bowl', 'Honey',                   1,    'tbsp'),
  -- Veggie Omelette
  ('Veggie Omelette', 'Egg',                       3,    'whole'),
  ('Veggie Omelette', 'Spinach',                   1,    'cup'),
  ('Veggie Omelette', 'Bell Pepper',               0.5,  'whole'),
  ('Veggie Omelette', 'Cheddar Cheese',            0.25, 'cup'),
  ('Veggie Omelette', 'Butter',                    1,    'tsp'),
  -- Chicken Fried Rice
  ('Chicken Fried Rice', 'Chicken Breast',         200,  'g'),
  ('Chicken Fried Rice', 'Rice (uncooked)',        0.75, 'cup'),
  ('Chicken Fried Rice', 'Egg',                    2,    'whole'),
  ('Chicken Fried Rice', 'Carrot',                 1,    'whole'),
  ('Chicken Fried Rice', 'Onion',                  0.5,  'whole'),
  ('Chicken Fried Rice', 'Soy Sauce',              2,    'tbsp'),
  ('Chicken Fried Rice', 'Vegetable Oil',          1,    'tbsp'),
  -- Black Bean Quesadilla
  ('Black Bean Quesadilla', 'Flour Tortilla',      2,    'whole'),
  ('Black Bean Quesadilla', 'Black Beans (canned)',0.5,  'cup'),
  ('Black Bean Quesadilla', 'Cheddar Cheese',      0.5,  'cup'),
  ('Black Bean Quesadilla', 'Bell Pepper',         0.5,  'whole'),
  ('Black Bean Quesadilla', 'Olive Oil',           1,    'tsp'),
  -- Tomato Basil Soup
  ('Tomato Basil Soup', 'Tomato',                  4,    'whole'),
  ('Tomato Basil Soup', 'Onion',                   1,    'whole'),
  ('Tomato Basil Soup', 'Garlic',                  2,    'whole'),
  ('Tomato Basil Soup', 'Olive Oil',               1,    'tbsp'),
  ('Tomato Basil Soup', 'Basil',                   0.25, 'cup'),
  ('Tomato Basil Soup', 'Salt',                    0.5,  'tsp'),
  -- Chickpea Cucumber Salad
  ('Chickpea Cucumber Salad', 'Chickpeas (canned)',1,    'cup'),
  ('Chickpea Cucumber Salad', 'Cucumber',          1,    'whole'),
  ('Chickpea Cucumber Salad', 'Tomato',            2,    'whole'),
  ('Chickpea Cucumber Salad', 'Lemon',             0.5,  'whole'),
  ('Chickpea Cucumber Salad', 'Olive Oil',         1,    'tbsp'),
  -- Tomato Garlic Pasta
  ('Tomato Garlic Pasta', 'Pasta (dry)',           200,  'g'),
  ('Tomato Garlic Pasta', 'Tomato Sauce',          1,    'cup'),
  ('Tomato Garlic Pasta', 'Garlic',                2,    'whole'),
  ('Tomato Garlic Pasta', 'Olive Oil',             1,    'tbsp'),
  ('Tomato Garlic Pasta', 'Basil',                 0.25, 'cup'),
  -- Baked Salmon with Broccoli
  ('Baked Salmon with Broccoli', 'Salmon Fillet',  300,  'g'),
  ('Baked Salmon with Broccoli', 'Broccoli',       2,    'cup'),
  ('Baked Salmon with Broccoli', 'Lemon',          0.5,  'whole'),
  ('Baked Salmon with Broccoli', 'Olive Oil',      1,    'tbsp'),
  ('Baked Salmon with Broccoli', 'Salt',           0.5,  'tsp'),
  -- Beef Tacos
  ('Beef Tacos', 'Ground Beef',                    300,  'g'),
  ('Beef Tacos', 'Flour Tortilla',                 6,    'whole'),
  ('Beef Tacos', 'Tomato',                         2,    'whole'),
  ('Beef Tacos', 'Cheddar Cheese',                 0.5,  'cup'),
  ('Beef Tacos', 'Onion',                          0.5,  'whole'),
  -- Slow Cooker Chicken and Potatoes
  ('Slow Cooker Chicken and Potatoes', 'Chicken Breast', 500, 'g'),
  ('Slow Cooker Chicken and Potatoes', 'Potato',   4,    'whole'),
  ('Slow Cooker Chicken and Potatoes', 'Carrot',   3,    'whole'),
  ('Slow Cooker Chicken and Potatoes', 'Onion',    1,    'whole'),
  ('Slow Cooker Chicken and Potatoes', 'Garlic',   3,    'whole'),
  ('Slow Cooker Chicken and Potatoes', 'Olive Oil',1,    'tbsp')
) as v(recipe, ingredient, quantity, unit)
join recipes r     on r.name = v.recipe
join ingredients i on i.name = v.ingredient;

-- ---------------------------------------------------------------------
-- Recipe equipment
-- (Berry Yogurt Bowl and Chickpea Cucumber Salad need none on purpose:
--  good test cases for the Sprint 2 equipment filter.)
-- ---------------------------------------------------------------------

insert into recipe_equipment (recipe_id, equipment_id)
select r.id, e.id
from (values
  ('Scrambled Eggs on Toast',          'Stovetop'),
  ('Scrambled Eggs on Toast',          'Toaster'),
  ('Banana Oatmeal',                   'Microwave'),
  ('Veggie Omelette',                  'Stovetop'),
  ('Chicken Fried Rice',               'Stovetop'),
  ('Black Bean Quesadilla',            'Stovetop'),
  ('Tomato Basil Soup',                'Stovetop'),
  ('Tomato Basil Soup',                'Blender'),
  ('Tomato Garlic Pasta',              'Stovetop'),
  ('Baked Salmon with Broccoli',       'Oven'),
  ('Beef Tacos',                       'Stovetop'),
  ('Slow Cooker Chicken and Potatoes', 'Slow Cooker')
) as v(recipe, equipment)
join recipes r   on r.name = v.recipe
join equipment e on e.name = v.equipment;

-- ---------------------------------------------------------------------
-- Safety check: if any count is wrong (typo in a name, tables not empty),
-- this raises an error and the whole script is rolled back.
-- ---------------------------------------------------------------------

do $$
begin
  if (select count(*) from ingredient_categories) <> 10 then
    raise exception 'Expected 10 ingredient categories';
  end if;
  if (select count(*) from ingredients) <> 34 then
    raise exception 'Expected 34 ingredients - check category spelling';
  end if;
  if (select count(*) from equipment) <> 6 then
    raise exception 'Expected 6 equipment rows';
  end if;
  if (select count(*) from recipes) <> 12 then
    raise exception 'Expected 12 recipes - check meal time spelling (Breakfast/Lunch/Dinner)';
  end if;
  if (select count(*) from recipe_ingredients) <> 61 then
    raise exception 'Expected 61 recipe_ingredients rows - check recipe/ingredient spelling';
  end if;
  if (select count(*) from recipe_equipment) <> 12 then
    raise exception 'Expected 12 recipe_equipment rows - check recipe/equipment spelling';
  end if;
end $$;

commit;
