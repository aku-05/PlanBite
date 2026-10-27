import type { Recipe } from '@/components/RecipeCard.vue'
import type { Filters } from '@/components/MatchFilter.vue'

// One row exactly as the rank_recipes function in Supabase sends it back
export interface RankedRow {
  id: number
  name: string
  image_url: string | null
  prep_minutes: number
  calories: number | null
  match_percent: number
  ingredients_total: number
  ingredients_matched: number
  missing_ingredients: string[]
  equipment_total: number
  equipment_matched: number
  missing_equipment: string[]
}

// Turn the database rows into the Recipe objects the cards display.
// Scores and "missing" lists are only kept for things the user picked:
// if no ingredients are picked, "you have 0 of 8 ingredients" would be misleading.
export function toRankedRecipes(rows: RankedRow[], filters: Filters): Recipe[] {
  const usedIngredients = filters.ingredients.length > 0
  const usedEquipment = filters.equipment.length > 0

  return rows.map((row) => ({
    id: row.id,
    title: row.name,
    image: row.image_url,
    minutes: row.prep_minutes,
    kcal: row.calories,
    matchPercent: usedIngredients || usedEquipment ? row.match_percent : undefined,
    ingredientsMatched: usedIngredients ? row.ingredients_matched : undefined,
    ingredientsTotal: usedIngredients ? row.ingredients_total : undefined,
    missingIngredients: usedIngredients ? row.missing_ingredients : undefined,
    missingEquipment: usedEquipment ? row.missing_equipment : undefined,
  }))
}
