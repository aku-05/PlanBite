<script setup lang="ts">
import { ref, computed, onMounted, onBeforeUnmount } from 'vue'

// A line chart with one line per series. Move the mouse over it to read the values of a day.
const props = defineProps<{
  labels: string[] // one text per day, e.g. "Oct 22"
  series: { key: string; label: string; color: string; values: number[] }[]
}>()

// The drawing is as wide as its card (measured below) and has a fixed small height,
// so the text and dots keep their normal size on any screen.
const root = ref<HTMLElement | null>(null)
const width = ref(640)
const height = 180
const pad = { left: 30, right: 12, top: 8, bottom: 24 }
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

const hovered = ref<number | null>(null)

// the lines go up to a round number (4, 8, 12 ...) so the grid lines stay readable
const step = computed(() => {
  const biggest = Math.max(0, ...props.series.flatMap((line) => line.values))
  return Math.max(1, Math.ceil(biggest / 4))
})
const yMax = computed(() => step.value * 4)
const gridValues = computed(() => [0, 1, 2, 3, 4].map((n) => n * step.value))

const hasData = computed(() => props.series.some((line) => line.values.some((value) => value > 0)))

function x(index: number) {
  const count = props.labels.length
  return pad.left + (count > 1 ? (index / (count - 1)) * plotWidth.value : plotWidth.value / 2)
}
function y(value: number) {
  return pad.top + plotHeight - (value / yMax.value) * plotHeight
}

function pathOf(values: number[]) {
  return values.map((value, index) => `${index === 0 ? 'M' : 'L'}${x(index)},${y(value)}`).join(' ')
}

// only show about 6 labels under the chart, otherwise they overlap
const labelEvery = computed(() => Math.max(1, Math.ceil(props.labels.length / 6)))
</script>

<template>
  <div ref="root" class="line-chart">
    <ul class="chart-legend">
      <li v-for="line in series" :key="line.key">
        <span class="legend-dot" :style="{ background: line.color }"></span>{{ line.label }}
      </li>
    </ul>

    <!-- readout of the day under the mouse -->
    <p class="chart-readout" aria-live="polite">
      <template v-if="hovered !== null">
        <strong>{{ labels[hovered] }}</strong>
        <span v-for="line in series" :key="line.key">
          {{ line.label }}: <b>{{ line.values[hovered] }}</b>
        </span>
      </template>
      <template v-else>Move over the chart to see a day.</template>
    </p>

    <svg
      :width="width"
      :height="height"
      :viewBox="`0 0 ${width} ${height}`"
      role="img"
      aria-label="Activity per day"
      @mouseleave="hovered = null"
    >
      <!-- grid lines and numbers on the left -->
      <g v-for="value in gridValues" :key="value">
        <line :x1="pad.left" :x2="width - pad.right" :y1="y(value)" :y2="y(value)" class="grid" />
        <text :x="pad.left - 6" :y="y(value) + 3" class="axis" text-anchor="end">{{ value }}</text>
      </g>

      <!-- days under the chart -->
      <template v-for="(label, index) in labels" :key="label">
        <text
          v-if="index % labelEvery === 0"
          :x="x(index)"
          :y="height - 8"
          class="axis"
          text-anchor="middle"
        >
          {{ label }}
        </text>
      </template>

      <!-- the lines -->
      <path
        v-for="line in series"
        :key="line.key"
        :d="pathOf(line.values)"
        :stroke="line.color"
        fill="none"
        stroke-width="2.5"
        stroke-linejoin="round"
        stroke-linecap="round"
      />

      <!-- marker for the hovered day -->
      <g v-if="hovered !== null">
        <line :x1="x(hovered)" :x2="x(hovered)" :y1="pad.top" :y2="pad.top + plotHeight" class="cursor" />
        <circle
          v-for="line in series"
          :key="line.key"
          :cx="x(hovered)"
          :cy="y(line.values[hovered] ?? 0)"
          r="4"
          :fill="line.color"
        />
      </g>

      <!-- invisible columns that catch the mouse -->
      <rect
        v-for="(label, index) in labels"
        :key="'hit-' + label"
        :x="x(index) - plotWidth / Math.max(labels.length, 1) / 2"
        :y="pad.top"
        :width="plotWidth / Math.max(labels.length, 1)"
        :height="plotHeight"
        fill="transparent"
        @mouseenter="hovered = index"
      />
    </svg>

    <p v-if="!hasData" class="chart-empty">No activity in this period yet.</p>
  </div>
</template>

<style scoped src="../assets/styles/components/admin-line-chart.css"></style>
