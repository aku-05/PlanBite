<script setup lang="ts">
import { ref, computed, onMounted } from 'vue'
import { supabase } from './lib/supabase'
import NavBar from '@/components/NavBar.vue'
import HeroSection from '@/components/HeroSection.vue'
import MatchFilter from '@/components/MatchFilter.vue'
import RecipeCard, { type Recipe } from '@/components/RecipeCard.vue'

const recipes = ref<Recipe[]>([])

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
})

function findMatches(filters: unknown) {
  console.log('filters:', filters)
}
</script>

<template>
  <NavBar :selected-count="3" />
  <HeroSection :image="heroImage" />

  <div class="main-layout">
    <MatchFilter @find-matches="findMatches" />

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