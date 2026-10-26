<script setup lang="ts">
import { ref, computed, onMounted } from 'vue'
import { supabase } from './lib/supabase'
import NavBar from '@/components/NavBar.vue'
import HeroSection from '@/components/HeroSection.vue'
import MatchFilter, {
  type Ingredients,
  type Mealtime,
  type Equipment,
} from '@/components/MatchFilter.vue'
import RecipeCard, { type Recipe } from '@/components/RecipeCard.vue'
import type { Filters } from '@/components/MatchFilter.vue'
import { toRankedRecipes, type RankedRow } from '@/lib/rankedRecipes'

const recipes = ref<Recipe[]>([])
const allRecipes = ref<Recipe[]>([])
const recipeFiltersById = ref<Record<number, Filters>>({})
const ingredientsCategories = ref<Ingredients[]>([])
const mealtimes = ref<Mealtime[]>([])
const equipmentOptions = ref<Equipment[]>([])
const activeFilters = ref<Filters>({
  ingredients: [],
  mealtime: null,
  equipment: [],
})
const searchQuery = ref('')

// State for the ranked results (loading, error, and "which request is the newest")
const isRanking = ref(false)
const rankError = ref('')
let rankRequestId = 0
let rankTimer: ReturnType<typeof setTimeout> | undefined

function scrollToResults() {
  document.getElementById('results')?.scrollIntoView({ behavior: 'smooth' })
}

// True when the user has picked at least one ingredient, mealtime or piece of equipment
const hasActiveFilters = computed(
  () =>
    activeFilters.value.ingredients.length > 0 ||
    activeFilters.value.equipment.length > 0 ||
    activeFilters.value.mealtime !== null,
)

// The big photo at the top uses the first shown recipe that has a picture
const heroImage = computed(() => recipes.value.find((recipe) => recipe.image)?.image ?? null)

// Recipes shown on screen: the filtered list, narrowed by the search box
const visibleRecipes = computed(() => {
  const q = searchQuery.value.trim().toLowerCase()
  if (!q) return recipes.value
  return recipes.value.filter((recipe) => {
    const ingredientNames = recipeFiltersById.value[recipe.id]?.ingredients ?? []
    return (
      recipe.title.toLowerCase().includes(q) ||
      ingredientNames.some((name) => name.toLowerCase().includes(q))
    )
  })
})

// The message shown when the list is empty, depending on why it is empty
const emptyMessage = computed(() => {
  if (searchQuery.value.trim()) return 'No recipes match your search.'
  if (hasActiveFilters.value) {
    return 'No recipes match these choices yet. Try removing an ingredient or a filter.'
  }
  return 'No recipes to show yet.'
})

// Load the recipes from Supabase when the page opens
onMounted(async () => {
  const { data, error } = await supabase
    .from('recipes')
    .select('id, name, image_url, prep_minutes, calories')
    .order('id')

  if (error) {
    console.error('Could not load recipes:', error.message)
    return
  }

  allRecipes.value = data.map((row) => ({
    id: row.id,
    title: row.name,
    image: row.image_url,
    minutes: row.prep_minutes,
    kcal: row.calories,
  }))
  recipes.value = allRecipes.value

  await loadRecipeFilters()

  loadIngredientsCategories()
  loadMealtime()
  loadEquipment()
})

// function to load ingredients and categories from Supabase, will call it onMounted
async function loadIngredientsCategories() {
  const { data, error } = await supabase
    .from('ingredients')
    .select('id, name, ingredient_categories(name)')
    .order('name', { ascending: true })

  if (error) {
    console.error('Could not load ingredients:', error.message)
    return
  }

  ingredientsCategories.value = data.map((row) => ({
    id: row.id,
    name: row.name,
    category: readCategoryName(row.ingredient_categories),
  }))
}

async function loadMealtime() {
  const { data, error } = await supabase
    .from('meal_times')
    .select('id, name')
    .order('name', { ascending: true })

  if (error) {
    console.error('Could not load mealtimes:', error.message)
    return
  }

  mealtimes.value = data.map((row) => ({
    id: row.id,
    name: row.name,
  }))
}

async function loadEquipment() {
  const { data, error } = await supabase
    .from('equipment')
    .select('id, name')
    .order('name', { ascending: true })

  if (error) {
    console.error('Could not load equipment:', error.message)
    return
  }

  equipmentOptions.value = data.map((row) => ({
    id: row.id,
    name: row.name,
  }))
}

