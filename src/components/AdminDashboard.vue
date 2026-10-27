<script setup lang="ts">
import { ref, computed, onMounted } from 'vue'
import { supabase } from '@/lib/supabase'

defineEmits<{ signOut: [] }>()

interface AdminRecipe {
  id: number
  name: string
  image: string | null
  mealTime: string
  added: string
}

const navItems = [
  { id: 'overview', label: 'Overview' },
  { id: 'recipes', label: 'Recipes' },
  { id: 'suggestions', label: 'Suggestions' },
  { id: 'ingredients', label: 'Ingredients' },
  { id: 'settings', label: 'Settings' },
]

const section = ref('recipes')
const recipes = ref<AdminRecipe[]>([])
const searchText = ref('')
const loading = ref(true)
const message = ref('')

// numbers for the stat cards
const pendingCount = ref(0)
const ratingCount = ref(0)
const averageRating = ref<number | null>(null)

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
  loadStats()
})

// Recipes shown in the table, narrowed by the search box
const shownRecipes = computed(() => {
  const text = searchText.value.trim().toLowerCase()
  if (!text) return recipes.value
  return recipes.value.filter((recipe) => recipe.name.toLowerCase().includes(text))
})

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
        <!-- recipes section -->
        <template v-if="section === 'recipes'">
          <h1>Recipe management</h1>
          <p class="dash-subtitle">Maintain the library and review community submissions.</p>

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
                      <img v-if="recipe.image" :src="recipe.image" alt="" class="recipe-thumb" />
                      <span v-else class="recipe-thumb" />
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
        </template>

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