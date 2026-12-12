<script setup lang="ts">
import RatingBadge from '@/components/RatingBadge.vue'
import type { RatingStats } from '@/lib/ratings'

export interface Recipe {
  id: number
  title: string
  image: string | null
  minutes: number
  kcal: number | null
  // Only set when the recipes come back ranked from the database
  matchPercent?: number
  ingredientsMatched?: number
  ingredientsTotal?: number
  missingIngredients?: string[]
  missingEquipment?: string[]
}

defineProps<{ recipe: Recipe; selected?: boolean; rating?: RatingStats }>()
defineEmits<{ open: [id: number]; toggleSelect: [id: number] }>()

// Show at most 3 names so the card stays small: "Cheese, Tomato, Salt +2 more"
function shortList(names: string[]) {
  const shown = names.slice(0, 3).join(', ')
  return names.length > 3 ? `${shown} +${names.length - 3} more` : shown
}
</script>

<template>
  <article class="recipe-card" :class="{ selected }">
    <!-- photo + text open the details page -->
    <button type="button" class="recipe-link" @click="$emit('open', recipe.id)">
      <div class="recipe-image-wrap">
        <img
          :src="recipe.image || '/images/default-recipe.svg'"
          :alt="recipe.title"
          class="recipe-image"
          loading="lazy"
        />
        <span v-if="recipe.matchPercent !== undefined" class="match-pill">
          {{ recipe.matchPercent }}% match
        </span>
      </div>
      <h3 class="recipe-title">{{ recipe.title }}</h3>
      <p class="recipe-info">
        <span v-if="recipe.minutes">{{ recipe.minutes }} min</span>
        <span v-if="recipe.minutes && recipe.kcal"> · </span>
        <span v-if="recipe.kcal">{{ recipe.kcal }} kcal</span>
      </p>
      <RatingBadge :stats="rating" />
      <p v-if="recipe.ingredientsTotal" class="recipe-info">
        You have {{ recipe.ingredientsMatched }} of {{ recipe.ingredientsTotal }} ingredients
      </p>
      <p v-if="recipe.missingIngredients?.length" class="recipe-missing">
        Missing: {{ shortList(recipe.missingIngredients) }}
      </p>
      <p v-if="recipe.missingEquipment?.length" class="recipe-missing">
        Needs: {{ shortList(recipe.missingEquipment) }}
      </p>
    </button>

    <!-- + / ✓ select button -->
    <button type="button" class="select-mark" :class="{ on: selected }" :aria-pressed="selected"
      :aria-label="selected ? 'Remove from selected' : 'Add to selected'" @click="$emit('toggleSelect', recipe.id)">
      {{ selected ? '✓' : '+' }}
    </button>
  </article>
</template>

<style scoped src="../assets/styles/components/recipe-card.css"></style>
