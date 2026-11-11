<script setup lang="ts">
import { ref, reactive, computed, onMounted, nextTick } from 'vue'
import { supabase } from '@/lib/supabase'
import AdminEquipment from '@/components/AdminEquipment.vue'
import AdminMealTimes from '@/components/AdminMealTimes.vue'
import AdminCategories from '@/components/AdminCategories.vue'

interface Category {
  id: number
  name: string
}

interface Ingredient {
  id: number
  name: string
  categoryId: number | null
  categoryName: string
  source: string // where the nutrition data came from (shown in the list)
}

interface CnfMatch {
  food_code: number
  description: string
}

const ingredients = ref<Ingredient[]>([])
const categories = ref<Category[]>([])
const listShown = ref(false)
const loading = ref(false)
const searchText = ref('')
const categoryFilter = ref<number | null>(null)
const message = ref('')

// totals shown in the stat cards at the top of the page
const totalCount = ref(0) // ingredients
const equipmentTotal = ref(0)
const mealTimeTotal = ref(0)
const categoryTotal = ref(0)

// add / update panel
const panelOpen = ref(false)
const editingId = ref<number | null>(null) // null = adding a new ingredient
const editingSource = ref('')
const formName = ref('')
const formCategoryId = ref<number | null>(null)
const saving = ref(false)
const justSaved = ref(false)

// ---- nutrition (Canadian Nutrient File, or typed by hand) -------------
const matches = ref<CnfMatch[]>([])
const searched = ref(false) // a search was run (so we can say "no results")
const searching = ref(false)
const chosenCode = ref<number | null>(null)
const measureHint = ref('') // e.g. "125ml"
const wholeMeasure = ref('') // e.g. "1 medium"
const noCnfMatch = ref(false) // admin types the values instead

// per 100 g, typed by hand (strings, because they come from inputs)
const manual = reactive<Record<string, string | number>>({
  calories_100g: '',
  protein_100g: '',
  carbs_100g: '',
  fat_100g: '',
  sodium_100g: '',
  sat_fat_100g: '',
  trans_fat_100g: '',
  grams_per_ml: '',
  grams_per_whole: '',
})

const requiredManualFields = [
  { key: 'calories_100g', label: 'Calories (kcal)' },
  { key: 'protein_100g', label: 'Protein (g)' },
  { key: 'carbs_100g', label: 'Carbohydrates (g)' },
  { key: 'fat_100g', label: 'Fat (g)' },
  { key: 'sodium_100g', label: 'Sodium (mg)' },
  { key: 'sat_fat_100g', label: 'Saturated fat (g)' },
  { key: 'trans_fat_100g', label: 'Trans fat (g)' },
]
const optionalManualFields = [
  { key: 'grams_per_ml', label: 'Grams per ml (needed for cup, tbsp, tsp, ml)' },
  { key: 'grams_per_whole', label: 'Grams per whole item (needed for "whole")' },
]

function resetNutrition() {
  matches.value = []
  searched.value = false
  chosenCode.value = null
  measureHint.value = ''
  wholeMeasure.value = ''
  noCnfMatch.value = false
  for (const key of Object.keys(manual)) manual[key] = ''
}

function onToggleManual() {
  if (noCnfMatch.value) {
    matches.value = []
    searched.value = false
    chosenCode.value = null
  }
}

// "" or undefined -> null, otherwise a number (NaN if it is not a number)
function toNumber(text: string | number | undefined): number | null {
  const t = String(text ?? '').trim() // number inputs give numbers, empty ones give ''
  return t === '' ? null : Number(t)
}

// The Edge Function explains errors in its JSON body: show that text if there is one
async function errorText(e: unknown): Promise<string> {
  const ctx = (e as { context?: Response }).context
  if (ctx && typeof ctx.json === 'function') {
    try {
      const body = await ctx.json()
      if (body && body.error) return String(body.error)
    } catch {
      // no readable body: fall through to the generic message
    }
  }
  return e instanceof Error ? e.message : String(e)
}

async function searchCnf() {
  message.value = ''
  const query = formName.value.trim()
  if (!query) {
    message.value = 'Type the ingredient name first, then search.'
    return
  }
  searching.value = true
  const { data, error } = await supabase.functions.invoke('cnf-enrich', {
    body: { action: 'search', query },
  })
  searching.value = false
  if (error) {
    message.value = 'CNF search failed: ' + (await errorText(error))
    return
  }
  matches.value = data?.matches ?? []
  chosenCode.value = null
  searched.value = true
}