async function loadRecipeFilters() {
  const { data, error } = await supabase
    .from('recipes')
    .select(
      'id, meal_times(name), recipe_ingredients(ingredients(name)), recipe_equipment(equipment(name))',
    )

  if (error) {
    console.error('Could not load recipe filters:', error.message)
    return
  }

  recipeFiltersById.value = Object.fromEntries(
    data.map((row) => [
      row.id,
      {
        mealtime: readRelatedName(row.meal_times),
        ingredients: readNestedNames(row.recipe_ingredients, 'ingredients'),
        equipment: readNestedNames(row.recipe_equipment, 'equipment'),
      },
    ]),
  )
}

// Function called when the user changes the picks in the MatchFilter component
function findMatches(filters: Filters) {
  // Copy the lists, because MatchFilter keeps changing its own arrays
  activeFilters.value = {
    ingredients: [...filters.ingredients],
    mealtime: filters.mealtime,
    equipment: [...filters.equipment],
  }

  // MatchFilter sends an update on every click, so wait a moment and ask Supabase only once
  clearTimeout(rankTimer)
  rankTimer = setTimeout(rankRecipes, 250)
}

// Ask Supabase for the recipes ranked from best match to worst (function rank_recipes)
async function rankRecipes() {
  const { ingredients, equipment, mealtime } = activeFilters.value

  // Nothing picked: show the normal list, no ranking needed
  if (!hasActiveFilters.value) {
    rankRequestId++ // forget any answer that is still on its way
    isRanking.value = false
    rankError.value = ''
    recipes.value = allRecipes.value
    return
  }

  const requestId = ++rankRequestId
  isRanking.value = true
  rankError.value = ''

  const { data, error } = await supabase.rpc('rank_recipes', {
    p_ingredients: ingredients,
    p_equipment: equipment,
    p_mealtime: mealtime,
  })

  // The user changed the picks while we waited: this answer is old, ignore it
  if (requestId !== rankRequestId) return

  isRanking.value = false

  if (error) {
    console.error('Could not rank recipes:', error.message)
    rankError.value = 'We could not load your matches. Please try again.'
    return
  }

  recipes.value = toRankedRecipes((data ?? []) as RankedRow[], activeFilters.value)
}

// Function to read the category name from the ingredient_categories field, handling both array and object formats
function readCategoryName(category: unknown): string {
  if (Array.isArray(category)) {
    const firstCategory = asObject(category[0])
    return typeof firstCategory?.name === 'string' ? firstCategory.name : 'Uncategorized'
  }

  const categoryObject = asObject(category)
  if (typeof categoryObject?.name === 'string') return categoryObject.name

  return 'Uncategorized'
}

// Helper function to safely cast a value to an object or return null
function asObject(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' ? (value as Record<string, unknown>) : null
}

function readRelatedName(value: unknown): string | null {
  if (Array.isArray(value)) {
    const firstValue = asObject(value[0])
    return typeof firstValue?.name === 'string' ? firstValue.name : null
  }

  const objectValue = asObject(value)
  return typeof objectValue?.name === 'string' ? objectValue.name : null
}

function readNestedNames(value: unknown, relationName: string): string[] {
  if (!Array.isArray(value)) return []

  return value
    .map((item) => {
      const itemObject = asObject(item)
      if (!itemObject) return null

      const relationObject = asObject(itemObject[relationName])
      return typeof relationObject?.name === 'string' ? relationObject.name : null
    })
    .filter((name): name is string => Boolean(name))
}
</script>

<template>
  <NavBar :selected-count="3" />
  <HeroSection :image="heroImage" v-model="searchQuery" @search="scrollToResults" />

  <div class="main-layout">
    <MatchFilter :ingredients="ingredientsCategories" :mealtimes="mealtimes" :equipment="equipmentOptions"
      @find-matches="findMatches" />
    <section>
      <h2 id="results" class="recipes-title">
        {{ hasActiveFilters ? 'Your best matches' : 'Start with something delicious' }}
      </h2>
      <p class="recipes-subtitle">
        {{
          hasActiveFilters
            ? 'Ranked from the best match to the lowest.'
            : 'Seasonal ideas while you build your ingredient match.'
        }}
      </p>

      <!-- loading, error and empty states -->
      <p v-if="isRanking" class="recipes-subtitle" role="status">Finding your best matches...</p>
      <p v-else-if="rankError" class="recipes-subtitle recipes-error" role="alert">
        {{ rankError }}
        <button type="button" class="retry-button" @click="rankRecipes">Try again</button>
      </p>
      <p v-else-if="!visibleRecipes.length" class="recipes-subtitle">{{ emptyMessage }}</p>

      <div class="recipe-grid" :class="{ 'is-loading': isRanking }">
        <RecipeCard v-for="recipe in visibleRecipes" :key="recipe.id" :recipe="recipe" />
      </div>
    </section>
  </div>
</template>

<style scoped src="./assets/styles/pages/home.css"></style>
