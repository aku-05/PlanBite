<script setup lang="ts">
import { ref } from 'vue'

defineProps<{ image?: string | null }>()
const searchText = ref('')
const popularSearches = ['15-minute', 'High protein', 'One-pan']

function searchRecipes() {
  // Later this will call Supabase
  console.log('search:', searchText.value)
}
</script>

<template>
  <section class="hero">
    <div>
      <p class="hero-tag"><span class="hero-dot" /> Use what you have. Eat something great.</p>
      <h1>What can we make tonight?</h1>
      <p class="hero-subtitle">
        Search recipes or match your ingredients and kitchen equipment.<br />
        PlanBite ranks the most compatible meals first — no account, no friction.
      </p>

      <form class="search-box" role="search" @submit.prevent="searchRecipes">
        <input
          v-model="searchText"
          type="search"
          placeholder="Search by recipe, cuisine, or craving"
        />
        <button class="primary-button" type="submit">Search recipes</button>
      </form>

      <div class="popular">
        <span>Popular:</span>
        <button
          v-for="item in popularSearches"
          :key="item"
          type="button"
          class="popular-chip"
          @click="searchText = item"
        >
          {{ item }}
        </button>
      </div>
    </div>

    <div class="hero-image" :style="image ? { backgroundImage: 'url(' + image + ')' } : undefined">
      <div class="match-badge">
        <strong>96% match</strong>
        <span>8 of 9 ingredients ready</span>
      </div>
    </div>
  </section>
</template>

<style scoped src="../assets/styles/components/hero-section.css"></style>
