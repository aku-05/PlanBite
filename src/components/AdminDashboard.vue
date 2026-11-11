<script setup lang="ts">
import { ref, computed, onMounted } from 'vue'
import { supabase } from '@/lib/supabase'
import AdminOverview from '@/components/AdminOverview.vue'
import AdminIngredients from '@/components/AdminIngredients.vue'

defineEmits<{ signOut: [] }>()

interface AdminRecipe {
  id: number
  name: string
  image: string | null
  mealTime: string
  added: string
}

interface RecipeForm {
  name: string
  description: string
  instructions: string
  servings: number | null
  prepMinutes: number | null
  mealTimeId: number | null
  calories: number | null
  protein: number | null
  carbs: number | null
  fat: number | null
  sodium: number | null
  saturatedFat: number | null
  transFat: number | null
}

const defaultImage = '/images/default-recipe.svg'
const maxImageSize = 5 * 1024 * 1024 // 5 MB
const allowedImageTypes = ['image/jpeg', 'image/png', 'image/webp']

const navItems = [
  { id: 'overview', label: 'Overview' },
  { id: 'recipes', label: 'Recipes' },
  { id: 'suggestions', label: 'Suggestions' },
  { id: 'ingredients', label: 'Recipe data' },
  { id: 'settings', label: 'Settings' },
]

const section = ref('overview')
const recipes = ref<AdminRecipe[]>([])
const mealTimes = ref<{ id: number; name: string }[]>([])
const searchText = ref('')
const loading = ref(true)
const message = ref('')

// numbers for the stat cards
const pendingCount = ref(0)
const ratingCount = ref(0)
const averageRating = ref<number | null>(null)

// "new recipe" panel
const panelOpen = ref(false)
const saving = ref(false)
const justSaved = ref(false)

// photo chosen from the computer
const imageFile = ref<File | null>(null)
const imagePreview = ref('')
const fileInput = ref<HTMLInputElement | null>(null)

function emptyForm(): RecipeForm {
  return {
    name: '',
    description: '',
    instructions: '',
    servings: 1,
    prepMinutes: null,
    mealTimeId: null,
    calories: null,
    protein: null,
    carbs: null,
    fat: null,
    sodium: null,
    saturatedFat: null,
    transFat: null,
  }
}

const form = ref<RecipeForm>(emptyForm())

// Empty number boxes give '' , the database wants null
function toNumber(value: unknown): number | null {
  if (value === '' || value === null || value === undefined) return null
  const number = Number(value)
  return Number.isNaN(number) ? null : number
}

// Get the name from a Supabase relation (it can come as an object or a list)
function nameOf(value: unknown): string {
  const item = Array.isArray(value) ? value[0] : value
  if (item && typeof item === 'object' && 'name' in item) return String(item.name)
  return ''
}

async function loadRecipes() {
  const { data, error } = await supabase
    .from('recipes')
    .select('id, name, image_url, created_at, meal_times(name)')
    .order('id')

  loading.value = false

  if (error) {
    message.value = 'Could not load recipes: ' + error.message
    return
  }

  recipes.value = data.map((row) => ({
    id: row.id,
    name: row.name,
    image: row.image_url,
    mealTime: nameOf(row.meal_times) || '—',
    added: new Date(row.created_at).toLocaleDateString('en-CA', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    }),
  }))
}

async function loadMealTimes() {
  const { data } = await supabase.from('meal_times').select('id, name').order('id')
  mealTimes.value = data ?? []
}

async function loadStats() {
  const pending = await supabase
    .from('recipe_suggestions')
    .select('*', { count: 'exact', head: true })
    .eq('status', 'pending')
  pendingCount.value = pending.count ?? 0

  const ratings = await supabase.from('ratings').select('stars')
  const stars: number[] = (ratings.data ?? []).map((row) => row.stars)
  ratingCount.value = stars.length
  averageRating.value = stars.length
    ? Math.round((stars.reduce((sum, value) => sum + value, 0) / stars.length) * 10) / 10
    : null
}

onMounted(() => {
  loadRecipes()
  loadMealTimes()
  loadStats()
})

// Recipes shown in the table, narrowed by the search box
const shownRecipes = computed(() => {
  const text = searchText.value.trim().toLowerCase()
  if (!text) return recipes.value
  return recipes.value.filter((recipe) => recipe.name.toLowerCase().includes(text))
})

// The admin picked a photo: check type and size, then show a preview
function chooseImage(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0] ?? null

  if (file && !allowedImageTypes.includes(file.type)) {
    message.value = 'Please choose a JPG, PNG or WebP image.'
    input.value = ''
    return
  }
  if (file && file.size > maxImageSize) {
    message.value = 'The photo must be smaller than 5 MB.'
    input.value = ''
    return
  }

  message.value = ''
  imageFile.value = file
  imagePreview.value = file ? URL.createObjectURL(file) : ''
}

function clearImage() {
  imageFile.value = null
  imagePreview.value = ''
  if (fileInput.value) fileInput.value.value = ''
}

