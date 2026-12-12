<script setup lang="ts">
import { ref, computed, watch } from 'vue'
import { supabase } from '@/lib/supabase'
import type { Recipe } from '@/components/RecipeCard.vue'
import RatingBadge from '@/components/RatingBadge.vue'
import { formatAmount } from '@/lib/format'
import { getMyRating, saveMyRating, submitRating, type RatingStats } from '@/lib/ratings'

interface Detail {
  description: string
  calories: number | null
  protein: number | null
  carbs: number | null
  fat: number | null
  steps: string[]
  ingredients: { name: string; amount: string }[]
  equipment: string[]
}

const props = defineProps<{
  recipe: Recipe
  selectedIds: number[]
  // Optional, will be connected to the ranking later.
  // When they are not passed, the match pill and the HAVE/NEED tags stay hidden.
  matchPercent?: number | null
  haveIngredients?: string[]
  haveEquipment?: string[]
  // Average + number of ratings from all users
  ratingStats?: RatingStats
}>()

const emit = defineEmits<{ toggleSelect: [id: number]; back: []; rated: [] }>()

const detail = ref<Detail | null>(null)
const myRating = ref(0) // stars this browser gave (0 = not rated yet)
const isSavingRating = ref(false)
const ratingError = ref('')
const ratingLabels = ['Disappointing', 'Okay', 'Good', 'Great', 'Excellent']

// Get the name from a Supabase relation (it can come as an object or a list)
function nameOf(value: unknown): string {
  const item = Array.isArray(value) ? value[0] : value
  if (item && typeof item === 'object' && 'name' in item) return String(item.name)
  return ''
}

// Load the full recipe whenever a different one is opened
watch(() => props.recipe.id, loadDetail, { immediate: true })

async function loadDetail() {
  const id = props.recipe.id
  detail.value = null
  myRating.value = getMyRating(id)
  ratingError.value = ''

  const { data, error } = await supabase
    .from('recipes')
    .select(
      'id, description, instructions, calories, protein_g, carbs_g, fat_g, recipe_ingredients(quantity, unit, ingredients(name)), recipe_equipment(equipment(name))',
    )
    .eq('id', id)
    .single()

  if (error) {
    console.error('Could not load recipe:', error.message)
    return
  }
  if (id !== props.recipe.id) return // user already opened another recipe

  const row = data as unknown as {
    description: string | null
    instructions: string | null
    calories: number | null
    protein_g: number | null
    carbs_g: number | null
    fat_g: number | null
    recipe_ingredients: { quantity: number; unit: string; ingredients: unknown }[]
    recipe_equipment: { equipment: unknown }[]
  }

  detail.value = {
    description: row.description ?? '',
    calories: row.calories,
    protein: row.protein_g,
    carbs: row.carbs_g,
    fat: row.fat_g,
    // "1. Whisk the eggs." -> "Whisk the eggs."
    steps: (row.instructions ?? '')
      .split('\n')
      .map((line) => line.replace(/^\d+\.\s*/, '').trim())
      .filter(Boolean),
    ingredients: row.recipe_ingredients.map((item) => ({
      name: nameOf(item.ingredients),
      amount: formatAmount(Number(item.quantity), item.unit ?? 'whole'),
    })),
    equipment: row.recipe_equipment.map((item) => nameOf(item.equipment)),
  }
}

// Save the stars the user clicked, then tell App.vue so the averages are reloaded
async function rate(stars: number) {
  if (isSavingRating.value) return

  const id = props.recipe.id
  isSavingRating.value = true
  ratingError.value = ''

  try {
    await submitRating(id, stars)
    saveMyRating(id, stars)
    if (id === props.recipe.id) myRating.value = stars // the user may have opened another recipe meanwhile
    emit('rated')
  } catch (error) {
    console.error('Could not save rating:', error)
    ratingError.value = 'We could not save your rating. Please try again.'
  } finally {
    isSavingRating.value = false
  }
}

const isSelected = computed(() => props.selectedIds.includes(props.recipe.id))
</script>

