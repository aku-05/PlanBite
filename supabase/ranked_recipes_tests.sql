-- =====================================================================
-- PlanBite: tests for rank_recipes (PBP-83) and speed check (PBP-84)
-- Run each PART separately in the Supabase SQL Editor (select the part,
-- press Run). The Editor only shows the result of the last statement, so
-- one part at a time keeps the results visible.
-- All test rows are named "TEST ..." or "PERF ..." so they never mix
-- with real recipes, and PART 3 / PART 5 remove them again.
-- =====================================================================


-- =====================================================================
-- PART 1: create the test data
-- =====================================================================
insert into public.meal_times (name) values ('TEST Breakfast'), ('TEST Dinner');

insert into public.ingredients (name) values
  ('TEST Egg'), ('TEST Milk'), ('TEST Flour'), ('TEST Tomato'),
  ('TEST Cheese'), ('TEST Pasta'), ('TEST Sugar'), ('TEST Salt');

insert into public.equipment (name) values
  ('TEST Pan'), ('TEST Oven'), ('TEST Blender');

insert into public.recipes (name, prep_minutes, view_count, meal_time_id)
select v.name, 20, v.views, mt.id
from (values
  ('TEST Exact',        5,   'TEST Breakfast'),
  ('TEST Partial',      0,   'TEST Dinner'),
  ('TEST No match',     0,   'TEST Dinner'),
  ('TEST No equipment', 10,  'TEST Breakfast'),
  ('TEST Fewer missing',0,   'TEST Dinner'),
  ('TEST More missing', 100, 'TEST Dinner')
) as v(name, views, mealtime)
join public.meal_times mt on mt.name = v.mealtime;

insert into public.recipe_ingredients (recipe_id, ingredient_id, quantity, unit)
select r.id, i.id, 1, 'whole'
from (values
  ('TEST Exact', 'TEST Egg'), ('TEST Exact', 'TEST Milk'), ('TEST Exact', 'TEST Flour'),
  ('TEST Partial', 'TEST Egg'), ('TEST Partial', 'TEST Milk'),
  ('TEST Partial', 'TEST Tomato'), ('TEST Partial', 'TEST Cheese'),
  ('TEST No match', 'TEST Pasta'), ('TEST No match', 'TEST Tomato'),
  ('TEST No equipment', 'TEST Egg'), ('TEST No equipment', 'TEST Flour'),
  ('TEST Fewer missing', 'TEST Egg'), ('TEST Fewer missing', 'TEST Sugar'),
  ('TEST More missing', 'TEST Egg'), ('TEST More missing', 'TEST Milk'),
  ('TEST More missing', 'TEST Sugar'), ('TEST More missing', 'TEST Salt')
) as v(recipe, ingredient)
join public.recipes r on r.name = v.recipe
join public.ingredients i on i.name = v.ingredient;

insert into public.recipe_equipment (recipe_id, equipment_id)
select r.id, e.id
from (values
  ('TEST Exact', 'TEST Pan'),
  ('TEST Partial', 'TEST Pan'), ('TEST Partial', 'TEST Oven'),
  ('TEST No match', 'TEST Blender'),
  ('TEST Fewer missing', 'TEST Pan'),
  ('TEST More missing', 'TEST Pan')
) as v(recipe, equipment)
join public.recipes r on r.name = v.recipe
join public.equipment e on e.name = v.equipment;
-- "TEST No equipment" needs no equipment on purpose.


