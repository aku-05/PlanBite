import { supabase } from './supabase'

// Average stars and number of ratings of one recipe
export interface RatingStats {
  average: number
  count: number
}

const CLIENT_ID_KEY = 'planbite-client-id' // random id of this browser
const MY_RATINGS_KEY = 'planbite-my-ratings' // { [recipeId]: stars } given from this browser

// Browser storage can be blocked (private mode), so every access is wrapped in try/catch
function readStorage(key: string): string | null {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

function writeStorage(key: string, value: string) {
  try {
    localStorage.setItem(key, value)
  } catch {
    // ignore: the rating is still saved in the database
  }
}

// Kept in memory too, in case the storage is blocked
let memoryClientId: string | null = null

// There are no accounts, so each browser gets a random id the first time it rates something
export function getClientId(): string {
  if (memoryClientId) return memoryClientId

  let id = readStorage(CLIENT_ID_KEY)
  if (!id) {
    id = crypto.randomUUID()
    writeStorage(CLIENT_ID_KEY, id)
  }
  memoryClientId = id
  return id
}

function readMyRatings(): Record<string, number> {
  try {
    return JSON.parse(readStorage(MY_RATINGS_KEY) ?? '{}') as Record<string, number>
  } catch {
    return {}
  }
}

// The stars this browser already gave to a recipe (0 = not rated yet)
export function getMyRating(recipeId: number): number {
  return readMyRatings()[recipeId] ?? 0
}

export function saveMyRating(recipeId: number, stars: number) {
  writeStorage(MY_RATINGS_KEY, JSON.stringify({ ...readMyRatings(), [recipeId]: stars }))
}

// Save a rating in Supabase. Rating the same recipe again from the same browser changes it.
export async function submitRating(recipeId: number, stars: number) {
  const { error } = await supabase.rpc('submit_rating', {
    p_recipe_id: recipeId,
    p_stars: stars,
    p_client_id: getClientId(),
  })
  if (error) throw new Error(error.message)
}

// Average + count for every rated recipe: { [recipeId]: { average, count } }
export async function fetchRatingStats(): Promise<Record<number, RatingStats>> {
  const { data, error } = await supabase.rpc('recipe_rating_stats')
  if (error) throw new Error(error.message)

  const rows = (data ?? []) as {
    recipe_id: number
    average: number | string
    rating_count: number
  }[]
  return Object.fromEntries(
    rows.map((row) => [
      row.recipe_id,
      { average: Number(row.average), count: Number(row.rating_count) },
    ]),
  )
}
