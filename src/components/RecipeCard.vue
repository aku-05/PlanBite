<script setup lang="ts">
export interface Recipe {
  id: number
  title: string
  image: string | null
  minutes: number
  kcal: number | null
}

defineProps<{ recipe: Recipe }>()
</script>

<template>
  <article>
    <img
      v-if="recipe.image"
      :src="recipe.image"
      :alt="recipe.title"
      class="recipe-image"
      loading="lazy"
    />
    <div v-else class="recipe-image" />
    <h3 class="recipe-title">{{ recipe.title }}</h3>
    <p class="recipe-info">
      {{ recipe.minutes }} min<span v-if="recipe.kcal"> · {{ recipe.kcal }} kcal</span>
    </p>
  </article>
</template>

<style scoped src="../assets/styles/components/recipe-card.css"></style>
