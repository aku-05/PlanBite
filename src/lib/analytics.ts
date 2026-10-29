import { supabase } from './supabase'

// ---------------------------------------------------------------------
// 1. TRACKING (used by the public site)
// These calls never block the page and never show an error to the visitor:
// if tracking fails, the site keeps working.
// ---------------------------------------------------------------------

// A recipe was opened ('view') or added with the + button ('select')
export function logRecipeEvent(recipeId: number, type: 'view' | 'select') {
  supabase
    .rpc('log_recipe_event', { p_recipe_id: recipeId, p_event_type: type })
    .then(({ error }) => {
      if (error) console.warn('Could not log the recipe event:', error.message)
    })
}

export interface SearchLog {
  query: string
  ingredients: string[]
  equipment: string[]
  mealtime: string | null
  resultCount: number
}

// Someone searched (hero search bar and/or the "Build your match" filters)
export function logSearch(search: SearchLog) {
  supabase
    .rpc('log_search', {
      p_query: search.query,
      p_ingredients: search.ingredients,
      p_equipment: search.equipment,
      p_mealtime: search.mealtime,
      p_result_count: search.resultCount,
    })
    .then(({ error }) => {
      if (error) console.warn('Could not log the search:', error.message)
    })
}

// ---------------------------------------------------------------------
// 2. THE OVERVIEW DATA (used by the admin Overview page)
// The shape below is exactly what the admin_overview() function in
// supabase/analytics.sql returns.
// ---------------------------------------------------------------------
export interface NamedCount {
  name: string
  count: number
}

export interface RecipeStat {
  id: number
  name: string
  views: number
  avg_rating: number | null
  rating_count: number
}

export interface Overview {
  period_days: number
  kpis: {
    total_recipes: number
    recipes_added: number
    views: number
    views_prev: number
    selects: number
    selects_prev: number
    searches: number
    searches_prev: number
    ratings: number
    ratings_prev: number
    ratings_total: number
    avg_rating: number | null
    raters: number
    pending_suggestions: number
    suggestions: number
    suggestions_prev: number
  }
  activity: { day: string; views: number; searches: number; ratings: number }[]
  star_distribution: { stars: number; count: number }[]
  top_viewed: RecipeStat[]
  trending: { id: number; name: string; views: number }[]
  top_selected: { id: number; name: string; selects: number }[]
  top_rated: RecipeStat[]
  popular_low_rated: RecipeStat[]
  scatter: { id: number; name: string; views: number; avg_rating: number; rating_count: number }[]
  scatter_total: number
  needs_attention: { id: number; name: string; issues: string[]; engagement: string[] }[]
  needs_attention_total: number
  needs_attention_content: number
  suggestions: {
    pending: number
    approved: number
    rejected: number
    approval_rate: number | null
    avg_review_hours: number | null
    oldest_pending: { id: number; name: string; submitted_at: string; days_waiting: number }[]
    weekly: { week: string; count: number }[]
    top_missing: NamedCount[]
  }
  coverage: {
    by_mealtime: NamedCount[]
    by_equipment: NamedCount[]
    by_category: NamedCount[]
    top_ingredients: NamedCount[]
    unused_ingredient_count: number
    unused_ingredients: string[]
  }
  nutrition: {
    missing_count: number
    by_mealtime: {
      mealtime: string
      recipes: number
      calories: number | null
      protein: number | null
      carbs: number | null
      fat: number | null
    }[]
  }
  searches: {
    total: number
    zero_results: number
    top_queries: NamedCount[]
    top_ingredients: NamedCount[]
    top_equipment: NamedCount[]
    zero_result_searches: {
      query: string | null
      ingredients: string[]
      mealtime: string | null
      count: number
      last_seen: string
    }[]
  }
}

// Ask Supabase for all the numbers of the Overview page (admins only)
export async function fetchOverview(days: number): Promise<Overview> {
  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'
  const { data, error } = await supabase.rpc('admin_overview', {
    p_days: days,
    p_tz: timeZone,
    p_min_ratings: 1,
  })
  if (error) throw new Error(error.message)
  return data as Overview
}