// Get the name from a Supabase relation (it can come as an object or a list)
function nameOf(value: unknown): string {
  const item = Array.isArray(value) ? value[0] : value
  if (item && typeof item === 'object' && 'name' in item) return String(item.name)
  return ''
}

// number of rows in a table (no rows are downloaded, only the count)
async function countOf(table: string): Promise<number> {
  const { count } = await supabase.from(table).select('*', { count: 'exact', head: true })
  return count ?? 0
}

// load all four totals for the stat cards
async function loadTotals() {
  const [ingredientsN, equipmentN, mealTimesN, categoriesN] = await Promise.all([
    countOf('ingredients'),
    countOf('equipment'),
    countOf('meal_times'),
    countOf('ingredient_categories'),
  ])
  totalCount.value = ingredientsN
  equipmentTotal.value = equipmentN
  mealTimeTotal.value = mealTimesN
  categoryTotal.value = categoriesN
}

async function loadCategories() {
  const { data } = await supabase.from('ingredient_categories').select('id, name').order('id')
  categories.value = data ?? []
}

// the full list (loaded when the admin presses the button)
async function loadList() {
  loading.value = true
  message.value = ''
  const { data, error } = await supabase
    .from('ingredients')
    .select('id, name, category_id, cnf_food_code, cnf_description, calories_100g, ingredient_categories(name)')
    .order('name')
  loading.value = false

  if (error) {
    message.value = 'Could not load ingredients: ' + error.message
    return
  }

  ingredients.value = (data ?? []).map((row) => ({
    id: row.id,
    name: row.name,
    categoryId: row.category_id,
    categoryName: nameOf(row.ingredient_categories) || '—',
    source: row.cnf_food_code
      ? row.cnf_description || `CNF ${row.cnf_food_code}`
      : row.calories_100g !== null
        ? 'Manual'
        : 'Missing',
  }))
  totalCount.value = ingredients.value.length
}

async function toggleList() {
  if (listShown.value) {
    listShown.value = false
    return
  }
  listShown.value = true
  await loadList()
}

onMounted(() => {
  loadTotals()
  loadCategories()
})

const shownIngredients = computed(() => {
  const text = searchText.value.trim().toLowerCase()
  return ingredients.value.filter((item) => {
    const matchesText = !text || item.name.toLowerCase().includes(text)
    const matchesCategory = categoryFilter.value === null || item.categoryId === categoryFilter.value
    return matchesText && matchesCategory
  })
})

const panelEl = ref<HTMLElement | null>(null)

// wait for the panel to be drawn, then scroll to it and focus the name field
async function showPanel() {
  panelOpen.value = true
  await nextTick()
  panelEl.value?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  document.getElementById('ingredient-name')?.focus({ preventScroll: true })
}

// ADD: open an empty panel
function startNew() {
  message.value = ''
  justSaved.value = false
  editingId.value = null
  editingSource.value = ''
  formName.value = ''
  formCategoryId.value = null
  resetNutrition()
  showPanel()
}

// UPDATE: open the panel with an existing ingredient
function startEdit(item: Ingredient) {
  message.value = ''
  justSaved.value = false
  editingId.value = item.id
  editingSource.value = item.source
  formName.value = item.name
  formCategoryId.value = item.categoryId
  resetNutrition()
  showPanel()
}

function closePanel() {
  panelOpen.value = false
  justSaved.value = false
  resetNutrition()
}

// Checks the nutrition part of the form. Returns an error text, or '' if fine.
// A NEW ingredient must have a CNF food or typed values; an existing one may keep what it has.
function nutritionProblem(isNew: boolean): string {
  if (noCnfMatch.value) {
    for (const field of requiredManualFields) {
      const n = toNumber(manual[field.key])
      if (n === null || Number.isNaN(n) || n < 0) {
        return `Enter a valid number (0 or more) for "${field.label}", per 100 g.`
      }
    }
    for (const field of optionalManualFields) {
      const n = toNumber(manual[field.key])
      if (n !== null && (Number.isNaN(n) || n <= 0)) {
        return `"${field.label}" must be a number above 0, or left empty.`
      }
    }
    return ''
  }
  if (isNew && chosenCode.value === null) {
    return 'Search the Canadian Nutrient File and choose a food, or tick "No CNF match" and enter the values yourself.'
  }
  return ''
}

