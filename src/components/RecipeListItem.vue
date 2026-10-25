<script setup lang="ts">
import type { Recipe } from '@/components/RecipeCard.vue'

defineProps<{ recipe: Recipe; position: number; selected: boolean }>()
</script>

<template>
  <RouterLink :to="`/recipe/${recipe.id}`" class="list-item" :class="{ selected }">
    <span class="list-number">{{ String(position).padStart(2, '0') }}</span>
    <img v-if="recipe.image" :src="recipe.image" alt="" class="list-image" />
    <div v-else class="list-image" />
    <div class="list-text">
      <strong>{{ recipe.title }}</strong>
      <span>{{ recipe.minutes }} min<template v-if="recipe.kcal"> · {{ recipe.kcal }} kcal</template></span>
    </div>
    <span class="list-mark" aria-hidden="true">{{ selected ? '✓' : '+' }}</span>
  </RouterLink>
</template>

<style scoped src="../assets/styles/components/recipe-list-item.css"></style>