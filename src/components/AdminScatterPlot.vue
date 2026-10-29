<script setup lang="ts">
import { ref, computed, onMounted, onBeforeUnmount } from 'vue'

// Views (left to right) against average rating (bottom to top), one dot per recipe.
// Popular recipes with a low rating end up in the bottom right: those need attention.
const props = defineProps<{
  points: { id: number; name: string; views: number; avg_rating: number; rating_count: number }[]
}>()

// as wide as its card (measured below), fixed small height: text and dots keep their size
const root = ref<HTMLElement | null>(null)
const width = ref(640)
const height = 200
const pad = { left: 34, right: 70, top: 22, bottom: 24 }
const plotWidth = computed(() => Math.max(width.value - pad.left - pad.right, 50))
const plotHeight = height - pad.top - pad.bottom

let observer: ResizeObserver | undefined
onMounted(() => {
  if (!root.value) return
  width.value = root.value.clientWidth || width.value
  observer = new ResizeObserver(() => {
    if (root.value) width.value = root.value.clientWidth || width.value
  })
  observer.observe(root.value)
})
onBeforeUnmount(() => observer?.disconnect())

const xMax = computed(() => Math.max(5, ...props.points.map((point) => point.views)))

function x(views: number) {
  return pad.left + (views / xMax.value) * plotWidth.value
}
// ratings go from 1 to 5 stars
function y(rating: number) {
  return pad.top + plotHeight - ((rating - 1) / 4) * plotHeight
}
// bigger dot = more ratings, so a lonely 5 stars looks less certain than twenty 5 stars
function radius(count: number) {
  return 4 + Math.min(Math.sqrt(count) * 1.2, 5)
}
// a few dots can carry their name, many dots would overlap
const showNames = computed(() => props.points.length <= 10)
</script>

<template>
  <div ref="root" class="scatter">
    <svg :width="width" :height="height" :viewBox="`0 0 ${width} ${height}`" role="img" aria-label="Views against average rating">
      <g v-for="stars in [1, 2, 3, 4, 5]" :key="stars">
        <line :x1="pad.left" :x2="pad.left + plotWidth" :y1="y(stars)" :y2="y(stars)" class="grid" />
        <text :x="pad.left - 6" :y="y(stars) + 3" class="axis" text-anchor="end">{{ stars }}★</text>
      </g>

      <text :x="pad.left" :y="height - 6" class="axis">0 views</text>
      <text :x="pad.left + plotWidth" :y="height - 6" class="axis" text-anchor="end">{{ xMax }} views</text>

      <g v-for="point in points" :key="point.id">
        <circle
          :cx="x(point.views)"
          :cy="y(point.avg_rating)"
          :r="radius(point.rating_count)"
          class="dot"
          :class="{ low: point.avg_rating < 3.5 }"
        >
          <title>{{ point.name }}: {{ point.views }} views, {{ point.avg_rating }}★ ({{ point.rating_count }} ratings)</title>
        </circle>
        <text
          v-if="showNames"
          :x="x(point.views)"
          :y="y(point.avg_rating) - radius(point.rating_count) - 4"
          class="dot-label"
          :text-anchor="x(point.views) < 80 ? 'start' : 'middle'"
        >
          {{ point.name }}
        </text>
      </g>
    </svg>
    <p v-if="!points.length" class="scatter-empty">Rated recipes will appear here.</p>
  </div>
</template>

<style scoped src="../assets/styles/components/admin-scatter-plot.css"></style>