// Upload the photo to the recipe-images bucket and return its public link
async function uploadImage(file: File, recipeName: string): Promise<string | null> {
  const extension = file.name.split('.').pop()?.toLowerCase() || 'jpg'
  const slug =
    recipeName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'recipe'
  const path = `${slug}-${Date.now()}.${extension}`

  const { error } = await supabase.storage
    .from('recipe-images')
    .upload(path, file, { contentType: file.type })

  if (error) {
    message.value = 'Could not upload the photo: ' + error.message
    return null
  }

  return supabase.storage.from('recipe-images').getPublicUrl(path).data.publicUrl
}

// Open an empty panel to create a recipe
function startNew() {
  message.value = ''
  justSaved.value = false
  form.value = emptyForm()
  clearImage()
  panelOpen.value = true
}

function closePanel() {
  panelOpen.value = false
  justSaved.value = false
  clearImage()
}

// Save the new recipe in Supabase
async function createRecipe() {
  message.value = ''
  justSaved.value = false

  if (!form.value.name.trim()) {
    message.value = 'The recipe needs a name.'
    return
  }

  saving.value = true

  // upload the photo first (if there is one). No photo = image_url stays empty
  // and the site shows the default picture.
  let imageUrl: string | null = null
  if (imageFile.value) {
    imageUrl = await uploadImage(imageFile.value, form.value.name)
    if (!imageUrl) {
      saving.value = false
      return
    }
  }

  const { error } = await supabase.from('recipes').insert({
    name: form.value.name.trim(),
    description: form.value.description.trim() || null,
    instructions: form.value.instructions.trim() || null,
    servings: toNumber(form.value.servings),
    prep_minutes: toNumber(form.value.prepMinutes),
    meal_time_id: toNumber(form.value.mealTimeId),
    image_url: imageUrl,
    calories: toNumber(form.value.calories),
    protein_g: toNumber(form.value.protein),
    carbs_g: toNumber(form.value.carbs),
    fat_g: toNumber(form.value.fat),
    sodium_mg: toNumber(form.value.sodium),
    saturated_fat_g: toNumber(form.value.saturatedFat),
    trans_fat_g: toNumber(form.value.transFat),
  })

  saving.value = false

  if (error) {
    message.value = 'Could not create the recipe: ' + error.message
    return
  }

  // ready for the next recipe
  form.value = emptyForm()
  clearImage()
  justSaved.value = true
  await loadRecipes()
}

async function deleteRecipe(recipe: AdminRecipe) {
  if (!window.confirm(`Delete "${recipe.name}"? This cannot be undone.`)) return

  message.value = ''
  const { error } = await supabase.from('recipes').delete().eq('id', recipe.id)

  if (error) {
    message.value = 'Could not delete: ' + error.message
    return
  }

  recipes.value = recipes.value.filter((item) => item.id !== recipe.id)
}
</script>

