-- =====================================================================
-- PlanBite: admin analytics (Overview page)
-- Run once in the Supabase SQL editor. Safe to run again.
--
-- What this file creates:
--   1. search_events   - one row per search someone made on the site (anonymous)
--   2. recipe_events   - one row each time a recipe is opened ("view") or
--                        added with the + button ("select")
--   3. log_search()        - the site calls this to save a search
--   4. log_recipe_event()  - the site calls this to save a view / select
--                            (a "view" also raises recipes.view_count by 1)
--   5. admin_overview()    - ONE call that returns every number the admin
--                            Overview page shows, as JSON. Admins only.
-- =====================================================================


-- ---------------------------------------------------------------------
-- 1. TABLES
-- Nobody can read or write them directly (RLS on, no policies).
-- The site writes through the two log_* functions, the admin reads
-- through admin_overview(). No names, emails or IP addresses are stored.
-- ---------------------------------------------------------------------
create table if not exists public.search_events (
  id            bigint generated always as identity primary key,
  created_at    timestamptz not null default now(),
  query         text,                              -- text typed in the search bar
  ingredients   text[] not null default '{}',      -- ingredients picked in "Build your match"
  equipment     text[] not null default '{}',
  mealtime      text,
  result_count  integer not null default 0         -- 0 = the visitor found nothing
);

create table if not exists public.recipe_events (
  id          bigint generated always as identity primary key,
  created_at  timestamptz not null default now(),
  recipe_id   bigint not null references public.recipes(id) on delete cascade,
  event_type  text not null check (event_type in ('view', 'select'))
);

create index if not exists search_events_created_idx on public.search_events (created_at);
create index if not exists recipe_events_created_idx on public.recipe_events (created_at);
create index if not exists recipe_events_recipe_idx  on public.recipe_events (recipe_id, event_type);

alter table public.search_events enable row level security;
alter table public.recipe_events enable row level security;


