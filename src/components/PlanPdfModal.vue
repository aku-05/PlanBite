<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { supabase } from '@/lib/supabase'
import { whole, oneDecimal, formatMinutes, formatAmount, type Totals } from '@/lib/format'

const props = defineProps<{
  items: { id: number; servings: number }[] // recipes in order + servings chosen by the user
  totals: Totals // combined nutrition, already scaled by servings
  totalMinutes: number
}>()
const emit = defineEmits<{ close: [] }>()

type Row = {
  id: number
  name: string
  description: string | null
  instructions: string | null
  servings: number | null
  prep_minutes: number | null
  image_url: string | null
  calories: number | null
  protein_g: number | null
  carbs_g: number | null
  fat_g: number | null
  sodium_mg: number | null
  saturated_fat_g: number | null
  trans_fat_g: number | null
  recipe_ingredients: { quantity: number; unit: string; ingredients: unknown }[]
  recipe_equipment: { equipment: unknown }[]
}

const rows = ref<Row[]>([])
const loading = ref(true)
const error = ref('')
const today = new Date().toLocaleDateString()

function nameOf(value: unknown): string {
  const item = Array.isArray(value) ? value[0] : value
  if (item && typeof item === 'object' && 'name' in item) return String(item.name)
  return ''
}

async function load() {
  loading.value = true
  error.value = ''

  const { data, error: loadError } = await supabase
    .from('recipes')
    .select(
      'id, name, description, instructions, servings, prep_minutes, image_url, calories, protein_g, carbs_g, fat_g, sodium_mg, saturated_fat_g, trans_fat_g, recipe_ingredients(quantity, unit, ingredients(name)), recipe_equipment(equipment(name))',
    )
    .in('id', props.items.map((item) => item.id))

  loading.value = false

  if (loadError) {
    error.value = 'Could not load your recipes: ' + loadError.message
    return
  }
  rows.value = (data ?? []) as unknown as Row[]
}

function statsFrom(t: Totals) {
  return [
    { label: 'Calories', value: `${whole(t.calories)} kcal` },
    { label: 'Protein', value: `${oneDecimal(t.protein)} g` },
    { label: 'Carbs', value: `${oneDecimal(t.carbs)} g` },
    { label: 'Fat', value: `${oneDecimal(t.fat)} g` },
    { label: 'Sodium', value: `${whole(t.sodium)} mg` },
    { label: 'Saturated fat', value: `${oneDecimal(t.saturatedFat)} g` },
    { label: 'Trans fat', value: `${oneDecimal(t.transFat)} g` },
  ]
}

// One entry per selected recipe, with quantities and nutrition for the servings chosen
const sheets = computed(() =>
  props.items.flatMap((item) => {
    const row = rows.value.find((r) => r.id === item.id)
    if (!row) return []

    // the ingredient quantities in the database are for the recipe's own servings
    const factor = item.servings / Math.max(row.servings ?? 1, 1)

    return [
      {
        id: row.id,
        name: row.name,
        description: row.description ?? '',
        image: row.image_url || '/images/default-recipe.svg',
        minutes: row.prep_minutes,
        servings: item.servings,
        ingredients: row.recipe_ingredients.map((entry) => ({
          name: nameOf(entry.ingredients),
          amount: formatAmount(Number(entry.quantity) * factor, entry.unit),
        })),
        equipment: row.recipe_equipment.map((entry) => nameOf(entry.equipment)),
        steps: (row.instructions ?? '')
          .split('\n')
          .map((line) => line.replace(/^\d+\.\s*/, '').trim())
          .filter(Boolean),
        // saved nutrition is per serving, so multiply by the servings chosen
        nutrition:
          row.calories === null
            ? null
            : statsFrom({
              calories: Number(row.calories) * item.servings,
              protein: Number(row.protein_g ?? 0) * item.servings,
              carbs: Number(row.carbs_g ?? 0) * item.servings,
              fat: Number(row.fat_g ?? 0) * item.servings,
              sodium: Number(row.sodium_mg ?? 0) * item.servings,
              saturatedFat: Number(row.saturated_fat_g ?? 0) * item.servings,
              transFat: Number(row.trans_fat_g ?? 0) * item.servings,
            }),
      },
    ]
  }),
)

const totalServings = computed(() => props.items.reduce((sum, item) => sum + item.servings, 0))
const totalStats = computed(() => statsFrom(props.totals))

// Opens the browser's print window. "Save as PDF" there creates the file.
// The page title becomes the suggested file name.
function downloadPdf() {
  const oldTitle = document.title
  document.title = 'PlanBite meal plan'
  window.addEventListener('afterprint', () => (document.title = oldTitle), { once: true })
  window.print()
}

