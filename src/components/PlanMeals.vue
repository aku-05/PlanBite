<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { supabase } from '@/lib/supabase'
import { readJson, writeJson } from '@/lib/storage'
import { whole, oneDecimal, formatMinutes, type Totals } from '@/lib/format'
import PlanPdfModal from '@/components/PlanPdfModal.vue'
import type { Recipe } from '@/components/RecipeCard.vue'
import {
  buildShoppingList,
  shoppingText,
  toRecipeIngredients,
  type IngredientRow,
  type RecipeIngredients,
} from '@/lib/shopping'

const props = defineProps<{
  recipes: Recipe[]
  selectedIds: number[]
  haveIngredients?: string[]
}>()
defineEmits<{ remove: [id: number]; open: [id: number]; browse: [] }>()

// nutrition of ONE serving of a recipe, as saved in the database
type RecipeNutrition = Totals & { hasData: boolean }

const nutritionById = ref<Record<number, RecipeNutrition>>({})
const ingredientsById = ref<Record<number, RecipeIngredients>>({})
const loadingNutrition = ref(false)
const nutritionError = ref('')
let requestNumber = 0

// ---- Servings: chosen by the user, kept only in this browser (never sent to Supabase) ----
const SERVINGS_KEY = 'planbite-servings'
const MIN_SERVINGS = 1
const MAX_SERVINGS = 20

const savedServings = readJson<unknown>(SERVINGS_KEY, {})
const servingsById = ref<Record<number, number>>(
  savedServings && typeof savedServings === 'object'
    ? { ...(savedServings as Record<number, number>) }
    : {},
)
watch(servingsById, (value) => writeJson(SERVINGS_KEY, value), { deep: true })

function servingsOf(id: number) {
  const value = servingsById.value[id]
  if (value === undefined || !Number.isInteger(value)) return 1
  return Math.min(MAX_SERVINGS, Math.max(MIN_SERVINGS, value))
}

function changeServings(id: number, change: number) {
  servingsById.value[id] = Math.min(MAX_SERVINGS, Math.max(MIN_SERVINGS, servingsOf(id) + change))
}

// the recipes the user picked, in the order they picked them
const selectedRecipes = computed(() =>
  props.selectedIds
    .map((id) => props.recipes.find((recipe) => recipe.id === id))
    .filter((recipe): recipe is Recipe => recipe !== undefined),
)

const totalServings = computed(() =>
  selectedRecipes.value.reduce((sum, recipe) => sum + servingsOf(recipe.id), 0),
)

// Total cooking time: the preparation times added up (does not change with servings)
const totalMinutes = computed(() =>
  selectedRecipes.value.reduce((sum, recipe) => sum + (recipe.minutes ?? 0), 0),
)

// What the PDF window needs to know about each recipe
const pdfItems = computed(() =>
  selectedRecipes.value.map((recipe) => ({ id: recipe.id, servings: servingsOf(recipe.id) })),
)
const showPdf = ref(false)

// Ask Supabase for the nutrition (per serving) of the selected recipes
async function loadNutrition(ids: number[]) {
  const thisRequest = ++requestNumber

  if (!ids.length) {
    nutritionById.value = {}
    ingredientsById.value = {}
    loadingNutrition.value = false
    return
  }

  loadingNutrition.value = true
  nutritionError.value = ''

  const { data, error } = await supabase
    .from('recipes')
    .select(
      'id, servings, calories, protein_g, carbs_g, fat_g, sodium_mg, saturated_fat_g, trans_fat_g, recipe_ingredients(quantity, unit, ingredients(name, ingredient_categories(name)))',
    )
    .in('id', ids)

  // the picks changed while we waited: this answer is old, ignore it
  if (thisRequest !== requestNumber) return

  loadingNutrition.value = false

  if (error) {
    nutritionError.value = 'Could not load the nutrition: ' + error.message
    return
  }

  nutritionById.value = Object.fromEntries(
    (data ?? []).map((row) => [
      row.id,
      {
        hasData: row.calories !== null,
        calories: Number(row.calories ?? 0),
        protein: Number(row.protein_g ?? 0),
        carbs: Number(row.carbs_g ?? 0),
        fat: Number(row.fat_g ?? 0),
        sodium: Number(row.sodium_mg ?? 0),
        saturatedFat: Number(row.saturated_fat_g ?? 0),
        transFat: Number(row.trans_fat_g ?? 0),
      },
    ]),
  )

  ingredientsById.value = Object.fromEntries(
    (data ?? []).map((row) => [
      row.id,
      toRecipeIngredients(row.servings, (row.recipe_ingredients ?? []) as unknown as IngredientRow[]),
    ]),
  )
}

watch(() => [...props.selectedIds], loadNutrition, { immediate: true })

