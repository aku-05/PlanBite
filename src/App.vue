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
import RecipeDetail from '@/components/RecipeDetail.vue'
import AdminPage from '@/components/AdminPage.vue'

// Anyone who opens localhost:5173/admin sees the admin login instead of the public site
const isAdminPage = window.location.pathname.startsWith('/admin')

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

const viewedId = ref<number | null>(null) // recipe being viewed (null = home page)
const selectedIds = ref<number[]>([]) // recipes chosen with the + buttons

const viewedRecipe = computed(
  () => allRecipes.value.find((recipe) => recipe.id === viewedId.value) ?? null,
)

function viewRecipe(id: number) {
  viewedId.value = id
  window.scrollTo(0, 0)
}

function goHome() {
  viewedId.value = null
  window.scrollTo(0, 0)
}

function toggleSelect(id: number) {
  const index = selectedIds.value.indexOf(id)
  if (index === -1) selectedIds.value.push(id)
  else selectedIds.value.splice(index, 1)
}

function scrollToResults() {
  document.getElementById('results')?.scrollIntoView({ behavior: 'smooth' })
}

const filteredRecipes = computed(() =>
  allRecipes.value.filter((recipe) => {
    const recipeFilterData = recipeFiltersById.value[recipe.id]
    if (!recipeFilterData) return false

    const hasMealTimeMatch =
      !activeFilters.value.mealtime || recipeFilterData.mealtime === activeFilters.value.mealtime
    if (!hasMealTimeMatch) return false

    const hasIngredientsMatch = activeFilters.value.ingredients.every((ingredientName) =>
      recipeFilterData.ingredients.includes(ingredientName),
    )
    if (!hasIngredientsMatch) return false

    const hasEquipmentMatch = activeFilters.value.equipment.every((equipmentName) =>
      recipeFilterData.equipment.includes(equipmentName),
    )

    return hasEquipmentMatch
  }),
)

// The big photo at the top uses the first recipe that has a picture
const heroImage = computed(
  () => filteredRecipes.value.find((recipe) => recipe.image)?.image ?? null,
)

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

// Function called when the user finds matches in the MatchFilter component
function findMatches(filters: Filters) {
  activeFilters.value = filters
  recipes.value = filteredRecipes.value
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

  <template v-else>
    <NavBar :selected-count="selectedIds.length" @home="goHome" />

    <HeroSection
      v-show="!viewedRecipe"
      :image="heroImage"
      v-model="searchQuery"
      @search="scrollToResults"
    />

    <div class="main-layout">
      <MatchFilter
        v-show="!viewedRecipe"
        :ingredients="ingredientsCategories"
        :mealtimes="mealtimes"
        :equipment="equipmentOptions"
        @find-matches="findMatches"
      />

      <RecipeDetail
        v-if="viewedRecipe"
        :recipe="viewedRecipe"
        :selected-ids="selectedIds"
        @toggle-select="toggleSelect"
        @back="goHome"
      />

      <section v-show="!viewedRecipe">
        <h2 id="results" class="recipes-title">Start with something delicious</h2>
        <p class="recipes-subtitle">Seasonal ideas while you build your ingredient match.</p>

        <p v-if="!visibleRecipes.length" class="recipes-subtitle">No recipes match your search.</p>

        <div class="recipe-grid">
          <RecipeCard
            v-for="recipe in visibleRecipes"
            :key="recipe.id"
            :recipe="recipe"
            :selected="selectedIds.includes(recipe.id)"
            @open="viewRecipe"
            @toggle-select="toggleSelect"
          />
        </div>
      </section>
    </div>
  </template>
</template>

<style scoped src="./assets/styles/pages/home.css"></style>