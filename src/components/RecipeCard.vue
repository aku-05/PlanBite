<script setup lang="ts">
export interface Recipe {
  id: number
  title: string
  image: string | null
  minutes: number
  kcal: number | null
}

defineProps<{ recipe: Recipe; selected?: boolean }>()
defineEmits<{ open: [id: number]; toggleSelect: [id: number] }>()
</script>

<template>
  <article class="recipe-card" :class="{ selected }">
    <button type="button" class="recipe-link" @click="$emit('open', recipe.id)">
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
    </button>

    <span v-if="selected" class="selected-badge">✓ Selected</span>

    <button
      type="button"
      class="select-mark"
      :class="{ on: selected }"
      :aria-pressed="selected"
      :aria-label="selected ? 'Remove from selected' : 'Add to selected'"
      @click="$emit('toggleSelect', recipe.id)"
    >
      {{ selected ? '✓' : '+' }}
    </button>
  </article>
</template>

<style scoped src="../assets/styles/components/recipe-card.css"></style>