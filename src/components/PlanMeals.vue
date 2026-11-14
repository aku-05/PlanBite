<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { supabase } from '@/lib/supabase'
import { dailyLimits } from '@/data/dailyLimits'
import type { Recipe } from '@/components/RecipeCard.vue'

const props = defineProps<{ recipes: Recipe[]; selectedIds: number[] }>()
defineEmits<{ remove: [id: number]; open: [id: number]; browse: [] }>()

// nutrition of one serving of a recipe
type RecipeNutrition = {
  hasData: boolean
  calories: number
  protein: number
  carbs: number
  fat: number
  sodium: number
  saturatedFat: number
  transFat: number
}

const nutritionById = ref<Record<number, RecipeNutrition>>({})
const loadingNutrition = ref(false)
const nutritionError = ref('')
let requestNumber = 0

// the recipes the user picked, in the order they picked them
const selectedRecipes = computed(() =>
  props.selectedIds
    .map((id) => props.recipes.find((recipe) => recipe.id === id))
    .filter((recipe): recipe is Recipe => recipe !== undefined),
)

// Ask Supabase for the nutrition of the selected recipes
async function loadNutrition(ids: number[]) {
  const thisRequest = ++requestNumber

  if (!ids.length) {
    nutritionById.value = {}
    loadingNutrition.value = false
    return
  }

  loadingNutrition.value = true
  nutritionError.value = ''

  const { data, error } = await supabase
    .from('recipes')
    .select('id, calories, protein_g, carbs_g, fat_g, sodium_mg, saturated_fat_g, trans_fat_g')
    .in('id', ids)

  // the picks changed while we waited: this answer is old, ignore it
  if (thisRequest !== requestNumber) return

  loadingNutrition.value = false

  if (error) {
    nutritionError.value = 'Could not load the nutrition: ' + error.message
    return
  }

  nutritionById.value = Object.fromEntries(
    (data ?? []).map((row) => [
      row.id,
      {
        hasData: row.calories !== null,
        calories: Number(row.calories ?? 0),
        protein: Number(row.protein_g ?? 0),
        carbs: Number(row.carbs_g ?? 0),
        fat: Number(row.fat_g ?? 0),
        sodium: Number(row.sodium_mg ?? 0),
        saturatedFat: Number(row.saturated_fat_g ?? 0),
        transFat: Number(row.trans_fat_g ?? 0),
      },
    ]),
  )
}

watch(() => [...props.selectedIds], loadNutrition, { immediate: true })

// All the selected recipes added up (1 serving of each for now)
const totals = computed(() => {
  const sum = { calories: 0, protein: 0, carbs: 0, fat: 0, sodium: 0, saturatedFat: 0, transFat: 0 }

  for (const recipe of selectedRecipes.value) {
    const item = nutritionById.value[recipe.id]
    if (!item) continue
    sum.calories += item.calories
    sum.protein += item.protein
    sum.carbs += item.carbs
    sum.fat += item.fat
    sum.sodium += item.sodium
    sum.saturatedFat += item.saturatedFat
    sum.transFat += item.transFat
  }

  return sum
})

// Recipes that have no nutrition saved, so the user knows the totals are missing something
const recipesWithoutData = computed(() =>
  selectedRecipes.value.filter((recipe) => !nutritionById.value[recipe.id]?.hasData),
)

function whole(value: number) {
  return Math.round(value).toLocaleString()
}

function oneDecimal(value: number) {
  return (Math.round(value * 10) / 10).toString()
}

// Calorie ring: how much of the daily target is used
const ringLength = 2 * Math.PI * 45
const ringOffset = computed(
  () => ringLength * (1 - Math.min(totals.value.calories / dailyLimits.calories, 1)),
)

// Protein / carbs / fat bar: share of the calories (protein 4, carbs 4, fat 9 per gram)
const macros = computed(() => {
  const protein = totals.value.protein * 4
  const carbs = totals.value.carbs * 4
  const fat = totals.value.fat * 9
  const all = protein + carbs + fat || 1

  return [
    { name: 'Protein', grams: oneDecimal(totals.value.protein), percent: (protein / all) * 100, color: 'protein' },
    { name: 'Carbs', grams: oneDecimal(totals.value.carbs), percent: (carbs / all) * 100, color: 'carbs' },
    { name: 'Fat', grams: oneDecimal(totals.value.fat), percent: (fat / all) * 100, color: 'fat' },
  ]
})