<template>
  <div class="recipe-page">
    <button type="button" class="back-button" @click="$emit('back')">← Back to all recipes</button>

    <div class="detail-layout">
      <!-- ingredients + equipment on the left -->
      <aside class="ingredients-card">
        <h3 class="section-title">Ingredients</h3>
        <p v-if="!detail" class="detail-loading">Loading...</p>

        <template v-else>
          <ul class="ingredient-list">
            <li v-for="item in detail.ingredients" :key="item.name">
              <span class="dot" :class="{ missing: haveIngredients && !haveIngredients.includes(item.name) }" />
              <span class="ingredient-name">{{ item.amount }} {{ item.name }}</span>
              <span v-if="haveIngredients" class="tag"
                :class="haveIngredients.includes(item.name) ? 'tag-have' : 'tag-need'">
                {{ haveIngredients.includes(item.name) ? 'HAVE' : 'NEED' }}
              </span>
            </li>
          </ul>

          <h3 class="section-title equipment-title">Equipment</h3>
          <div class="equipment-chips">
            <span v-for="name in detail.equipment" :key="name" class="equipment-chip"
              :class="{ missing: haveEquipment && !haveEquipment.includes(name) }">
              {{ name }}
            </span>
            <span v-if="!detail.equipment.length" class="no-equipment">No equipment needed</span>
          </div>
        </template>
      </aside>

      <!-- the recipe -->
      <article class="detail-card">
        <div class="detail-photo">
          <img :src="recipe.image || '/images/default-recipe.svg'" :alt="recipe.title" />
          <div class="photo-pills">
            <span v-if="matchPercent != null" class="match-pill">{{ matchPercent }}% match</span>
            <span v-if="recipe.minutes" class="time-pill">{{ recipe.minutes }} min</span>
          </div>
        </div>

        <div class="detail-body">
          <div class="title-row">
            <h2 class="detail-title">{{ recipe.title }}</h2>
            <button type="button" class="select-button" :class="{ on: isSelected }" :aria-pressed="isSelected"
              @click="$emit('toggleSelect', recipe.id)">
              {{ isSelected ? '✓ Selected' : '+ Select recipe' }}
            </button>
          </div>

          <RatingBadge :stats="ratingStats" class="title-rating" />

          <p v-if="!detail" class="detail-loading">Loading recipe...</p>

          <template v-else>
            <p class="detail-description">{{ detail.description }}</p>

            <div class="nutrition">
              <div class="nutrition-box">
                <strong>{{ detail.calories ?? '—' }}</strong><span>Calories</span>
              </div>
              <div class="nutrition-box">
                <strong>{{ detail.protein != null ? detail.protein + 'g' : '—' }}</strong><span>Protein</span>
              </div>
              <div class="nutrition-box">
                <strong>{{ detail.carbs != null ? detail.carbs + 'g' : '—' }}</strong><span>Carbs</span>
              </div>
              <div class="nutrition-box">
                <strong>{{ detail.fat != null ? detail.fat + 'g' : '—' }}</strong><span>Fat</span>
              </div>
            </div>
            <p class="nutrition-note">
              Per serving. Estimates based on Health Canada's Canadian Nutrient File.
              <RouterLink to="/sources">Sources</RouterLink>
            </p>

            <div class="detail-columns">
              <div>
                <h3 class="section-title">Method</h3>
                <ol class="method-list">
                  <li v-for="(step, index) in detail.steps" :key="index">
                    <span class="step-number">{{ index + 1 }}</span>
                    <p>{{ step }}</p>
                  </li>
                </ol>
              </div>

              <!-- rating: saved in Supabase, one rating per browser (it can be changed) -->
              <aside class="rating-box">
                <h3>Rate this recipe</h3>
                <p>Choose a rating from 1–5 stars. No account is needed.</p>
                <div class="stars">
                  <button v-for="star in 5" :key="star" type="button" class="star" :class="{ on: star <= myRating }"
                    :disabled="isSavingRating" :aria-label="`${star} stars`" @click="rate(star)">
                    ★
                  </button>
                </div>
                <p class="rating-note">
                  {{
                    myRating
                      ? `Your rating: ${myRating} of 5 (${ratingLabels[myRating - 1]}). Tap a star to change it.`
                      : 'Tap a star to rate.'
                  }}
                </p>
                <p v-if="ratingError" class="rating-note rating-error" role="alert">{{ ratingError }}</p>
              </aside>
            </div>
          </template>
        </div>
      </article>
    </div>
  </div>
</template>

<style scoped src="../assets/styles/components/recipe-detail.css"></style>
