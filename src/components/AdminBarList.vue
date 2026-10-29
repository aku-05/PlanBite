<script setup lang="ts">
import { computed } from 'vue'

// A list of horizontal bars: "Breakfast ████████ 8". Used for rankings and counts.
const props = defineProps<{
  items: { name: string; count: number }[]
  color?: string
  emptyText?: string
}>()

// the biggest value fills the whole bar, the others are shown relative to it
const max = computed(() => Math.max(1, ...props.items.map((item) => item.count)))
</script>

<template>
  <ul v-if="items.length" class="bar-list">
    <li v-for="item in items" :key="item.name">
      <span class="bar-label" :title="item.name">{{ item.name }}</span>
      <span class="bar-track">
        <span
          class="bar-fill"
          :style="{ width: (item.count / max) * 100 + '%', background: color }"
        ></span>
      </span>
      <span class="bar-value">{{ item.count }}</span>
    </li>
  </ul>
  <p v-else class="bar-empty">{{ emptyText ?? 'Nothing to show yet.' }}</p>
</template>

<style scoped src="../assets/styles/components/admin-bar-list.css"></style>
