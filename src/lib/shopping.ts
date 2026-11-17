import { formatAmount } from '@/lib/format'

// one row of recipe_ingredients as Supabase returns it
export type IngredientRow = { quantity: number | null; unit: string | null; ingredients: unknown }

export type IngredientLine = { name: string; category: string; quantity: number; unit: string }
export type RecipeIngredients = { servings: number; lines: IngredientLine[] }
export type ShoppingItem = { name: string; amount: string }
export type ShoppingGroup = { category: string; items: ShoppingItem[] }

const NO_CATEGORY = 'Other'

// Supabase can return a related row as an object or as a list with one object
function firstObject(value: unknown): Record<string, unknown> | null {
  const item = Array.isArray(value) ? value[0] : value
  return item && typeof item === 'object' ? (item as Record<string, unknown>) : null
}

// Turns the rows of one recipe into simple lines: name, category, quantity, unit.
// `servings` is the number the quantities in the database are written for.
export function toRecipeIngredients(servings: unknown, rows: IngredientRow[]): RecipeIngredients {
  const count = Number(servings)
  const lines: IngredientLine[] = []

  for (const row of rows) {
    const ingredient = firstObject(row.ingredients)
    if (!ingredient || typeof ingredient.name !== 'string') continue

    const category = firstObject(ingredient.ingredient_categories)
    lines.push({
      name: ingredient.name,
      category: typeof category?.name === 'string' ? category.name : NO_CATEGORY,
      quantity: Number(row.quantity ?? 0),
      unit: row.unit ?? 'whole',
    })
  }

  return { servings: Number.isFinite(count) ? Math.max(count, 1) : 1, lines }
}

// Adds up the ingredients of all recipes (scaled to the servings the user chose),
// leaves out the ones the user said they have, and groups the rest by category.
export function buildShoppingList(
  recipes: { ingredients: RecipeIngredients; servings: number }[],
  have: string[] | undefined,
): { groups: ShoppingGroup[]; skipped: number } {
  const owned = new Set(have ?? [])
  const skipped = new Set<string>()
  const wanted = new Map<string, { category: string; totals: Map<string, number> }>()

  for (const { ingredients, servings } of recipes) {
    const factor = servings / ingredients.servings

    for (const line of ingredients.lines) {
      if (owned.has(line.name)) {
        skipped.add(line.name)
        continue
      }

      let entry = wanted.get(line.name)
      if (!entry) {
        entry = { category: line.category, totals: new Map() }
        wanted.set(line.name, entry)
      }
      // same ingredient + same unit are added together
      if (line.quantity > 0) {
        entry.totals.set(line.unit, (entry.totals.get(line.unit) ?? 0) + line.quantity * factor)
      }
    }
  }

  const byCategory = new Map<string, ShoppingItem[]>()
  for (const [name, entry] of wanted) {
    // if a recipe uses "2 tbsp" and another "1 cup" of the same thing, both are shown
    const amount = [...entry.totals].map(([unit, total]) => formatAmount(total, unit)).join(' + ')
    const items = byCategory.get(entry.category) ?? []
    items.push({ name, amount })
    byCategory.set(entry.category, items)
  }

  const groups = [...byCategory]
    .map(([category, items]) => ({
      category,
      items: items.sort((a, b) => a.name.localeCompare(b.name)),
    }))
    .sort((a, b) =>
      a.category === NO_CATEGORY ? 1 : b.category === NO_CATEGORY ? -1 : a.category.localeCompare(b.category),
    )

  return { groups, skipped: skipped.size }
}

// Plain text for the Copy button
export function shoppingText(groups: ShoppingGroup[]) {
  return groups
    .map(
      (group) =>
        `${group.category}\n` +
        group.items.map((item) => `- ${item.name}${item.amount ? ` — ${item.amount}` : ''}`).join('\n'),
    )
    .join('\n\n')
}