-- =====================================================================
-- PART 2: run the checks. Every row of the result should say PASS.
-- The user "has" Egg, Milk, Flour and a Pan.
-- =====================================================================
with
ing as (select array['TEST Egg','TEST Milk','TEST Flour'] as a),
eq  as (select array['TEST Pan'] as a),
r1 as (select * from public.rank_recipes((select a from ing), (select a from eq), null)),
r2 as (select * from public.rank_recipes((select a from ing), (select a from eq), 'TEST Dinner')),
r3 as (select * from public.rank_recipes('{}', array['TEST Blender'], null)),
r4 as (select * from public.rank_recipes()),
r5 as (select * from public.rank_recipes(null, null, null)),
checks as (
  select 1 as n, 'Exact match = 100%' as test, '100' as expected,
         (select match_percent::text from r1 where name = 'TEST Exact') as actual
  union all
  select 2, 'Partial match = 50% (2 of 4 ingredients, 1 of 2 equipment)', '50',
         (select match_percent::text from r1 where name = 'TEST Partial')
  union all
  select 3, 'Partial match lists the missing ingredients', 'TEST Cheese, TEST Tomato',
         (select array_to_string(missing_ingredients, ', ') from r1 where name = 'TEST Partial')
  union all
  select 4, 'Partial match lists the missing equipment', 'TEST Oven',
         (select array_to_string(missing_equipment, ', ') from r1 where name = 'TEST Partial')
  union all
  select 5, 'No shared ingredient = not shown', '0',
         (select count(*)::text from r1 where name = 'TEST No match')
  union all
  select 6, 'Recipe with no equipment needed counts as fully cookable', '100',
         (select match_percent::text from r1 where name = 'TEST No equipment')
  union all
  select 7, 'Order: same % -> more views first; same % -> fewer missing first',
         'TEST No equipment > TEST Exact > TEST Fewer missing > TEST More missing > TEST Partial',
         (select string_agg(name, ' > ' order by rn)
            from (select name, row_number() over () as rn from r1) x
           where name like 'TEST %')
  union all
  select 8, 'Mealtime is a hard filter (Dinner only)',
         'TEST Fewer missing > TEST More missing > TEST Partial',
         (select string_agg(name, ' > ' order by rn)
            from (select name, row_number() over () as rn from r2) x
           where name like 'TEST %')
  union all
  select 9, 'Equipment only (Blender): the 100% recipes come first',
         'TEST No equipment > TEST No match',
         (select string_agg(name, ' > ' order by rn)
            from (select name, match_percent, row_number() over () as rn from r3) x
           where name like 'TEST %' and match_percent = 100)
  union all
  select 10, 'No filters: all test recipes listed, all at 0%', '6 recipes, 0 with a score',
         (select count(*) filter (where name like 'TEST %')::text || ' recipes, '
              || count(*) filter (where name like 'TEST %' and match_percent <> 0)::text
              || ' with a score' from r4)
  union all
  select 11, 'NULL inputs do not crash', '6',
         (select count(*) filter (where name like 'TEST %')::text from r5)
)
select n, test, expected, actual,
       case when expected = actual then 'PASS' else 'FAIL' end as result
from checks
order by n;


-- =====================================================================
-- PART 3: remove the test data
-- =====================================================================
delete from public.recipe_ingredients where recipe_id in (select id from public.recipes where name like 'TEST %');
delete from public.recipe_equipment   where recipe_id in (select id from public.recipes where name like 'TEST %');
delete from public.recipes      where name like 'TEST %';
delete from public.ingredients  where name like 'TEST %';
delete from public.equipment    where name like 'TEST %';
delete from public.meal_times   where name like 'TEST %';


-- =====================================================================
-- PART 4: speed check against the 10-second target.
-- Creates 2000 fake recipes (8 ingredients and 2 equipment each), then
-- times a typical search. Look at "Execution Time" at the bottom of the
-- result; it should be far below 10 seconds (10000 ms).
-- =====================================================================
insert into public.ingredients (name) select 'PERF ingredient ' || g from generate_series(1, 80) g;
insert into public.equipment   (name) select 'PERF equipment '  || g from generate_series(1, 10) g;
insert into public.recipes (name, prep_minutes)
select 'PERF recipe ' || g, 10 + g % 50 from generate_series(1, 2000) g;

insert into public.recipe_ingredients (recipe_id, ingredient_id, quantity, unit)
select r.id, i.id, 1, 'whole'
from public.recipes r
join lateral (
  select id from public.ingredients where name like 'PERF ingredient %'
  order by random() limit 8
) i on true
where r.name like 'PERF recipe %';

insert into public.recipe_equipment (recipe_id, equipment_id)
select r.id, e.id
from public.recipes r
join lateral (
  select id from public.equipment where name like 'PERF equipment %'
  order by random() limit 2
) e on true
where r.name like 'PERF recipe %';

analyze public.recipe_ingredients;
analyze public.recipe_equipment;

explain analyze
select * from public.rank_recipes(
  array['PERF ingredient 1','PERF ingredient 2','PERF ingredient 3','PERF ingredient 4','PERF ingredient 5'],
  array['PERF equipment 1','PERF equipment 2'],
  null
);


-- =====================================================================
-- PART 5: remove the speed-test data
-- =====================================================================
delete from public.recipe_ingredients where recipe_id in (select id from public.recipes where name like 'PERF %');
delete from public.recipe_equipment   where recipe_id in (select id from public.recipes where name like 'PERF %');
delete from public.recipes     where name like 'PERF %';
delete from public.ingredients where name like 'PERF %';
delete from public.equipment   where name like 'PERF %';
