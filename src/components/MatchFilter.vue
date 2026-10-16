<script setup lang="ts">
import { ref, computed, watch } from 'vue'
import FilterChip from './FilterChip.vue'

export interface Ingredients {
  id: number
  name: string
  category: string
}

export interface Mealtime {
  id: number
  name: string
}

export interface Equipment {
  id: number
  name: string
}

export type Filters = {
  ingredients: string[]
  mealtime: string | null
  equipment: string[]
}

const props = defineProps<{
  ingredients?: Ingredients[]
  mealtimes?: Mealtime[]
  equipment?: Equipment[]
}>()

const emit = defineEmits<{ findMatches: [filters: Filters] }>()

const allIngredients = computed(() => props.ingredients ?? [])
const categories = computed(() => {
  const loadedCategories = props.ingredients?.map((ingredient) => ingredient.category) ?? []
  if (loadedCategories.length === 0) return ['Produce', 'Proteins', 'Pantry']

  return [...new Set(loadedCategories)].sort((a, b) => a.localeCompare(b))
})
const mealtimes = computed(() => props.mealtimes?.map((mealtime) => mealtime.name) ?? [])
const equipmentOptions = computed(() => props.equipment?.map((equipment) => equipment.name) ?? [])

// What the user has picked
const ingredientSearch = ref('')
const showAllIngredients = ref(false)
const pickedIngredients = ref<string[]>([])
const pickedMealtime = ref<string | null>(null)
const pickedEquipment = ref<string[]>([])
const showAllEquipment = ref(false)
const pickedCategory = ref<string | null>(null)
const showAllCategories = ref(false)

// Compute the list of ingredient names that match the current search text, selected category, and picked status
const filteredIngredientNames = computed(() => {
  const text = ingredientSearch.value.toLowerCase()
  const matching = allIngredients.value
    .filter((ingredient) => !pickedCategory.value || ingredient.category === pickedCategory.value)
    .map((ingredient) => ingredient.name)
    .filter((name) => name.toLowerCase().includes(text))

  const pickedFirst = [...matching].sort(
    (a, b) =>
      Number(pickedIngredients.value.includes(b)) - Number(pickedIngredients.value.includes(a)),
  )

  return pickedFirst
})

// function to determine which ingredients to show based on search, category, and picked status
const shownIngredients = computed(() =>
  showAllIngredients.value
    ? filteredIngredientNames.value
    : filteredIngredientNames.value.slice(0, 5),
)

const shownCategories = computed(() =>
  showAllCategories.value ? categories.value : categories.value.slice(0, 5),
)

// Determine which equipment to show based on search, picked status, and whether to show all
const shownEquipment = computed(() =>
  showAllEquipment.value ? equipmentOptions.value : equipmentOptions.value.slice(0, 5),
)

// Number of hidden items, only show first 5 by default
const hiddenCountIngredients = computed(() => Math.max(filteredIngredientNames.value.length - 5, 0))
const hiddenCountCategories = computed(() => Math.max(categories.value.length - 5, 0))
const hiddenCountEquipment = computed(() => Math.max(equipmentOptions.value.length - 5, 0))
const canToggleEquipment = computed(() => equipmentOptions.value.length > 5)

// Toggle an item in a list: add it if it's not there, remove it if it is
function toggleItem(list: string[], item: string) {
  const index = list.indexOf(item)
  if (index === -1) list.push(item)
  else list.splice(index, 1)
}

// Toggle the picked mealtime between the selected one and null
function toggleMealtime(name: string) {
  pickedMealtime.value = pickedMealtime.value === name ? null : name
}

// Toggle the picked category between the selected one and null
function toggleCategory(name: string) {
  pickedCategory.value = pickedCategory.value === name ? null : name
}

// Clear all picked ingredients, mealtime, equipment, and category
function clearAll() {
  pickedIngredients.value = []
  pickedMealtime.value = null
  pickedEquipment.value = []
  pickedCategory.value = null

  emitCurrentFilters()
}

// Emit the findMatches event with the currently picked ingredients, mealtime, and equipment to the parent component
function emitCurrentFilters() {
  emit('findMatches', {
    ingredients: pickedIngredients.value,
    mealtime: pickedMealtime.value,
    equipment: pickedEquipment.value,
  })
}

function findMatches() {
  emitCurrentFilters()
}

watch([pickedIngredients, pickedMealtime, pickedEquipment], () => {
  emitCurrentFilters()
}, { deep: true })
</script>

<template>
  <aside class="filters" aria-label="Build your match">
    <div class="filters-header">
      <h2>Build your match</h2>
      <button type="button" class="clear-button" @click="clearAll">Clear all</button>
    </div>

    <section class="filter-group">
      <h3>Ingredients you have</h3>
      <input
        v-model="ingredientSearch"
        class="ingredient-input"
        type="text"
        placeholder="Add an ingredient"
      />
      <div class="chip-list">
        <FilterChip
          v-for="name in shownIngredients"
          :key="name"
          :label="name"
          :active="pickedIngredients.includes(name)"
          @toggle="toggleItem(pickedIngredients, name)"
        />
      </div>
      <button
        type="button"
        class="show-more-button"
        @click="showAllIngredients = !showAllIngredients"
      >
        {{ showAllIngredients ? 'Show fewer' : `Show ${hiddenCountIngredients} more ingredients` }}
      </button>
    </section>

    <section class="filter-group">
      <h3>Browse categories</h3>
      <div class="chip-list">
        <FilterChip
          v-for="name in shownCategories"
          :key="name"
          :label="name"
          :active="pickedCategory === name"
          @toggle="toggleCategory(name)"
        />
      </div>
      <button
        type="button"
        class="show-more-button"
        @click="showAllCategories = !showAllCategories"
      >
        {{ showAllCategories ? 'Show fewer' : `Show ${hiddenCountCategories} more categories` }}
      </button>
    </section>

    <section class="filter-group">
      <h3>Mealtime</h3>
      <div class="chip-list">
        <FilterChip
          v-for="name in mealtimes"
          :key="name"
          :label="name"
          :active="pickedMealtime === name"
          @toggle="toggleMealtime(name)"
        />
      </div>
    </section>

    <section class="filter-group">
      <h3>Equipment available</h3>
      <div class="chip-list">
        <FilterChip
          v-for="name in shownEquipment"
          :key="name"
          :label="name"
          :active="pickedEquipment.includes(name)"
          @toggle="toggleItem(pickedEquipment, name)"
        />
      </div>
      <button
        v-if="canToggleEquipment"
        type="button"
        class="show-more-button"
        @click="showAllEquipment = !showAllEquipment"
      >
        {{ showAllEquipment ? 'Show fewer' : `Show ${hiddenCountEquipment} more equipment` }}
      </button>
    </section>

    <button type="button" class="primary-button find-button" @click="findMatches">
      Find my best matches
    </button>
  </aside>
</template>

<style scoped src="../assets/styles/components/match-filter.css"></style>
