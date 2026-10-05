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

const recipes = ref<Recipe[]>([])
const ingredientsCategories = ref<Ingredients[]>([])
const mealtimes = ref<Mealtime[]>([])
const equipmentOptions = ref<Equipment[]>([])

// The big photo at the top uses the first recipe that has a picture
const heroImage = computed(() => recipes.value.find((recipe) => recipe.image)?.image ?? null)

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

  recipes.value = data.map((row) => ({
    id: row.id,
    title: row.name,
    image: row.image_url,
    minutes: row.prep_minutes,
    kcal: row.calories,
  }))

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

// Function called when the user finds matches in the MatchFilter component
function findMatches(filters: unknown) {
  console.log('filters:', filters)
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
</script>

<template>
  <NavBar :selected-count="3" />
  <HeroSection :image="heroImage" />

  <div class="main-layout">
    <MatchFilter
      :ingredients="ingredientsCategories"
      :mealtimes="mealtimes"
      :equipment="equipmentOptions"
      @find-matches="findMatches"
    />
    <section>
      <h2 class="recipes-title">Start with something delicious</h2>
      <p class="recipes-subtitle">Seasonal ideas while you build your ingredient match.</p>
      <div class="recipe-grid">
        <RecipeCard v-for="recipe in recipes" :key="recipe.id" :recipe="recipe" />
      </div>
    </section>
  </div>
</template>

<style scoped src="./assets/styles/pages/home.css"></style>