function onKey(event: KeyboardEvent) {
  if (event.key === 'Escape') emit('close')
}

onMounted(() => {
  document.body.classList.add('pdf-open') // lets the print CSS hide the rest of the app
  window.addEventListener('keydown', onKey)
  load()
})

onBeforeUnmount(() => {
  document.body.classList.remove('pdf-open')
  window.removeEventListener('keydown', onKey)
})
</script>

<template>
  <Teleport to="body">
    <div class="pdf-root">
      <!-- on screen: the window -->
      <div class="pdf-overlay" @click.self="emit('close')">
        <div class="pdf-modal" role="dialog" aria-modal="true" aria-labelledby="pdf-title">
          <h2 id="pdf-title">Download your recipes as a PDF</h2>
          <p class="pdf-text">
            One PDF with every recipe you picked, using your servings for the ingredient amounts and
            nutrition.
          </p>

          <p v-if="loading" class="pdf-text" role="status">Preparing your recipes...</p>
          <p v-else-if="error" class="pdf-text" role="alert">{{ error }}</p>
          <template v-else>
            <ul class="pdf-list">
              <li v-for="sheet in sheets" :key="sheet.id">
                <strong>{{ sheet.name }}</strong>
                <span>{{ sheet.servings }} {{ sheet.servings === 1 ? 'serving' : 'servings' }}</span>
              </li>
            </ul>
            <p class="pdf-text">
              A print window will open. Choose <strong>Save as PDF</strong> as the destination.
            </p>
          </template>

          <div class="pdf-actions">
            <button type="button" class="pdf-cancel" @click="emit('close')">Close</button>
            <button type="button" class="primary-button" :disabled="loading || !!error || !sheets.length"
              @click="downloadPdf">
              Download PDF
            </button>
          </div>
        </div>
      </div>

      <!-- printed: what ends up in the PDF (hidden on screen) -->
      <div class="pdf-sheet">
        <header class="pdf-header">
          <h1>PlanBite meal plan</h1>
          <p>{{ today }}</p>
        </header>

        <section class="pdf-summary">
          <p>
            {{ sheets.length }} recipes · {{ totalServings }} servings · Total cooking time
            {{ formatMinutes(totalMinutes) }}
          </p>
          <h2>Combined nutrition</h2>
          <div class="pdf-stats">
            <div v-for="stat in totalStats" :key="stat.label">
              <strong>{{ stat.value }}</strong>
              <span>{{ stat.label }}</span>
            </div>
          </div>
        </section>

        <article v-for="sheet in sheets" :key="sheet.id" class="pdf-recipe">
          <img :src="sheet.image" alt="" class="pdf-photo" />
          <h2>{{ sheet.name }}</h2>
          <p class="pdf-meta">
            {{ sheet.servings }} {{ sheet.servings === 1 ? 'serving' : 'servings' }}
            <template v-if="sheet.minutes"> · {{ sheet.minutes }} min</template>
          </p>
          <p v-if="sheet.description" class="pdf-description">{{ sheet.description }}</p>

          <div v-if="sheet.nutrition" class="pdf-stats">
            <div v-for="stat in sheet.nutrition" :key="stat.label">
              <strong>{{ stat.value }}</strong>
              <span>{{ stat.label }}</span>
            </div>
          </div>

          <div class="pdf-columns">
            <div>
              <h3>Ingredients</h3>
              <ul>
                <li v-for="ingredient in sheet.ingredients" :key="ingredient.name">
                  {{ ingredient.amount }} {{ ingredient.name }}
                </li>
              </ul>
              <h3 v-if="sheet.equipment.length">Equipment</h3>
              <ul v-if="sheet.equipment.length">
                <li v-for="name in sheet.equipment" :key="name">{{ name }}</li>
              </ul>
            </div>
            <div>
              <h3>Method</h3>
              <ol>
                <li v-for="(step, index) in sheet.steps" :key="index">{{ step }}</li>
              </ol>
            </div>
          </div>
        </article>

        <p class="pdf-footnote">Nutrition values are estimates based on Health Canada's Canadian Nutrient File (2015) and the servings shown.</p>
      </div>
    </div>
  </Teleport>
</template>

<style scoped src="../assets/styles/components/plan-pdf.css"></style>

<!-- not scoped: while the window is open, printing shows only the PDF sheet -->
<style>
@media print {
  body.pdf-open>#app {
    display: none !important;
  }
}
</style>