-- ---------------------------------------------------------------------
-- 2. LOGGING FUNCTIONS (called by the public site)
-- ---------------------------------------------------------------------
create or replace function public.log_search(
  p_query         text,
  p_ingredients   text[],
  p_equipment     text[],
  p_mealtime      text,
  p_result_count  integer
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_query text := nullif(left(btrim(coalesce(p_query, '')), 100), '');
  v_ing   text[] := coalesce(p_ingredients, '{}');
  v_eq    text[] := coalesce(p_equipment, '{}');
begin
  -- keep the table clean: ignore empty searches and absurdly long lists
  if v_query is null and cardinality(v_ing) = 0 and cardinality(v_eq) = 0 and p_mealtime is null then
    return;
  end if;
  if cardinality(v_ing) > 40 or cardinality(v_eq) > 20 then
    return;
  end if;

  insert into public.search_events (query, ingredients, equipment, mealtime, result_count)
  values (
    v_query,
    -- sorted, so "milk + eggs" and "eggs + milk" count as the same search
    (select coalesce(array_agg(left(x, 60) order by x), '{}') from unnest(v_ing) x),
    (select coalesce(array_agg(left(x, 60) order by x), '{}') from unnest(v_eq) x),
    left(p_mealtime, 60),
    greatest(coalesce(p_result_count, 0), 0)
  );
end;
$$;

create or replace function public.log_recipe_event(p_recipe_id bigint, p_event_type text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_event_type not in ('view', 'select') then
    raise exception 'event type must be view or select';
  end if;
  if not exists (select 1 from public.recipes where id = p_recipe_id) then
    return;
  end if;

  insert into public.recipe_events (recipe_id, event_type) values (p_recipe_id, p_event_type);

  -- keep the old counter alive: the ranking tie-breaker (rank_recipes) uses view_count
  if p_event_type = 'view' then
    update public.recipes set view_count = view_count + 1 where id = p_recipe_id;
  end if;
end;
$$;

revoke all on function public.log_search(text, text[], text[], text, integer) from public;
revoke all on function public.log_recipe_event(bigint, text) from public;
grant execute on function public.log_search(text, text[], text[], text, integer) to anon, authenticated;
grant execute on function public.log_recipe_event(bigint, text) to anon, authenticated;


-- ---------------------------------------------------------------------
-- 3. THE OVERVIEW FUNCTION (admins only)
--   p_days         how many days the "period" covers (7, 30, 90 ...)
--   p_tz           the admin's time zone, so "today" is the admin's today
--   p_min_ratings  a recipe needs this many ratings to appear in the
--                  top rated / low rated lists (raise it when you have more data)
-- Trends compare the period with the period right before it.
-- ---------------------------------------------------------------------
create or replace function public.admin_overview(
  p_days         integer default 30,
  p_tz           text    default 'UTC',
  p_min_ratings  integer default 1
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_tz          text := case when exists (select 1 from pg_timezone_names where name = p_tz) then p_tz else 'UTC' end;
  v_days        integer := greatest(1, least(coalesce(p_days, 30), 365));
  v_today       date := (now() at time zone v_tz)::date;
  v_start       timestamptz := ((v_today - (v_days - 1))::timestamp) at time zone v_tz;
  v_prev_start  timestamptz := ((v_today - (v_days - 1) - v_days)::timestamp) at time zone v_tz;
  v_min         integer := greatest(1, coalesce(p_min_ratings, 1));
  v_result      jsonb;
begin
  if not is_admin() then
    raise exception 'admin only' using errcode = '42501';
  end if;

  with
  -- one row per recipe: name, all-time views, average rating
  rs as (
    select r.id, r.name, r.view_count as views,
           ra.avg_rating, coalesce(ra.rating_count, 0) as rating_count
    from recipes r
    left join (
      select recipe_id, round(avg(stars)::numeric, 1) as avg_rating, count(*)::integer as rating_count
      from ratings group by recipe_id
    ) ra on ra.recipe_id = r.id
  ),
  -- ONE pass over each big table for all the headline numbers (this period + the one before)
  ev as (
    select count(*) filter (where event_type = 'view'   and created_at >= v_start) as views,
           count(*) filter (where event_type = 'view'   and created_at <  v_start) as views_prev,
           count(*) filter (where event_type = 'select' and created_at >= v_start) as selects,
           count(*) filter (where event_type = 'select' and created_at <  v_start) as selects_prev
    from recipe_events where created_at >= v_prev_start
  ),
  se as (
    select count(*) filter (where created_at >= v_start)                          as total,
           count(*) filter (where created_at >= v_start and result_count = 0)     as zero,
           count(*) filter (where created_at <  v_start)                          as prev
    from search_events where created_at >= v_prev_start
  ),
  -- recipes with missing information (issues) or no audience yet (engagement)
  na as (
    select * from (
      select r.id, r.name,
        array_remove(array[
          case when r.image_url is null or btrim(r.image_url) = '' then 'No photo' end,
          case when r.calories is null or r.protein_g is null or r.carbs_g is null or r.fat_g is null
                    or r.sodium_mg is null then 'Missing nutrition' end,
          case when r.instructions is null or btrim(r.instructions) = '' then 'No method' end,
          case when not exists (select 1 from recipe_ingredients ri where ri.recipe_id = r.id)
                    then 'No ingredients linked' end
        ], null) as issues,
        array_remove(array[
          case when rs.rating_count = 0 then 'Not rated yet' end,
          case when r.view_count = 0 then 'Never viewed' end
        ], null) as engagement
      from recipes r join rs on rs.id = r.id
    ) x
    where cardinality(x.issues) > 0 or cardinality(x.engagement) > 0
  ),
  -- the last v_days days, one row per day
  days as (
    select (v_today - (v_days - 1) + i) as d from generate_series(0, v_days - 1) as i
  )
  select jsonb_build_object(

    'period_days', v_days,

    -- ---------------- KPI cards (+ previous period for the trend arrows) ----------------
    'kpis', jsonb_build_object(
      'total_recipes',       (select count(*) from recipes),
      'recipes_added',       (select count(*) from recipes where created_at >= v_start),
      'views',               (select views from ev),
      'views_prev',          (select views_prev from ev),
      'selects',             (select selects from ev),
      'selects_prev',        (select selects_prev from ev),
      'searches',            (select total from se),
      'searches_prev',       (select prev from se),
      'ratings',             (select count(*) from ratings where created_at >= v_start),
      'ratings_prev',        (select count(*) from ratings where created_at >= v_prev_start and created_at < v_start),
      'ratings_total',       (select count(*) from ratings),
      'avg_rating',          (select round(avg(stars)::numeric, 2) from ratings),
      'raters',              (select count(distinct client_id) from ratings),
      'pending_suggestions', (select count(*) from recipe_suggestions where status = 'pending'),
      'suggestions',         (select count(*) from recipe_suggestions where submitted_at >= v_start),
      'suggestions_prev',    (select count(*) from recipe_suggestions where submitted_at >= v_prev_start and submitted_at < v_start)
    ),

    -- ---------------- activity per day (line chart) ----------------
    'activity', (
      select coalesce(jsonb_agg(jsonb_build_object(
               'day', to_char(days.d, 'YYYY-MM-DD'),
               'views',    coalesce(v.n, 0),
               'searches', coalesce(s.n, 0),
               'ratings',  coalesce(r.n, 0)
             ) order by days.d), '[]'::jsonb)
      from days
      left join (select (created_at at time zone v_tz)::date as d, count(*) as n
                 from recipe_events where event_type = 'view' and created_at >= v_start group by 1) v on v.d = days.d
      left join (select (created_at at time zone v_tz)::date as d, count(*) as n
                 from search_events where created_at >= v_start group by 1) s on s.d = days.d
      left join (select (created_at at time zone v_tz)::date as d, count(*) as n
                 from ratings where created_at >= v_start group by 1) r on r.d = days.d
    ),

    -- ---------------- ratings ----------------
    'star_distribution', (
      select jsonb_agg(jsonb_build_object('stars', s.stars, 'count', coalesce(c.n, 0)) order by s.stars)
      from generate_series(1, 5) as s(stars)
      left join (select stars, count(*) as n from ratings group by stars) c on c.stars = s.stars
    ),

    -- ---------------- recipe performance ----------------
    'top_viewed', (
      select coalesce(jsonb_agg(to_jsonb(t) order by t.views desc, t.name), '[]'::jsonb)
      from (select id, name, views, avg_rating, rating_count from rs order by views desc, name limit 5) t
    ),
    'trending', (
      select coalesce(jsonb_agg(to_jsonb(t) order by t.views desc, t.name), '[]'::jsonb)
      from (
        select r.id, r.name, count(*)::integer as views
        from recipe_events e join recipes r on r.id = e.recipe_id
        where e.event_type = 'view' and e.created_at >= v_start
        group by r.id, r.name order by 3 desc, r.name limit 5
      ) t
    ),
    'top_selected', (
      select coalesce(jsonb_agg(to_jsonb(t) order by t.selects desc, t.name), '[]'::jsonb)
      from (
        select r.id, r.name, count(*)::integer as selects
        from recipe_events e join recipes r on r.id = e.recipe_id
        where e.event_type = 'select' and e.created_at >= v_start
        group by r.id, r.name order by 3 desc, r.name limit 5
      ) t
    ),
    'top_rated', (
      select coalesce(jsonb_agg(to_jsonb(t) order by t.avg_rating desc, t.rating_count desc, t.name), '[]'::jsonb)
      from (select id, name, views, avg_rating, rating_count from rs
            where rating_count >= v_min order by avg_rating desc, rating_count desc, name limit 5) t
    ),
    -- popular recipes that people rate badly: fix them or remove them
    'popular_low_rated', (
      select coalesce(jsonb_agg(to_jsonb(t) order by t.views desc, t.name), '[]'::jsonb)
      from (select id, name, views, avg_rating, rating_count from rs
            where rating_count >= v_min and avg_rating < 3.5 order by views desc, name limit 5) t
    ),
    -- only the 40 most viewed rated recipes: more dots would overlap and be unreadable
    'scatter', (
      select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'name', t.name, 'views', t.views,
                                                   'avg_rating', t.avg_rating, 'rating_count', t.rating_count)
                               order by t.views desc, t.name), '[]'::jsonb)
      from (select id, name, views, avg_rating, rating_count from rs
            where rating_count > 0 order by views desc, name limit 40) t
    ),
    'scatter_total', (select count(*) from rs where rating_count > 0),

    -- ---------------- recipes that need attention ----------------
    -- Only the 10 worst are listed; the totals tell the admin how many there really are.
    'needs_attention', (
      select coalesce(jsonb_agg(to_jsonb(t) order by cardinality(t.issues) desc, cardinality(t.engagement) desc, t.name), '[]'::jsonb)
      from (select * from na
            order by cardinality(issues) desc, cardinality(engagement) desc, name limit 10) t
    ),
    'needs_attention_total',   (select count(*) from na),
    'needs_attention_content', (select count(*) from na where cardinality(issues) > 0),

    -- ---------------- suggestions pipeline ----------------
    'suggestions', jsonb_build_object(
      'pending',  (select count(*) from recipe_suggestions where status = 'pending'),
      'approved', (select count(*) from recipe_suggestions where status = 'approved'),
      'rejected', (select count(*) from recipe_suggestions where status = 'rejected'),
      'approval_rate', (
        select round(100.0 * count(*) filter (where status = 'approved')
                     / nullif(count(*) filter (where status in ('approved', 'rejected')), 0))
        from recipe_suggestions
      ),
      'avg_review_hours', (
        select round((avg(extract(epoch from (reviewed_at - submitted_at))) / 3600)::numeric, 1)
        from recipe_suggestions where reviewed_at is not null
      ),
      'oldest_pending', (
        select coalesce(jsonb_agg(to_jsonb(t) order by t.submitted_at), '[]'::jsonb)
        from (
          select id, name, submitted_at,
                 greatest(0, floor(extract(epoch from (now() - submitted_at)) / 86400))::integer as days_waiting
          from recipe_suggestions where status = 'pending' order by submitted_at limit 5
        ) t
      ),
      'weekly', (
        select jsonb_agg(jsonb_build_object('week', to_char(w.week_start, 'YYYY-MM-DD'), 'count', coalesce(c.n, 0))
                         order by w.week_start)
        from (select (date_trunc('week', v_today::timestamp)::date - 7 * i) as week_start
              from generate_series(0, 7) as i) w
        left join (select date_trunc('week', (submitted_at at time zone v_tz))::date as week_start, count(*) as n
                   from recipe_suggestions group by 1) c on c.week_start = w.week_start
      ),
      -- ingredients people typed in "missing ingredients": candidates to add to the library
      'top_missing', (
        select coalesce(jsonb_agg(jsonb_build_object('name', t.name, 'count', t.n) order by t.n desc, t.name), '[]'::jsonb)
        from (
          select btrim(x) as name, count(*)::integer as n
          from recipe_suggestions s,
               regexp_split_to_table(lower(coalesce(s.missing_ingredients, '')), '[,;\n]+') as x
          where btrim(x) <> ''
          group by 1 order by 2 desc, 1 limit 8
        ) t
      )
    ),

    -- ---------------- library coverage ----------------
    'coverage', jsonb_build_object(
      'by_mealtime', (
        select coalesce(jsonb_agg(jsonb_build_object('name', t.name, 'count', t.n) order by t.id), '[]'::jsonb)
        from (select m.id, m.name, count(r.id)::integer as n
              from meal_times m left join recipes r on r.meal_time_id = m.id group by m.id, m.name) t
      ),
      'by_equipment', (
        select coalesce(jsonb_agg(jsonb_build_object('name', t.name, 'count', t.n) order by t.n desc, t.name), '[]'::jsonb)
        from (select e.id, e.name, count(re.recipe_id)::integer as n
              from equipment e left join recipe_equipment re on re.equipment_id = e.id group by e.id, e.name) t
      ),
      'by_category', (
        select coalesce(jsonb_agg(jsonb_build_object('name', t.name, 'count', t.n) order by t.n desc, t.name), '[]'::jsonb)
        from (select coalesce(c.name, 'Uncategorized') as name, count(*)::integer as n
              from ingredients i left join ingredient_categories c on c.id = i.category_id group by 1) t
      ),
      'top_ingredients', (
        select coalesce(jsonb_agg(jsonb_build_object('name', t.name, 'count', t.n) order by t.n desc, t.name), '[]'::jsonb)
        from (select i.name, count(*)::integer as n
              from recipe_ingredients ri join ingredients i on i.id = ri.ingredient_id
              group by i.name order by 2 desc, 1 limit 8) t
      ),
      'unused_ingredient_count', (
        select count(*) from ingredients i
        where not exists (select 1 from recipe_ingredients ri where ri.ingredient_id = i.id)
      ),
      'unused_ingredients', (
        select coalesce(jsonb_agg(t.name order by t.name), '[]'::jsonb)
        from (select i.name from ingredients i
              where not exists (select 1 from recipe_ingredients ri where ri.ingredient_id = i.id)
              order by i.name limit 10) t
      )
    ),

    -- ---------------- nutrition snapshot ----------------
    'nutrition', jsonb_build_object(
      'missing_count', (
        select count(*) from recipes
        where calories is null or protein_g is null or carbs_g is null or fat_g is null or sodium_mg is null
      ),
      'by_mealtime', (
        select coalesce(jsonb_agg(to_jsonb(t) order by t.sort), '[]'::jsonb)
        from (select m.id as sort, m.name as mealtime, count(r.id)::integer as recipes,
                     round(avg(r.calories))                  as calories,
                     round(avg(r.protein_g)::numeric, 1)     as protein,
                     round(avg(r.carbs_g)::numeric, 1)       as carbs,
                     round(avg(r.fat_g)::numeric, 1)         as fat
              from meal_times m left join recipes r on r.meal_time_id = m.id group by m.id, m.name) t
      )
    ),

    -- ---------------- search insights (this period) ----------------
    'searches', jsonb_build_object(
      'total', (select total from se),
      'zero_results', (select zero from se),
      'top_queries', (
        select coalesce(jsonb_agg(jsonb_build_object('name', t.name, 'count', t.n) order by t.n desc, t.name), '[]'::jsonb)
        from (select lower(query) as name, count(*)::integer as n from search_events
              where created_at >= v_start and query is not null group by 1 order by 2 desc, 1 limit 8) t
      ),
      'top_ingredients', (
        select coalesce(jsonb_agg(jsonb_build_object('name', t.name, 'count', t.n) order by t.n desc, t.name), '[]'::jsonb)
        from (select x as name, count(*)::integer as n from search_events, unnest(ingredients) x
              where created_at >= v_start group by 1 order by 2 desc, 1 limit 8) t
      ),
      'top_equipment', (
        select coalesce(jsonb_agg(jsonb_build_object('name', t.name, 'count', t.n) order by t.n desc, t.name), '[]'::jsonb)
        from (select x as name, count(*)::integer as n from search_events, unnest(equipment) x
              where created_at >= v_start group by 1 order by 2 desc, 1 limit 6) t
      ),
      -- searches that found nothing = recipes you should add next
      'zero_result_searches', (
        select coalesce(jsonb_agg(to_jsonb(t) order by t.count desc, t.last_seen desc), '[]'::jsonb)
        from (select query, ingredients, mealtime, count(*)::integer as count, max(created_at) as last_seen
              from search_events where created_at >= v_start and result_count = 0
              group by query, ingredients, mealtime order by 4 desc, 5 desc limit 8) t
      )
    )
  )
  into v_result
  from (select 1) as one
  -- the CTEs above (rs, days) are referenced inside the subqueries
  ;

  return v_result;
end;
$$;

revoke all on function public.admin_overview(integer, text, integer) from public;
revoke all on function public.admin_overview(integer, text, integer) from anon;
grant execute on function public.admin_overview(integer, text, integer) to authenticated;
