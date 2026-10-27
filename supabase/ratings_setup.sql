-- PlanBite: anonymous recipe ratings
-- Run once in the Supabase SQL editor.

-- 1. Remember WHICH browser sent a rating (a random id made by the app, no account needed)
alter table public.ratings add column if not exists client_id uuid;

-- One rating per browser per recipe. Old rows without a client_id are ignored by this index.
create unique index if not exists ratings_recipe_client_uniq
  on public.ratings (recipe_id, client_id);

-- 2. Nobody can read or write the table directly. The app only uses the two functions below.
alter table public.ratings enable row level security;

-- 3. Save a rating (a second call from the same browser CHANGES its rating, it does not add a new one)
create or replace function public.submit_rating(
  p_recipe_id bigint,
  p_stars integer,
  p_client_id uuid
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_client_id is null then
    raise exception 'client id is required';
  end if;
  if p_stars is null or p_stars < 1 or p_stars > 5 then
    raise exception 'stars must be between 1 and 5';
  end if;

  insert into public.ratings (recipe_id, stars, client_id)
  values (p_recipe_id, p_stars, p_client_id)
  on conflict (recipe_id, client_id)
  do update set stars = excluded.stars, created_at = now();
end;
$$;

-- 4. Average + number of ratings for every rated recipe
create or replace function public.recipe_rating_stats()
returns table (recipe_id bigint, average numeric, rating_count integer)
language sql
stable
security definer
set search_path = public
as $$
  select r.recipe_id, round(avg(r.stars)::numeric, 1), count(*)::integer
  from public.ratings r
  group by r.recipe_id;
$$;

-- 5. Let the website (anonymous visitors) call them
revoke all on function public.submit_rating(bigint, integer, uuid) from public;
revoke all on function public.recipe_rating_stats() from public;
grant execute on function public.submit_rating(bigint, integer, uuid) to anon, authenticated;
grant execute on function public.recipe_rating_stats() to anon, authenticated;