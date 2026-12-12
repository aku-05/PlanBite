<script setup lang="ts">
import { ref, computed, onMounted, nextTick, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { supabase } from './lib/supabase'
import HeroSection from '@/components/HeroSection.vue'
import MatchFilter, {
  type Ingredients,
  type Mealtime,
  type Equipment,
} from '@/components/MatchFilter.vue'
import RecipeCard, { type Recipe } from '@/components/RecipeCard.vue'
import type { Filters } from '@/components/MatchFilter.vue'
import RecipeDetail from '@/components/RecipeDetail.vue'
import { toRankedRecipes, type RankedRow } from '@/lib/rankedRecipes'
import { fetchRatingStats, type RatingStats } from '@/lib/ratings'
import { logRecipeEvent, logSearch } from '@/lib/analytics'
import NavBar from '@/components/NavBar.vue'
import AdminPage from '@/components/AdminPage.vue'
import SuggestRecipe from '@/components/SuggestRecipe.vue'
import PlanMeals from '@/components/PlanMeals.vue'
import SourcesPage from '@/components/SourcesPage.vue'
import SiteFooter from '@/components/SiteFooter.vue'
import { readJson, writeJson } from '@/lib/storage'

const recipes = ref<Recipe[]>([])
const allRecipes = ref<Recipe[]>([])
const recipeFiltersById = ref<Record<number, Filters>>({})
const ingredientsCategories = ref<Ingredients[]>([])
const mealtimes = ref<Mealtime[]>([])
const equipmentOptions = ref<Equipment[]>([])

const FILTERS_KEY = 'planbite-filters'

function strings(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : []
}

function loadFilters(): Filters {
  const saved = readJson<Record<string, unknown> | null>(FILTERS_KEY, null)
  return {
    ingredients: strings(saved?.ingredients),
    mealtime: typeof saved?.mealtime === 'string' ? saved.mealtime : null,
    equipment: strings(saved?.equipment),
  }
}

const activeFilters = ref<Filters>(loadFilters())
watch(activeFilters, (filters) => writeJson(FILTERS_KEY, filters), { deep: true })

const searchQuery = ref('')
const ratingStats = ref<Record<number, RatingStats>>({}) // average + count per recipe id

// State for the ranked results (loading, error, and "which request is the newest")
const isRanking = ref(false)
const rankError = ref('')
let rankRequestId = 0
let rankTimer: ReturnType<typeof setTimeout> | undefined

const route = useRoute()
const router = useRouter()

// Anyone who opens localhost:5173/admin sees the admin login instead of the public site.
// It follows the router (every /admin/... route has meta.admin), so a refresh stays on the same page.
const isAdminPage = computed(() => route.meta.admin === true)

// Check if we're on the suggest recipe page
const isSuggestPage = computed(() => route.name === 'suggest-recipe')

const isPlanPage = computed(() => route.name === 'plan')

const isSourcesPage = computed(() => route.name === 'sources')

function goToSources() {
  router.push({ name: 'sources' })
}

// The router needs a moment to read the address on first load. Until then we show nothing,
// otherwise the public site would flash before the admin page on /admin.
const routerReady = ref(false)
router.isReady().then(() => {
  routerReady.value = true
})

// The address decides what is shown: "/" = home page, "/recipe/12" = details of recipe 12
const viewedId = computed(() => (route.name === 'recipe' ? Number(route.params.id) : null))
const isRecipePage = computed(() => viewedId.value !== null)
const recipesLoaded = ref(false) // lets us tell "still loading" from "recipe not found"

const SELECTED_KEY = 'planbite-selected'

function loadSelected(): number[] {
  const saved = readJson<unknown>(SELECTED_KEY, [])
  return Array.isArray(saved) ? saved.filter((id): id is number => Number.isInteger(id)) : []
}

const selectedIds = ref<number[]>(loadSelected())
watch(selectedIds, (ids) => writeJson(SELECTED_KEY, ids), { deep: true })

// Look in the ranked list first, so the details page also gets the match info
const viewedRecipe = computed(
  () =>
    recipes.value.find((recipe) => recipe.id === viewedId.value) ??
    allRecipes.value.find((recipe) => recipe.id === viewedId.value) ??
    null,
)

// What the user picked in the filter, used for the HAVE / NEED tags on the details page.
// Stays undefined when nothing was picked, so the tags are hidden.
const haveIngredients = computed(() =>
  activeFilters.value.ingredients.length ? activeFilters.value.ingredients : undefined,
)
const haveEquipment = computed(() =>
  activeFilters.value.equipment.length ? activeFilters.value.equipment : undefined,
)

function viewRecipe(id: number) {
  router.push({ name: 'recipe', params: { id } })
}

function goHome() {
  router.push({ name: 'home' })
}

// "Back" button on the details page: same as the browser's back button when the user
// came from this site, otherwise (page opened from a link) go to the home page
function goBack() {
  if (window.history.state?.back) router.back()
  else goHome()
}

function toggleSelect(id: number) {
  const index = selectedIds.value.indexOf(id)
  if (index === -1) {
    selectedIds.value.push(id)
    logRecipeEvent(id, 'select') // analytics: only when a recipe is added, not removed
  } else {
    selectedIds.value.splice(index, 1)
  }
}

// Nav bar links: go to the home page first if a recipe is open, then scroll to the section
async function goToSection(section: 'search' | 'match' | 'suggest' | 'plan') {
  if (section === 'suggest') {
    await router.push({ name: 'suggest-recipe' })
    return
  }

  if (section === 'plan') {
    await router.push({ name: 'plan' })
    return
  }

  if (isRecipePage.value || isPlanPage.value || isSourcesPage.value) {
    await router.push({ name: 'home' })
    await nextTick()
  }
  if (section === 'search') {
    window.scrollTo({ top: 0, behavior: 'smooth' })
    return
  }
  const id = section === 'match' ? 'match-filter' : 'results'
  document.getElementById(id)?.scrollIntoView({ behavior: 'smooth' })
}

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

// Recipes sorted by rating. Without filters this is the whole order (best rated first, then
// the one with more ratings). With filters the database already ranked by match %, so we only
// use the rating to separate recipes that have the same match %. Equal ratings keep the
// database order (sort is stable).
const sortedRecipes = computed(() => {
  const ratingOf = (id: number) => ratingStats.value[id]?.average ?? 0
  const countOf = (id: number) => ratingStats.value[id]?.count ?? 0

  return [...recipes.value].sort(
    (a, b) =>
      (b.matchPercent ?? 0) - (a.matchPercent ?? 0) ||
      ratingOf(b.id) - ratingOf(a.id) ||
      countOf(b.id) - countOf(a.id),
  )
})

// Recipes shown on screen: the sorted list, narrowed by the search box (recipe names only)
const visibleRecipes = computed(() => {
  const q = searchQuery.value.trim().toLowerCase()
  if (!q) return sortedRecipes.value
  return sortedRecipes.value.filter((recipe) => recipe.title.toLowerCase().includes(q))
})

// ---- Analytics: remember what visitors do (the admin Overview page shows it) ----

// A recipe page was opened. Also runs when the page is opened from a link (/recipe/12).
watch(
  viewedId,
  (id) => {
    if (id !== null && !isAdminPage.value) logRecipeEvent(id, 'view')
  },
  { immediate: true },
)

// A search = the search box and/or the filters. People type and click a lot, so we wait
// until they stop for 1.5 seconds and until the ranked results have arrived, then log once.
let searchLogTimer: ReturnType<typeof setTimeout> | undefined
watch([searchQuery, activeFilters, isRanking], () => {
  clearTimeout(searchLogTimer)
  if (isAdminPage.value || isRanking.value) return

  const query = searchQuery.value.trim()
  if (!query && !hasActiveFilters.value) return

  searchLogTimer = setTimeout(() => {
    logSearch({
      query,
      ingredients: activeFilters.value.ingredients,
      equipment: activeFilters.value.equipment,
      mealtime: activeFilters.value.mealtime,
      resultCount: visibleRecipes.value.length, // 0 = the visitor found nothing
    })
  }, 1500)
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
    recipesLoaded.value = true
    if (hasActiveFilters.value) rankRecipes()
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

  selectedIds.value = selectedIds.value.filter((id) => allRecipes.value.some((r) => r.id === id))

  recipesLoaded.value = true

  await loadRecipeFilters()

  loadIngredientsCategories()
  loadMealtime()
  loadEquipment()
  loadRatingStats()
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

// Load the average rating of every recipe (also called again after the user rates a recipe)
async function loadRatingStats() {
  try {
    ratingStats.value = await fetchRatingStats()
  } catch (error) {
    console.error('Could not load ratings:', error)
  }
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
  <AdminPage v-if="isAdminPage" />

  <!-- public site: shown once the router has read the address (avoids a flash on /admin) -->
  <template v-else-if="routerReady">
    <NavBar :selected-count="selectedIds.length" :on-recipe-page="isRecipePage" :on-plan-page="isPlanPage"
      :on-suggest-page="isSuggestPage" :on-sources-page="isSourcesPage" @home="goHome" @goto="goToSection" />

    <!-- Suggest Recipe page -->
    <SuggestRecipe v-if="isSuggestPage" :ingredients="ingredientsCategories" :mealtimes="mealtimes"
      :equipment="equipmentOptions" />

    <!-- Sources & credits page -->
    <SourcesPage v-else-if="isSourcesPage" :recipes="allRecipes" />

    <!-- Plan meals page -->
    <PlanMeals v-else-if="isPlanPage" :recipes="allRecipes" :selected-ids="selectedIds"
      :have-ingredients="haveIngredients" @remove="toggleSelect" @open="viewRecipe" @browse="goHome" />

    <!-- Home/Recipe pages -->
    <template v-else>
      <HeroSection v-show="!isRecipePage" v-model="searchQuery" @search="scrollToResults" />

      <div class="main-layout">
        <MatchFilter id="match-filter" v-show="!isRecipePage" :ingredients="ingredientsCategories"
          :mealtimes="mealtimes" :equipment="equipmentOptions" :initial="activeFilters" @find-matches="findMatches" />

        <RecipeDetail v-if="viewedRecipe" :recipe="viewedRecipe" :selected-ids="selectedIds"
          :match-percent="viewedRecipe.matchPercent" :have-ingredients="haveIngredients" :have-equipment="haveEquipment"
          :rating-stats="ratingStats[viewedRecipe.id]" @toggle-select="toggleSelect" @rated="loadRatingStats"
          @back="goBack" />

        <!-- opened by address (/recipe/12) before the recipes arrived, or the id does not exist -->
        <p v-else-if="isRecipePage" class="recipes-subtitle" style="grid-column: 1 / -1" role="status">
          <template v-if="!recipesLoaded">Loading recipe...</template>
          <template v-else>
            We could not find this recipe.
            <button type="button" class="retry-button" @click="goHome">Back to all recipes</button>
          </template>
        </p>

        <section v-show="!isRecipePage">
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
          <p v-if="isRanking" class="recipes-subtitle" role="status">
            Finding your best matches...
          </p>
          <p v-else-if="rankError" class="recipes-subtitle recipes-error" role="alert">
            {{ rankError }}
            <button type="button" class="retry-button" @click="rankRecipes">Try again</button>
          </p>
          <p v-else-if="!visibleRecipes.length" class="recipes-subtitle">{{ emptyMessage }}</p>

          <div class="recipe-grid" :class="{ 'is-loading': isRanking }">
            <RecipeCard v-for="recipe in visibleRecipes" :key="recipe.id" :recipe="recipe"
              :selected="selectedIds.includes(recipe.id)" :rating="ratingStats[recipe.id]" @open="viewRecipe"
              @toggle-select="toggleSelect" />
          </div>
        </section>
      </div>
    </template>

    <SiteFooter @sources="goToSources" />
  </template>
</template>

<style scoped src="./assets/styles/pages/home.css"></style>