// All the selected recipes added up: nutrition of one serving x the servings chosen
const totals = computed<Totals>(() => {
  const sum: Totals = { calories: 0, protein: 0, carbs: 0, fat: 0, sodium: 0, saturatedFat: 0, transFat: 0 }

  for (const recipe of selectedRecipes.value) {
    const item = nutritionById.value[recipe.id]
    if (!item) continue
    const servings = servingsOf(recipe.id)
    sum.calories += item.calories * servings
    sum.protein += item.protein * servings
    sum.carbs += item.carbs * servings
    sum.fat += item.fat * servings
    sum.sodium += item.sodium * servings
    sum.saturatedFat += item.saturatedFat * servings
    sum.transFat += item.transFat * servings
  }

  return sum
})

// Recipes that have no nutrition saved, so the user knows the totals are missing something
const recipesWithoutData = computed(() =>
  selectedRecipes.value.filter((recipe) => !nutritionById.value[recipe.id]?.hasData),
)

// Shopping list: only what the user did NOT select, for the servings chosen
const shopping = computed(() =>
  buildShoppingList(
    selectedRecipes.value.flatMap((recipe) => {
      const ingredients = ingredientsById.value[recipe.id]
      return ingredients ? [{ ingredients, servings: servingsOf(recipe.id) }] : []
    }),
    props.haveIngredients,
  ),
)

const copied = ref(false)

async function copyList() {
  try {
    await navigator.clipboard.writeText(shoppingText(shopping.value.groups))
    copied.value = true
    setTimeout(() => (copied.value = false), 2000)
  } catch {
    // clipboard blocked by the browser: nothing to do
  }
}

// Protein / carbs / fat bar: share of the calories (protein 4, carbs 4, fat 9 per gram)
const macros = computed(() => {
  const protein = totals.value.protein * 4
  const carbs = totals.value.carbs * 4
  const fat = totals.value.fat * 9
  const all = protein + carbs + fat || 1

  return [
    { name: 'Protein', grams: oneDecimal(totals.value.protein), percent: (protein / all) * 100, color: 'protein' },
    { name: 'Carbs', grams: oneDecimal(totals.value.carbs), percent: (carbs / all) * 100, color: 'carbs' },
    { name: 'Fat', grams: oneDecimal(totals.value.fat), percent: (fat / all) * 100, color: 'fat' },
  ]
})

// The ring is cut into three parts, one per macro. pathLength="100" lets us use percentages directly.
const ringParts = computed(() => {
  let used = 0
  return macros.value.map((macro) => {
    const length = Math.max(macro.percent - 1.5, 0) // small gap between the parts
    const part = { color: macro.color, dash: `${length} ${100 - length}`, offset: -used }
    used += macro.percent
    return part
  })
})

// Sodium, saturated fat and trans fat: just the amounts, no limits
const extras = computed(() => [
  { name: 'Sodium', value: `${whole(totals.value.sodium)} mg` },
  { name: 'Saturated fat', value: `${oneDecimal(totals.value.saturatedFat)} g` },
  { name: 'Trans fat', value: `${oneDecimal(totals.value.transFat)} g` },
])
</script>