// Sodium, saturated fat and trans fat against the daily limit
const limitBars = computed(() => {
  const bars = [
    { name: 'Sodium', value: totals.value.sodium, limit: dailyLimits.sodium, unit: 'mg' },
    { name: 'Saturated fat', value: totals.value.saturatedFat, limit: dailyLimits.saturatedFat, unit: 'g' },
    { name: 'Trans fat', value: totals.value.transFat, limit: dailyLimits.transFat, unit: 'g' },
  ]

  return bars.map((bar) => {
    const percent = (bar.value / bar.limit) * 100
    const show = bar.unit === 'mg' ? whole : oneDecimal
    return {
      name: bar.name,
      valueText: `${show(bar.value)} ${bar.unit}`,
      limitText: `${show(bar.limit)} ${bar.unit}`,
      percent: Math.min(percent, 100),
      // green = fine, orange = getting close, red = over the limit
      level: percent > 100 ? 'over' : percent >= 75 ? 'close' : 'ok',
    }
  })
})
</script>

<template>
  <div class="plan-page">
    <h1 class="plan-title">Your meal plan, all in one place</h1>
    <p class="plan-subtitle">Review your selections and see the combined nutrition.</p>

    <div class="plan-grid">
      <!-- selected recipes -->
      <section class="plan-card">
        <div class="plan-card-header">
          <div>
            <h2>Selected recipes</h2>
            <p>{{ selectedRecipes.length }} recipes</p>
          </div>
          <button type="button" class="plan-add-button" @click="$emit('browse')">Add more</button>
        </div>

        <p v-if="!selectedRecipes.length" class="plan-empty">
          You have not picked any recipes yet. Use the + button on a recipe to add it.
        </p>

        <ul v-else class="plan-list">
          <li v-for="recipe in selectedRecipes" :key="recipe.id" class="plan-item">
            <img :src="recipe.image || '/images/default-recipe.svg'" alt="" class="plan-thumb" />
            <button type="button" class="plan-name" @click="$emit('open', recipe.id)">
              <strong>{{ recipe.title }}</strong>
              <span v-if="recipe.kcal">{{ recipe.kcal }} kcal</span>
            </button>
            <button
              type="button"
              class="plan-remove"
              aria-label="Remove recipe"
              @click="$emit('remove', recipe.id)"
            >
              ×
            </button>
          </li>
        </ul>
      </section>

      <!-- nutrition overview -->
      <section class="plan-card">
        <div class="plan-card-header">
          <div>
            <h2>Nutrition overview</h2>
            <p>Combined totals · {{ selectedRecipes.length }} recipes</p>
          </div>
        </div>

        <p v-if="!selectedRecipes.length" class="plan-empty">
          Pick some recipes to see your nutrition.
        </p>
        <p v-else-if="nutritionError" class="plan-empty" role="alert">{{ nutritionError }}</p>
        <p v-else-if="loadingNutrition" class="plan-empty" role="status">Loading nutrition...</p>

        <template v-else>
          <!-- calories ring + protein / carbs / fat -->
          <div class="nutrition-top">
            <div class="ring">
              <svg viewBox="0 0 100 100" class="ring-svg" aria-hidden="true">
                <circle cx="50" cy="50" r="45" class="ring-track" />
                <circle
                  cx="50"
                  cy="50"
                  r="45"
                  class="ring-fill"
                  transform="rotate(-90 50 50)"
                  :stroke-dasharray="ringLength"
                  :stroke-dashoffset="ringOffset"
                />
              </svg>
              <div class="ring-text">
                <strong>{{ whole(totals.calories) }}</strong>
                <span>kcal total</span>
              </div>
            </div>

            <div class="macros">
              <div class="macro-legend">
                <span v-for="macro in macros" :key="macro.name">
                  <i :class="['dot', macro.color]"></i>{{ macro.name }} {{ macro.grams }}g
                </span>
              </div>
              <div class="macro-bar">
                <div
                  v-for="macro in macros"
                  :key="macro.name"
                  :class="['macro-part', macro.color]"
                  :style="{ width: macro.percent + '%' }"
                ></div>
              </div>
            </div>
          </div>

          <!-- sodium, saturated fat, trans fat -->
          <div v-for="bar in limitBars" :key="bar.name" class="limit-row">
            <div class="limit-top">
              <span>{{ bar.name }}</span>
              <span :class="['limit-value', bar.level]">
                {{ bar.valueText }} <small>/ {{ bar.limitText }}</small>
              </span>
            </div>
            <div class="bar-track">
              <div :class="['bar-fill', bar.level]" :style="{ width: bar.percent + '%' }"></div>
            </div>
          </div>

          <p v-if="recipesWithoutData.length" class="plan-note">
            No nutrition saved for: {{ recipesWithoutData.map((recipe) => recipe.title).join(', ') }}.
          </p>
          <p class="plan-note">Estimates are based on one serving of each recipe.</p>
        </template>
      </section>
    </div>
  </div>
</template>

<style scoped src="../assets/styles/components/plan-meals.css"></style>