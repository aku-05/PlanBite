-- =====================================================================
-- PlanBite: Ranked Recipe Recommendations (PBP-17)
-- Run this whole file once in the Supabase SQL Editor.
-- It is safe to run again: it replaces the function and skips indexes
-- that already exist.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. INDEXES (PBP-78)
-- The primary keys already index (recipe_id, ingredient_id) and
-- (recipe_id, equipment_id). These add the other direction and the
-- mealtime lookup, so the database stays fast as recipes grow.
-- ---------------------------------------------------------------------
create index if not exists idx_recipe_ingredients_ingredient
  on public.recipe_ingredients (ingredient_id);

create index if not exists idx_recipe_equipment_equipment
  on public.recipe_equipment (equipment_id);

create index if not exists idx_recipes_meal_time
  on public.recipes (meal_time_id);


-- ---------------------------------------------------------------------
-- 2. SCORING RULES (PBP-75)
--
-- The user tells us what they HAVE: ingredients, equipment, and
-- optionally a mealtime.
--
--   ingredient ratio = ingredients the user has / ingredients the recipe needs
--   equipment ratio  = equipment the user has   / equipment the recipe needs
--                      (a recipe that needs no equipment counts as 1.0)
--
--   match % = 70% ingredient ratio + 30% equipment ratio
--             (if the user gave only one of the two, that one counts 100%)
--
-- Mealtime is a hard filter: if the user picks "Dinner", only dinners.
-- If the user picked ingredients, recipes sharing none of them are left out.
--
-- Tie-breakers, in this order when two recipes have the same match %:
--   1. fewer missing ingredients
--   2. fewer missing pieces of equipment
--   3. more views (view_count)
--   4. shorter prep time
--   5. name A to Z (so the order never changes between refreshes)
-- ---------------------------------------------------------------------


-- ---------------------------------------------------------------------
-- 3. THE RANKING FUNCTION (PBP-76 ingredients, PBP-77 equipment + mealtime)
-- Call it from the website with supabase.rpc('rank_recipes', {...}).
-- Names are used (not ids) because the site's filters already work with
-- names and every name is UNIQUE in its table.
-- ---------------------------------------------------------------------
create or replace function public.rank_recipes(
  p_ingredients text[] default '{}',
  p_equipment   text[] default '{}',
  p_mealtime    text   default null
)
returns table (
  id                   bigint,
  name                 text,
  image_url            text,
  prep_minutes         integer,
  calories             integer,
  match_percent        integer,
  ingredients_total    integer,
  ingredients_matched  integer,
  missing_ingredients  text[],
  equipment_total      integer,
  equipment_matched    integer,
  missing_equipment    text[]
)
language sql
stable
set search_path = public
as $$
  with params as (
    select
      coalesce(p_ingredients, '{}') as ing_list,
      coalesce(p_equipment,   '{}') as eq_list
  ),
  weights as (
    select
      ing_list,
      eq_list,
      case when cardinality(ing_list) > 0 then 0.7 else 0 end as w_ing,
      case when cardinality(eq_list)  > 0 then 0.3 else 0 end as w_eq
    from params
  ),
  ing as (
    select
      ri.recipe_id,
      count(*)::int as total,
      count(*) filter (where i.name = any(w.ing_list))::int as matched,
      coalesce(
        array_agg(i.name order by i.name) filter (where not (i.name = any(w.ing_list))),
        '{}'
      ) as missing
    from public.recipe_ingredients ri
    join public.ingredients i on i.id = ri.ingredient_id
    cross join weights w
    group by ri.recipe_id
  ),
  eq as (
    select
      re.recipe_id,
      count(*)::int as total,
      count(*) filter (where e.name = any(w.eq_list))::int as matched,
      coalesce(
        array_agg(e.name order by e.name) filter (where not (e.name = any(w.eq_list))),
        '{}'
      ) as missing
    from public.recipe_equipment re
    join public.equipment e on e.id = re.equipment_id
    cross join weights w
    group by re.recipe_id
  ),
  scored as (
    select
      r.id,
      r.name,
      r.image_url,
      r.prep_minutes,
      r.calories,
      r.view_count,
      coalesce(ing.total, 0)   as ing_total,
      coalesce(ing.matched, 0) as ing_matched,
      coalesce(ing.missing, '{}') as ing_missing,
      coalesce(eq.total, 0)    as eq_total,
      coalesce(eq.matched, 0)  as eq_matched,
      coalesce(eq.missing, '{}') as eq_missing,
      w.w_ing,
      w.w_eq,
      case when coalesce(ing.total, 0) > 0
           then coalesce(ing.matched, 0)::numeric / ing.total else 0 end as ing_ratio,
      case when coalesce(eq.total, 0) > 0
           then coalesce(eq.matched, 0)::numeric / eq.total else 1 end   as eq_ratio
    from public.recipes r
    cross join weights w
    left join public.meal_times mt on mt.id = r.meal_time_id
    left join ing on ing.recipe_id = r.id
    left join eq  on eq.recipe_id  = r.id
    where (p_mealtime is null or mt.name = p_mealtime)
      and (w.w_ing = 0 or coalesce(ing.matched, 0) > 0)
  )
  select
    s.id,
    s.name,
    s.image_url,
    s.prep_minutes,
    s.calories,
    case when s.w_ing + s.w_eq = 0 then 0
         else round(100 * (s.w_ing * s.ing_ratio + s.w_eq * s.eq_ratio) / (s.w_ing + s.w_eq))::int
    end as match_percent,
    s.ing_total,
    s.ing_matched,
    s.ing_missing,
    s.eq_total,
    s.eq_matched,
    s.eq_missing
  from scored s
  order by
    match_percent desc,
    (s.ing_total - s.ing_matched) asc,
    (s.eq_total  - s.eq_matched)  asc,
    s.view_count desc,
    s.prep_minutes asc nulls last,
    s.name asc;
$$;

-- The site uses the public (anon) key, so allow it to call the function.
grant execute on function public.rank_recipes(text[], text[], text) to anon, authenticated;
