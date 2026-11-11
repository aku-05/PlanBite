<script setup lang="ts">
import { ref, computed, onMounted } from 'vue'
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
const formName = ref('')
const formCategoryId = ref<number | null>(null)
const saving = ref(false)
const justSaved = ref(false)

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
    .select('id, name, category_id, ingredient_categories(name)')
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

// ADD: open an empty panel
function startNew() {
  message.value = ''
  justSaved.value = false
  editingId.value = null
  formName.value = ''
  formCategoryId.value = null
  panelOpen.value = true
}

// UPDATE: open the panel with an existing ingredient
function startEdit(item: Ingredient) {
  message.value = ''
  justSaved.value = false
  editingId.value = item.id
  formName.value = item.name
  formCategoryId.value = item.categoryId
  panelOpen.value = true
}

function closePanel() {
  panelOpen.value = false
  justSaved.value = false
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

  // duplicate check works on the loaded list, so load it first if needed
  if (!ingredients.value.length) await loadList()
  const duplicate = ingredients.value.some(
    (item) => item.name.toLowerCase() === name.toLowerCase() && item.id !== editingId.value,
  )
  if (duplicate) {
    message.value = `"${name}" already exists.`
    return
  }

  const row = { name, category_id: formCategoryId.value }

  saving.value = true
  const { error } =
    editingId.value === null
      ? await supabase.from('ingredients').insert(row)
      : await supabase.from('ingredients').update(row).eq('id', editingId.value)
  saving.value = false

  if (error) {
    message.value = 'Could not save the ingredient: ' + error.message
    return
  }

  justSaved.value = true
  if (editingId.value === null) formName.value = '' // ready for the next one (category stays)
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
          <input
            v-model="searchText"
            class="library-search"
            type="search"
            placeholder="Search ingredients"
          />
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
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="item in shownIngredients" :key="item.id">
              <td>
                <strong>{{ item.name }}</strong>
              </td>
              <td>{{ item.categoryName }}</td>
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
    <section v-if="panelOpen" class="edit-panel">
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