<template>
  <div class="plan-page">
    <h1 class="plan-title">Your meal plan, all in one place</h1>
    <p class="plan-subtitle">
      Review your selections, choose your servings and see the combined nutrition.
    </p>

    <div class="plan-grid">
      <!-- selected recipes -->
      <section class="plan-card">
        <div class="plan-card-header">
          <div>
            <h2>Selected recipes</h2>
            <p>{{ selectedRecipes.length }} recipes · {{ totalServings }} servings</p>
          </div>
          <button type="button" class="plan-add-button" @click="$emit('browse')">Add more</button>
        </div>

        <p v-if="!selectedRecipes.length" class="plan-empty">
          You have not picked any recipes yet. Use the + button on a recipe to add it.
        </p>

        <template v-else>
          <ul class="plan-list">
            <li v-for="recipe in selectedRecipes" :key="recipe.id" class="plan-item">
              <img :src="recipe.image || '/images/default-recipe.svg'" alt="" class="plan-thumb" />
              <button type="button" class="plan-name" @click="$emit('open', recipe.id)">
                <strong>{{ recipe.title }}</strong>
                <span v-if="recipe.kcal">{{ recipe.kcal }} kcal per serving</span>
              </button>

              <div class="plan-servings" role="group" :aria-label="`Servings of ${recipe.title}`">
                <button type="button" aria-label="Fewer servings" :disabled="servingsOf(recipe.id) <= MIN_SERVINGS"
                  @click="changeServings(recipe.id, -1)">
                  −
                </button>
                <span aria-live="polite">{{ servingsOf(recipe.id) }}</span>
                <button type="button" aria-label="More servings" :disabled="servingsOf(recipe.id) >= MAX_SERVINGS"
                  @click="changeServings(recipe.id, 1)">
                  +
                </button>
              </div>

              <button type="button" class="plan-remove" aria-label="Remove recipe" @click="$emit('remove', recipe.id)">
                ×
              </button>
            </li>
          </ul>

          <div class="plan-total">
            <span>Total prep time</span>
            <strong>{{ formatMinutes(totalMinutes) }}</strong>
          </div>

          <button type="button" class="primary-button plan-pdf-button" :disabled="loadingNutrition || !!nutritionError"
            @click="showPdf = true">
            Download PDF
          </button>
        </template>
      </section>

      <!-- nutrition overview -->
      <section class="plan-card">
        <div class="plan-card-header">
          <div>
            <h2>Nutrition overview</h2>
            <p>Combined totals · {{ totalServings }} servings</p>
          </div>
        </div>

        <p v-if="!selectedRecipes.length" class="plan-empty">
          Pick some recipes to see your nutrition.
        </p>
        <p v-else-if="nutritionError" class="plan-empty" role="alert">{{ nutritionError }}</p>
        <p v-else-if="loadingNutrition" class="plan-empty" role="status">Loading nutrition...</p>

        <template v-else>
          <div class="nutrition-top">
            <div class="ring">
              <svg viewBox="0 0 100 100" class="ring-svg" aria-hidden="true">
                <circle cx="50" cy="50" r="45" class="ring-track" />
                <circle v-for="part in ringParts" :key="part.color" cx="50" cy="50" r="45" pathLength="100"
                  :class="['ring-part', part.color]" :stroke-dasharray="part.dash" :stroke-dashoffset="part.offset"
                  transform="rotate(-90 50 50)" />
              </svg>
              <div class="ring-text">
                <strong>{{ whole(totals.calories) }}</strong>
                <span>kcal total</span>
              </div>
            </div>

            <ul class="macro-list">
              <li v-for="macro in macros" :key="macro.name">
                <i :class="['dot', macro.color]"></i>
                <span>{{ macro.name }}</span>
                <strong>{{ macro.grams }} g</strong>
                <small>{{ Math.round(macro.percent) }}%</small>
              </li>
            </ul>
          </div>

          <div class="extras">
            <div v-for="item in extras" :key="item.name" class="extra-box">
              <strong>{{ item.value }}</strong>
              <span>{{ item.name }}</span>
            </div>
          </div>

          <p v-if="recipesWithoutData.length" class="plan-note">
            No nutrition saved for: {{recipesWithoutData.map((recipe) => recipe.title).join(', ')}}.
          </p>
          <p class="plan-note">
            Macro percentages are the share of calories. All values are estimates based on Health Canada's
            Canadian Nutrient File and the servings you choose. <RouterLink to="/sources">Sources</RouterLink>
          </p>
        </template>
      </section>

      <!-- shopping list -->
      <section class="plan-card plan-shopping">
        <div class="plan-card-header">
          <div>
            <h2>Shopping list</h2>
            <p>Ingredients you did not select · for your servings</p>
          </div>
          <button type="button" class="plan-add-button" :disabled="!shopping.groups.length" @click="copyList">
            {{ copied ? 'Copied' : 'Copy' }}
          </button>
        </div>

        <p v-if="!selectedRecipes.length" class="plan-empty">Pick some recipes to build your list.</p>
        <p v-else-if="nutritionError" class="plan-empty" role="alert">Could not load the ingredients.</p>
        <p v-else-if="loadingNutrition" class="plan-empty" role="status">Loading ingredients...</p>

        <template v-else>
          <p v-if="!haveIngredients?.length" class="plan-hint">
            You have not selected any ingredients on Find recipes, so everything is listed.
          </p>
          <p v-else-if="!shopping.groups.length" class="plan-empty">
            You already have everything for these recipes.
          </p>

          <div v-for="group in shopping.groups" :key="group.category" class="shop-group">
            <h3>{{ group.category }} <small>{{ group.items.length }}</small></h3>
            <ul>
              <li v-for="item in group.items" :key="item.name">
                <span>{{ item.name }}</span>
                <span v-if="item.amount" class="shop-amount">{{ item.amount }}</span>
              </li>
            </ul>
          </div>

          <p v-if="haveIngredients?.length && shopping.skipped" class="plan-hint">
            {{ shopping.skipped }} {{ shopping.skipped === 1 ? 'ingredient is' : 'ingredients are' }} left
            out because you selected {{ shopping.skipped === 1 ? 'it' : 'them' }}.
          </p>
        </template>
      </section>

    </div>

    <PlanPdfModal v-if="showPdf" :items="pdfItems" :totals="totals" :total-minutes="totalMinutes"
      @close="showPdf = false" />
  </div>
</template>

<style scoped src="../assets/styles/components/plan-meals.css"></style>
