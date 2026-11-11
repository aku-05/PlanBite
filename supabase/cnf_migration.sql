alter table ingredients
  add column if not exists cnf_food_code    int,
  add column if not exists cnf_description  text,
  add column if not exists calories_100g    numeric,
  add column if not exists protein_100g     numeric,
  add column if not exists carbs_100g       numeric,
  add column if not exists fat_100g         numeric,
  add column if not exists sodium_100g      numeric,
  add column if not exists sat_fat_100g     numeric,
  add column if not exists trans_fat_100g   numeric,
  add column if not exists grams_per_ml     numeric,
  add column if not exists grams_per_whole  numeric;

alter table recipes add column if not exists nutrition_auto boolean not null default false;

create or replace function recompute_recipe_nutrition(p_recipe_id bigint)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_servings numeric;
  t record;
begin
  select greatest(coalesce(servings, 1), 1) into v_servings
  from recipes where id = p_recipe_id and nutrition_auto;
  if not found then return; end if;

  select
    bool_and(l.g is not null and i.calories_100g is not null) as complete,
    sum(l.g * i.calories_100g  / 100) as cal,
    sum(l.g * i.protein_100g   / 100) as pro,
    sum(l.g * i.carbs_100g     / 100) as carb,
    sum(l.g * i.fat_100g       / 100) as fat,
    sum(l.g * i.sodium_100g    / 100) as sod,
    sum(l.g * i.sat_fat_100g   / 100) as sat,
    sum(l.g * i.trans_fat_100g / 100) as trans
  into t
  from (
    select ri.ingredient_id,
      case ri.unit
        when 'g'     then ri.quantity
        when 'ml'    then ri.quantity       * i2.grams_per_ml
        when 'cup'   then ri.quantity * 250 * i2.grams_per_ml
        when 'tbsp'  then ri.quantity * 15  * i2.grams_per_ml
        when 'tsp'   then ri.quantity * 5   * i2.grams_per_ml
        when 'whole' then ri.quantity       * i2.grams_per_whole
      end as g
    from recipe_ingredients ri
    join ingredients i2 on i2.id = ri.ingredient_id
    where ri.recipe_id = p_recipe_id
  ) l
  join ingredients i on i.id = l.ingredient_id;

  -- if any ingredient lacks data, leave the recipe's current values alone
  if t.complete is not true then return; end if;

  update recipes set
    calories        = round(t.cal / v_servings),
    protein_g       = round(t.pro / v_servings, 1),
    carbs_g         = round(t.carb / v_servings, 1),
    fat_g           = round(t.fat / v_servings, 1),
    sodium_mg       = round(t.sod / v_servings),
    saturated_fat_g = round(t.sat / v_servings, 1),
    trans_fat_g     = round(t.trans / v_servings, 1)
  where id = p_recipe_id;
end $$;

-- recipe lines change -> recalc that recipe
create or replace function trg_ri_recompute() returns trigger
language plpgsql as $$
begin
  perform recompute_recipe_nutrition(case when tg_op = 'DELETE' then old.recipe_id else new.recipe_id end);
  return null;
end $$;
create trigger ri_recompute after insert or update or delete on recipe_ingredients
  for each row execute function trg_ri_recompute();

-- servings changed -> recalc
create or replace function trg_recipe_recompute() returns trigger
language plpgsql as $$
begin
  perform recompute_recipe_nutrition(new.id);
  return null;
end $$;
create trigger recipe_recompute after update of servings, nutrition_auto on recipes
  for each row execute function trg_recipe_recompute();

-- ingredient nutrient data changed -> recalc every recipe that uses it
create or replace function trg_ing_recompute() returns trigger
language plpgsql as $$
begin
  perform recompute_recipe_nutrition(recipe_id)
  from recipe_ingredients where ingredient_id = new.id;
  return null;
end $$;
create trigger ing_recompute
  after update of calories_100g, protein_100g, carbs_100g, fat_100g, sodium_100g,
                  sat_fat_100g, trans_fat_100g, grams_per_ml, grams_per_whole
  on ingredients for each row execute function trg_ing_recompute();