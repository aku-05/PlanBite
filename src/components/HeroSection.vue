<script setup lang="ts">
import { ref, watch } from 'vue'

const props = defineProps<{ image?: string | null; modelValue?: string }>()
const emit = defineEmits<{ (e: 'update:modelValue', value: string): void; (e: 'search'): void }>()

const searchText = ref(props.modelValue ?? '')
const popularSearches = ['15-minute', 'High protein', 'One-pan']

// keep the parent in sync as the user types
watch(searchText, (value) => emit('update:modelValue', value))
// keep the box in sync if the parent changes the value
watch(() => props.modelValue, (value) => {
  if (value !== undefined && value !== searchText.value) searchText.value = value
})

function searchRecipes() {
  emit('update:modelValue', searchText.value)
  emit('search')
}

function pickPopular(item: string) {
  searchText.value = item
  searchRecipes()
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
        <input v-model="searchText" type="search" placeholder="Search by recipe or ingredient" />
        <button class="primary-button" type="submit">Search recipes</button>
      </form>

      <div class="popular">
        <span>Popular:</span>
        <button v-for="item in popularSearches" :key="item" type="button" class="popular-chip"
          @click="pickPopular(item)">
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
