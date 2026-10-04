<script setup lang="ts">
defineProps<{ label: string; active?: boolean }>()
defineEmits<{ toggle: [] }>()
</script>

<template>
  <button
    type="button"
    class="chip"
    :class="{ active }"
    :aria-pressed="active"
    @click="$emit('toggle')"
  >
    {{ label }}
    <span v-if="active" aria-hidden="true">×</span>
  </button>
</template>

<style scoped src="../assets/styles/components/filter-chip.css"></style>
