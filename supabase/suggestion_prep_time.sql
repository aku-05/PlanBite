-- =====================================================================
-- PlanBite: prep time on recipe suggestions
-- Run this whole file ONCE in the Supabase SQL Editor, BEFORE deploying
-- the new SuggestRecipe.vue and AdminSuggestions.vue.
-- Safe to run again.
-- =====================================================================

begin;

-- 1. The suggestion remembers how long the recipe takes (minutes)
alter table public.recipe_suggestions
  add column if not exists prep_minutes integer
  check (prep_minutes is null or prep_minutes between 1 and 600);

-- 2. Remove every old version of submit_suggestion first.
--    (Adding a parameter with CREATE OR REPLACE would create a second
--    function next to the old one, and the website's call would then be
--    ambiguous and fail.)
do $$
declare f regprocedure;
begin
  for f in
    select p.oid::regprocedure
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'submit_suggestion'
  loop
    execute 'drop function ' || f;
  end loop;
end $$;

-- 3. Same function as before, plus p_prep_minutes
create function public.submit_suggestion(
  p_name          text,
  p_description   text,
  p_instructions  text,
  p_servings      int,
  p_meal_time_id  bigint,
  p_missing       text,
  p_ingredients   jsonb,
  p_equipment_ids bigint[],
  p_image_url     text default null,
  p_prep_minutes  int  default null
) returns bigint
language plpgsql
security definer
set search_path = public as $$
declare new_id bigint;
begin
  if coalesce(trim(p_name), '') = '' then
    raise exception 'Recipe name is required';
  end if;
  if jsonb_array_length(coalesce(p_ingredients, '[]'::jsonb)) = 0 then
    raise exception 'Choose at least one ingredient';
  end if;
  if p_prep_minutes is not null and (p_prep_minutes < 1 or p_prep_minutes > 600) then
    raise exception 'Prep time must be between 1 and 600 minutes';
  end if;

  insert into recipe_suggestions
    (name, description, instructions, servings, prep_minutes, meal_time_id, missing_ingredients, image_url)
  values
    (trim(p_name), p_description, p_instructions, p_servings, p_prep_minutes, p_meal_time_id, p_missing, p_image_url)
  returning id into new_id;

  insert into suggestion_ingredients (suggestion_id, ingredient_id, quantity, unit)
  select new_id,
         (x->>'ingredient_id')::bigint,
         (x->>'quantity')::numeric,
         x->>'unit'
  from jsonb_array_elements(p_ingredients) x;

  insert into suggestion_equipment (suggestion_id, equipment_id)
  select new_id, e
  from unnest(coalesce(p_equipment_ids, '{}'::bigint[])) e;

  return new_id;
end $$;

revoke all on function public.submit_suggestion(text, text, text, int, bigint, text, jsonb, bigint[], text, int) from public;
grant execute on function public.submit_suggestion(text, text, text, int, bigint, text, jsonb, bigint[], text, int) to anon, authenticated;

commit;

-- Tell the API about the new function right away
notify pgrst, 'reload schema';