async function saveIngredient() {
  message.value = ''
  justSaved.value = false

  const name = formName.value.trim()
  if (!name) {
    message.value = 'The ingredient needs a name.'
    return
  }
  if (formCategoryId.value === null) {
    message.value = 'Please choose a category.'
    return
  }

  const isNew = editingId.value === null
  const problem = nutritionProblem(isNew)
  if (problem) {
    message.value = problem
    return
  }

  // duplicate check works on the loaded list, so load it first if needed
  if (!ingredients.value.length) await loadList()
  const duplicate = ingredients.value.some(
    (item) => item.name.toLowerCase() === name.toLowerCase() && item.id !== editingId.value,
  )
  if (duplicate) {
    message.value = `"${name}" already exists.`
    return
  }

  // typed values are saved together with the ingredient
  const row: Record<string, unknown> = { name, category_id: formCategoryId.value }
  if (noCnfMatch.value) {
    for (const field of [...requiredManualFields, ...optionalManualFields]) {
      row[field.key] = toNumber(manual[field.key])
    }
    row.cnf_food_code = null
    row.cnf_description = null
  }

  saving.value = true
  const { data: saved, error } = isNew
    ? await supabase.from('ingredients').insert(row).select('id').single()
    : await supabase.from('ingredients').update(row).eq('id', editingId.value).select('id').single()

  if (error || !saved) {
    saving.value = false
    message.value = 'Could not save the ingredient: ' + (error?.message ?? 'no row returned')
    return
  }

  // the chosen CNF food is imported by the Edge Function
  if (chosenCode.value !== null) {
    const { data: result, error: cnfError } = await supabase.functions.invoke('cnf-enrich', {
      body: {
        action: 'apply',
        ingredient_id: saved.id,
        food_code: chosenCode.value,
        measure_hint: measureHint.value.trim() || undefined,
        whole_measure: wholeMeasure.value.trim() || undefined,
      },
    })
    if (cnfError) {
      const reason = await errorText(cnfError)
      if (isNew) {
        // never leave a new ingredient without nutrition: undo the insert
        await supabase.from('ingredients').delete().eq('id', saved.id)
        saving.value = false
        message.value = `The nutrition import failed, so "${name}" was NOT added (${reason}). Try again, or tick "No CNF match" and enter the values.`
        return
      }
      message.value = `Saved, but the nutrition import failed (${reason}). The old nutrition data was kept.`
    } else if (result?.warnings?.length) {
      message.value = 'Saved. Please check: ' + result.warnings.join(' / ')
    }
  }
  saving.value = false

  justSaved.value = true
  if (isNew) {
    formName.value = '' // ready for the next one (category stays)
  }
  resetNutrition()
  await loadTotals()
  if (listShown.value) await loadList()
}
</script>

