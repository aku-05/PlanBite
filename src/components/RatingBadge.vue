<script setup lang="ts">
import type { RatingStats } from '@/lib/ratings'

defineProps<{ stats?: RatingStats }>()
</script>

<template>
  <p class="rating-badge">
    <template v-if="stats && stats.count > 0">
      <span class="rating-star" aria-hidden="true">★</span>
      <strong>{{ stats.average.toFixed(1) }}</strong>
      <span>({{ stats.count }} {{ stats.count === 1 ? 'rating' : 'ratings' }})</span>
    </template>
    <span v-else>No ratings yet</span>
  </p>
</template>

<style scoped src="../assets/styles/components/rating-badge.css"></style>
