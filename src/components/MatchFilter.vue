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
  initial?: Filters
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
// What the user has picked (starts from the saved picks)
const pickedIngredients = ref<string[]>([...(props.initial?.ingredients ?? [])])
const pickedMealtime = ref<string | null>(props.initial?.mealtime ?? null)
const pickedEquipment = ref<string[]>([...(props.initial?.equipment ?? [])])
const showAllEquipment = ref(false)
const showAllCategories = ref(false)

// Which category panels are open, and which show their full list
const openCategories = ref<string[]>([])
const fullCategories = ref<string[]>([])

// Group ingredient names under their category
const ingredientsByCategory = computed(() =>
  categories.value.map((name) => ({
    name,
    items: allIngredients.value.filter((i) => i.category === name).map((i) => i.name),
  })),
)

const shownCategories = computed(() =>
  showAllCategories.value ? ingredientsByCategory.value : ingredientsByCategory.value.slice(0, 5),
)
const hiddenCountCategories = computed(() => Math.max(ingredientsByCategory.value.length - 5, 0))

// Items shown in a category: first 5, or all after "Show all"
function visibleItems(category: { name: string; items: string[] }) {
  return fullCategories.value.includes(category.name) ? category.items : category.items.slice(0, 5)
}

// Search results: ingredients matching the text that aren't picked yet
const suggestions = computed(() => {
  const text = ingredientSearch.value.trim().toLowerCase()
  if (!text) return []
  return allIngredients.value
    .map((i) => i.name)
    .filter((name) => name.toLowerCase().includes(text) && !pickedIngredients.value.includes(name))
    .slice(0, 8)
})

function addFromSearch(name: string) {
  pickedIngredients.value.push(name)
  ingredientSearch.value = ''
}

// Determine which equipment to show based on search, picked status, and whether to show all
const shownEquipment = computed(() =>
  showAllEquipment.value ? equipmentOptions.value : equipmentOptions.value.slice(0, 5),
)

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

// Clear all picked ingredients, mealtime, equipment, and category
function clearAll() {
  pickedIngredients.value = []
  pickedMealtime.value = null
  pickedEquipment.value = []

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

      <input v-model="ingredientSearch" class="ingredient-input" type="text" placeholder="+ Add an ingredient" />

      <!-- matches appear while typing -->
      <ul v-if="suggestions.length" class="suggestions">
        <li v-for="name in suggestions" :key="name">
          <button type="button" @click="addFromSearch(name)">{{ name }}</button>
        </li>
      </ul>
      <p v-else-if="ingredientSearch.trim()" class="no-results">No ingredients found.</p>

      <!-- selected ingredients, below the search -->
      <div v-if="pickedIngredients.length" class="chip-list">
        <FilterChip v-for="name in pickedIngredients" :key="name" :label="name" active
          @toggle="toggleItem(pickedIngredients, name)" />
      </div>
    </section>

    <section class="filter-group">
      <h3>Add by category</h3>

      <details v-for="category in shownCategories" :key="category.name" class="category"
        :open="openCategories.includes(category.name)" @toggle="
          ($event.target as HTMLDetailsElement).open
            ? !openCategories.includes(category.name) && openCategories.push(category.name)
            : (openCategories = openCategories.filter((n) => n !== category.name))
          ">
        <summary>{{ category.name }}</summary>

        <label v-for="name in visibleItems(category)" :key="name" class="ingredient-row">
          <input type="checkbox" :checked="pickedIngredients.includes(name)"
            @change="toggleItem(pickedIngredients, name)" />
          <span>{{ name }}</span>
          <span v-if="pickedIngredients.includes(name)" class="added">Added</span>
        </label>

        <button v-if="category.items.length > 5" type="button" class="show-more-button" @click="
          fullCategories.includes(category.name)
            ? (fullCategories = fullCategories.filter((n) => n !== category.name))
            : fullCategories.push(category.name)
          ">
          {{ fullCategories.includes(category.name) ? 'Show fewer' : `Show all ${category.name.toLowerCase()}` }}
        </button>
      </details>

      <button v-if="hiddenCountCategories > 0" type="button" class="show-more-button"
        @click="showAllCategories = !showAllCategories">
        {{ showAllCategories ? 'Show fewer categories' : `Show ${hiddenCountCategories} more categories` }}
      </button>
    </section>

    <section class="filter-group">
      <h3>Mealtime</h3>
      <div class="chip-list">
        <FilterChip v-for="name in mealtimes" :key="name" :label="name" :active="pickedMealtime === name"
          @toggle="toggleMealtime(name)" />
      </div>
    </section>

    <section class="filter-group">
      <h3>Equipment available</h3>
      <div class="chip-list">
        <FilterChip v-for="name in shownEquipment" :key="name" :label="name" :active="pickedEquipment.includes(name)"
          @toggle="toggleItem(pickedEquipment, name)" />
      </div>
      <button v-if="canToggleEquipment" type="button" class="show-more-button"
        @click="showAllEquipment = !showAllEquipment">
        {{ showAllEquipment ? 'Show fewer' : `Show ${hiddenCountEquipment} more equipment` }}
      </button>
    </section>

    <button type="button" class="primary-button find-button" @click="findMatches">
      Find my best matches
    </button>
  </aside>
</template>

<style scoped src="../assets/styles/components/match-filter.css"></style>