<template>
  <div class="dash-heading">
    <div>
      <h1 style="margin-bottom: 22px">Recipe data management</h1>
    </div>
  </div>

  <!-- totals -->
  <div class="stat-grid">
    <div class="stat-card">
      <strong>{{ totalCount }}</strong>
      <span>Total ingredients</span>
    </div>
    <div class="stat-card">
      <strong>{{ equipmentTotal }}</strong>
      <span>Total equipment</span>
    </div>
    <div class="stat-card">
      <strong>{{ mealTimeTotal }}</strong>
      <span>Total mealtimes</span>
    </div>
    <div class="stat-card">
      <strong>{{ categoryTotal }}</strong>
      <span>Total categories</span>
    </div>
  </div>

  <!-- ingredient section heading (same style as equipment and mealtime) -->
  <div class="dash-heading">
    <div>
      <h1 style="margin-bottom: 22px">Ingredient management</h1>
    </div>
  </div>

  <p v-if="message" class="dash-message" role="alert">{{ message }}</p>

  <div class="work-grid" :class="{ 'with-panel': panelOpen }">
    <!-- ingredient library -->
    <section class="library">
      <div class="library-header">
        <div>
          <h2>Ingredient library</h2>
          <p>{{ totalCount }} ingredients</p>
        </div>
        <div v-if="listShown">
          <select v-model="categoryFilter" class="library-search" aria-label="Filter by category">
            <option :value="null">All categories</option>
            <option v-for="item in categories" :key="item.id" :value="item.id">
              {{ item.name }}
            </option>
          </select>
          <input v-model="searchText" class="library-search" type="search" placeholder="Search ingredients" />
        </div>
      </div>

      <template v-if="listShown">
        <p v-if="loading" class="library-empty">Loading ingredients...</p>
        <p v-else-if="!shownIngredients.length" class="library-empty">No ingredients found.</p>

        <table v-else class="library-table">
          <thead>
            <tr>
              <th>Ingredient</th>
              <th>Category</th>
              <th>Nutrition</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="item in shownIngredients" :key="item.id">
              <td>
                <strong>{{ item.name }}</strong>
              </td>
              <td>{{ item.categoryName }}</td>
              <td>{{ item.source }}</td>
              <td>
                <button type="button" class="cancel-button" @click="startEdit(item)">Update</button>
              </td>
            </tr>
          </tbody>
        </table>
      </template>

      <!-- buttons at the bottom of the card -->
      <div class="edit-actions">
        <button type="button" class="cancel-button" @click="toggleList">
          {{ listShown ? 'Hide ingredient list' : 'Show ingredient list' }}
        </button>
        <button type="button" class="primary-button" @click="startNew">Add ingredient</button>
      </div>
    </section>

    <!-- add / update panel -->
    <section v-if="panelOpen" ref="panelEl" class="edit-panel">
      <form @submit.prevent="saveIngredient">
        <div class="edit-header">
          <div>
            <h2>{{ editingId === null ? 'New ingredient' : 'Update ingredient' }}</h2>
            <p v-if="justSaved">
              {{ editingId === null ? 'Ingredient added. You can add another one.' : 'Changes saved.' }}
            </p>
          </div>
          <span v-if="justSaved" class="saved-pill">Saved</span>
        </div>

        <label class="field-label" for="ingredient-name">Ingredient name</label>
        <input id="ingredient-name" v-model="formName" class="field" type="text" required />

        <label class="field-label" for="ingredient-category">Category</label>
        <select id="ingredient-category" v-model="formCategoryId" class="field" required>
          <option :value="null">Choose...</option>
          <option v-for="item in categories" :key="item.id" :value="item.id">
            {{ item.name }}
          </option>
        </select>

        <!-- nutrition: required for a new ingredient -->
        <div class="nutrition-box">
          <div class="nutrition-head">
            <span class="nutrition-title">Nutrition <small>per 100 g</small></span>
            <span v-if="editingId === null" class="required-pill">Required</span>
            <span v-else class="source-pill" :title="editingSource">{{ editingSource }}</span>
          </div>
          <p v-if="editingId !== null" class="nutrition-hint">
            Leave this section alone to keep the current data.
          </p>

          <template v-if="!noCnfMatch">
            <button type="button" class="cancel-button search-button" :disabled="searching" @click="searchCnf">
              {{ searching ? 'Searching...' : 'Search the Canadian Nutrient File' }}
            </button>

            <div v-if="matches.length" class="match-list" role="radiogroup" aria-label="CNF foods">
              <label v-for="m in matches" :key="m.food_code" class="match-option"
                :class="{ selected: chosenCode === m.food_code }">
                <input v-model="chosenCode" type="radio" name="cnf-food" :value="m.food_code" />
                <span>{{ m.description }}</span>
              </label>
            </div>

            <div v-if="matches.length" class="nutrition-grid">
              <label>
                Cup / spoon measure
                <input v-model="measureHint" class="field" type="text" placeholder="e.g. 125ml (optional)" />
              </label>
              <label>
                One-piece measure
                <input v-model="wholeMeasure" class="field" type="text" placeholder="e.g. 1 medium (optional)" />
              </label>
            </div>
            <p v-else-if="searched" class="nutrition-hint">
              No CNF foods matched. Try another word, or enter the values yourself.
            </p>
          </template>

          <label class="toggle-row">
            <input v-model="noCnfMatch" type="checkbox" @change="onToggleManual" />
            <span>No CNF match, I'll enter the values myself</span>
          </label>

          <div v-if="noCnfMatch" class="nutrition-grid">
            <label v-for="field in requiredManualFields" :key="field.key">
              {{ field.label }}
              <input v-model="manual[field.key]" class="field" type="number" min="0" step="any" />
            </label>
            <label v-for="field in optionalManualFields" :key="field.key" class="span-2">
              {{ field.label }}
              <input v-model="manual[field.key]" class="field" type="number" min="0" step="any"
                placeholder="optional" />
            </label>
          </div>
        </div>

        <div class="edit-actions">
          <button type="button" class="cancel-button" @click="closePanel">Close</button>
          <button type="submit" class="primary-button" :disabled="saving">
            {{ saving ? 'Saving...' : editingId === null ? 'Add ingredient' : 'Update ingredient' }}
          </button>
        </div>
      </form>
    </section>
  </div>

  <!-- categories also refresh the dropdown/filter of the ingredient section -->
  <AdminCategories @changed="loadTotals(); loadCategories()" />
  <AdminEquipment @changed="loadTotals" />
  <AdminMealTimes @changed="loadTotals" />
</template>

<style scoped src="../assets/styles/components/admin-dashboard.css"></style>
