<script setup lang="ts">
import { ref, computed } from 'vue'
import FilterChip from './FilterChip.vue'

type Filters = {
  ingredients: string[]
  mealtime: string | null
  equipment: string[]
}

const emit = defineEmits<{ findMatches: [filters: Filters] }>()

// All the options (later these will come from Supabase)
const allIngredients = [
  'Chicken', 'Tomatoes', 'Spinach', 'Rice', 'Garlic', 'Onion', 'Eggs', 'Pasta',
  'Cheese', 'Potatoes', 'Carrots', 'Beans', 'Lemon', 'Mushrooms', 'Peppers',
  'Broccoli', 'Tofu', 'Beef',
]
const categories = ['Produce', 'Proteins', 'Pantry']
const mealtimes = ['Breakfast', 'Lunch', 'Dinner']
const equipmentOptions = ['Stovetop', 'Oven', 'Blender', 'Microwave', 'Slow Cooker', 'Toaster']

// What the user has picked
const ingredientSearch = ref('')
const showAllIngredients = ref(false)
const pickedIngredients = ref<string[]>(['Chicken', 'Tomatoes', 'Spinach'])
const pickedMealtime = ref<string | null>('Dinner')
const pickedEquipment = ref<string[]>(['Stovetop', 'Oven'])

// Ingredient chips to show: filtered by the search box, picked ones first
const shownIngredients = computed(() => {
  const text = ingredientSearch.value.toLowerCase()
  const matching = allIngredients.filter((name) => name.toLowerCase().includes(text))

  const pickedFirst = [...matching].sort(
    (a, b) =>
      Number(pickedIngredients.value.includes(b)) - Number(pickedIngredients.value.includes(a)),
  )

  return showAllIngredients.value ? pickedFirst : pickedFirst.slice(0, 5)
})

const hiddenCount = computed(() => allIngredients.length - 5)

// Add the item to the list if it's not there, remove it if it is
function toggleItem(list: string[], item: string) {
  const index = list.indexOf(item)
  if (index === -1) list.push(item)
  else list.splice(index, 1)
}

function toggleMealtime(name: string) {
  pickedMealtime.value = pickedMealtime.value === name ? null : name
}

function clearAll() {
  pickedIngredients.value = []
  pickedMealtime.value = null
  pickedEquipment.value = []
}

function findMatches() {
  emit('findMatches', {
    ingredients: pickedIngredients.value,
    mealtime: pickedMealtime.value,
    equipment: pickedEquipment.value,
  })
}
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
      <button type="button" class="show-more-button" @click="showAllIngredients = !showAllIngredients">
        {{ showAllIngredients ? 'Show fewer' : `Show ${hiddenCount} more ingredients` }}
      </button>
    </section>

    <section class="filter-group">
      <h3>Browse categories</h3>
      <div class="chip-list">
        <FilterChip v-for="name in categories" :key="name" :label="name" />
      </div>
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
          v-for="name in equipmentOptions"
          :key="name"
          :label="name"
          :active="pickedEquipment.includes(name)"
          @toggle="toggleItem(pickedEquipment, name)"
        />
      </div>
    </section>

    <button type="button" class="primary-button find-button" @click="findMatches">
      Find my best matches
    </button>
  </aside>
</template>

<style scoped src="../assets/styles/components/match-filter.css"></style>