<template>
  <div class="admin-dashboard">
    <!-- top bar -->
    <header class="dash-top">
      <div class="dash-brand">
        <img src="/images/logo.png" alt="" />
        <span>PlanBite</span>
      </div>

      <nav class="dash-tabs" aria-label="Admin tabs">
        <button type="button" :class="{ active: section === 'overview' }" @click="section = 'overview'">
          Overview
        </button>
        <button type="button" :class="{ active: section === 'recipes' }" @click="section = 'recipes'">
          Recipes
        </button>
        <button
          type="button"
          :class="{ active: section === 'suggestions' }"
          @click="section = 'suggestions'"
        >
          Suggestions
        </button>
      </nav>

      <button type="button" class="dash-signout" @click="$emit('signOut')">Sign out</button>
    </header>

    <div class="dash-body">
      <!-- dark sidebar -->
      <aside class="dash-sidebar">
        <p class="dash-sidebar-label">Admin workspace</p>
        <button
          v-for="item in navItems"
          :key="item.id"
          type="button"
          class="dash-nav-item"
          :class="{ active: section === item.id }"
          @click="section = item.id"
        >
          {{ item.label }}
          <span v-if="item.id === 'suggestions' && pendingCount" class="dash-badge">
            {{ pendingCount }}
          </span>
        </button>
      </aside>

      <main class="dash-main">
        <!-- overview section: analytics -->
        <AdminOverview v-if="section === 'overview'" />

        <!-- recipes section -->
        <template v-else-if="section === 'recipes'">
          <div class="dash-heading">
            <div>
              <h1>Recipe management</h1>
              <p class="dash-subtitle">Maintain the library and review community submissions.</p>
            </div>
            <button type="button" class="primary-button" @click="startNew">Create new recipe</button>
          </div>

          <div class="stat-grid">
            <div class="stat-card">
              <strong>{{ recipes.length }}</strong>
              <span>Total recipes</span>
            </div>
            <div class="stat-card">
              <strong>{{ pendingCount }}</strong>
              <span>Pending suggestions</span>
            </div>
            <div class="stat-card">
              <strong>{{ ratingCount }}</strong>
              <span>Ratings received</span>
            </div>
            <div class="stat-card">
              <strong>{{ averageRating ?? '—' }}</strong>
              <span>Average rating</span>
            </div>
          </div>

          <p v-if="message" class="dash-message" role="alert">{{ message }}</p>

          <div class="work-grid" :class="{ 'with-panel': panelOpen }">
            <!-- recipe library -->
            <section class="library">
              <div class="library-header">
                <div>
                  <h2>Recipe library</h2>
                  <p>{{ recipes.length }} recipes</p>
                </div>
                <input
                  v-model="searchText"
                  class="library-search"
                  type="search"
                  placeholder="Search recipes"
                />
              </div>

              <p v-if="loading" class="library-empty">Loading recipes...</p>
              <p v-else-if="!shownRecipes.length" class="library-empty">No recipes found.</p>

              <table v-else class="library-table">
                <thead>
                  <tr>
                    <th>Recipe</th>
                    <th>Mealtime</th>
                    <th>Added</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="recipe in shownRecipes" :key="recipe.id">
                    <td>
                      <div class="recipe-cell">
                        <img :src="recipe.image || defaultImage" alt="" class="recipe-thumb" />
                        <strong>{{ recipe.name }}</strong>
                      </div>
                    </td>
                    <td>{{ recipe.mealTime }}</td>
                    <td>{{ recipe.added }}</td>
                    <td>
                      <button type="button" class="delete-button" @click="deleteRecipe(recipe)">
                        Delete
                      </button>
                    </td>
                  </tr>
                </tbody>
              </table>
            </section>

            <!-- new recipe panel -->
            <section v-if="panelOpen" class="edit-panel">
              <form @submit.prevent="createRecipe">
                <div class="edit-header">
                  <div>
                    <h2>New recipe</h2>
                    <p v-if="justSaved">Recipe created. You can add another one.</p>
                  </div>
                  <span v-if="justSaved" class="saved-pill">Saved</span>
                </div>

                <label class="field-label" for="recipe-name">Recipe name</label>
                <input id="recipe-name" v-model="form.name" class="field" type="text" required />

                <label class="field-label" for="recipe-description">Description</label>
                <input id="recipe-description" v-model="form.description" class="field" type="text" />

                <div class="field-row">
                  <div>
                    <label class="field-label" for="recipe-mealtime">Mealtime</label>
                    <select id="recipe-mealtime" v-model="form.mealTimeId" class="field">
                      <option :value="null">Choose...</option>
                      <option v-for="item in mealTimes" :key="item.id" :value="item.id">
                        {{ item.name }}
                      </option>
                    </select>
                  </div>
                  <div>
                    <label class="field-label" for="recipe-time">Prep time (min)</label>
                    <input id="recipe-time" v-model.number="form.prepMinutes" class="field" type="number" min="0" />
                  </div>
                  <div>
                    <label class="field-label" for="recipe-servings">Servings</label>
                    <input id="recipe-servings" v-model.number="form.servings" class="field" type="number" min="1" />
                  </div>
                </div>

                <label class="field-label" for="recipe-image">Photo</label>
                <input
                  id="recipe-image"
                  ref="fileInput"
                  class="file-input"
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  @change="chooseImage"
                />
                <p class="photo-hint">JPG, PNG or WebP, up to 5 MB. Without a photo, a default picture is shown.</p>
                <div class="image-preview">
                  <img :src="imagePreview || defaultImage" alt="Photo preview" />
                  <button v-if="imagePreview" type="button" class="cancel-button" @click="clearImage">
                    Remove
                  </button>
                  <span v-else class="photo-hint">Default picture</span>
                </div>

                <label class="field-label" for="recipe-method">Method (one step per line)</label>
                <textarea id="recipe-method" v-model="form.instructions" class="field" rows="6" />

                <p class="field-label">Nutrition per serving</p>
                <div class="nutrition-grid">
                  <label>Calories<input v-model.number="form.calories" class="field" type="number" min="0" /></label>
                  <label>Protein (g)<input v-model.number="form.protein" class="field" type="number" min="0" step="0.1" /></label>
                  <label>Carbs (g)<input v-model.number="form.carbs" class="field" type="number" min="0" step="0.1" /></label>
                  <label>Fat (g)<input v-model.number="form.fat" class="field" type="number" min="0" step="0.1" /></label>
                  <label>Sodium (mg)<input v-model.number="form.sodium" class="field" type="number" min="0" /></label>
                  <label>Sat. fat (g)<input v-model.number="form.saturatedFat" class="field" type="number" min="0" step="0.1" /></label>
                  <label>Trans fat (g)<input v-model.number="form.transFat" class="field" type="number" min="0" step="0.1" /></label>
                </div>

                <div class="edit-actions">
                  <button type="button" class="cancel-button" @click="closePanel">Close</button>
                  <button type="submit" class="primary-button" :disabled="saving">
                    {{ saving ? 'Saving...' : 'Create recipe' }}
                  </button>
                </div>
              </form>
            </section>
          </div>
        </template>
            <AdminIngredients v-else-if="section === 'ingredients'" />

        <!-- other sections: built in the next steps -->
        <template v-else>
          
          <h1>Coming soon</h1>
          <p class="dash-subtitle">This section is not built yet.</p>
          
        </template>
      </main>
    </div>
  </div>
</template>

<style scoped src="../assets/styles/components/admin-dashboard.css"></style>