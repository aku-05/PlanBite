<script setup lang="ts">
import { ref, computed, onMounted } from 'vue'
import { supabase } from '@/lib/supabase'

// tells the parent page to refresh its counts and the recipe list
const emit = defineEmits<{ changed: [] }>()

interface Suggestion {
  id: number
  name: string
  image: string | null
  mealTime: string
  submitted: string
}

// everything about one suggestion (shown in the panel)
interface Detail {
  id: number
  name: string
  description: string | null
  instructions: string | null
  servings: number | null
  mealTimeId: number | null
  mealTime: string
  missingIngredients: string | null
  status: string
  submitted: string
  image: string | null
}

// shown when a suggestion has no photo (same picture as the recipe library)
const defaultImage = '/images/default-recipe.svg'

const suggestions = ref<Suggestion[]>([])
const listShown = ref(false)
const loading = ref(false)
const searchText = ref('')
const message = ref('') // problems
const success = ref('') // good news after approve / disapprove

// numbers for the stat cards (loaded right away, without the list)
const totalCount = ref(0)
const pendingCount = ref(0)

// details panel
const panelOpen = ref(false)
const viewing = ref<Detail | null>(null)
const busy = ref(false)

// suggestions the admin has already opened ("read"). Saved in the browser, so a refresh keeps them.
const VIEWED_KEY = 'planbite-viewed-suggestions'

function loadViewed(): number[] {
  try {
    const list = JSON.parse(localStorage.getItem(VIEWED_KEY) ?? '[]')
    return Array.isArray(list) ? list.filter((id): id is number => typeof id === 'number') : []
  } catch {
    return []
  }
}

const viewedIds = ref<number[]>(loadViewed())

function markViewed(id: number) {
  if (viewedIds.value.includes(id)) return
  viewedIds.value.push(id)
  try {
    localStorage.setItem(VIEWED_KEY, JSON.stringify(viewedIds.value))
  } catch {
    // storage blocked: the row is still green until the page is refreshed
  }
}

// Get the name from a Supabase relation (it can come as an object or a list)
function nameOf(value: unknown): string {
  const item = Array.isArray(value) ? value[0] : value
  if (item && typeof item === 'object' && 'name' in item) return String(item.name)
  return ''
}

// 2026-11-14T17:30:00Z -> "Nov 14, 2026, 12:30 p.m." (in the admin's own time zone)
function formatTime(value: string | null): string {
  if (!value) return '—'
  return new Date(value).toLocaleString('en-CA', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  })
}

// "1. Boil water\n2. Add pasta" -> ["Boil water", "Add pasta"]
function textToSteps(text: string | null): string[] {
  return (text ?? '')
    .split('\n')
    .map((line) => line.replace(/^\s*\d+[.)]\s*/, '').trim())
    .filter(Boolean)
}

// "pending" -> "Pending"
function statusLabel(status: string): string {
  return status ? status.charAt(0).toUpperCase() + status.slice(1) : '—'
}

// Find the bucket and file path inside a Supabase storage link
function storageTarget(url: string | null): { bucket: string; path: string } | null {
  if (!url) return null
  const match = url.match(/\/storage\/v1\/object\/(?:public|sign)\/([^/]+)\/(.+?)(?:\?.*)?$/)
  const bucket = match?.[1]
  const path = match?.[2]
  if (!bucket || !path) return null
  return { bucket, path: decodeURIComponent(path) }
}

// Delete the photo file of a suggestion. Gives true if there is nothing left to delete.
async function deleteImageFile(url: string | null): Promise<boolean> {
  const target = storageTarget(url)
  if (!target) return true
  const { data, error } = await supabase.storage.from(target.bucket).remove([target.path])
  return !error && (data?.length ?? 0) > 0
}

async function loadCounts() {
  const total = await supabase
    .from('recipe_suggestions')
    .select('*', { count: 'exact', head: true })
  totalCount.value = total.count ?? 0

  const pending = await supabase
    .from('recipe_suggestions')
    .select('*', { count: 'exact', head: true })
    .eq('status', 'pending')
  pendingCount.value = pending.count ?? 0
}

// the full list (loaded when the admin presses the button), newest first
async function loadList() {
  loading.value = true
  message.value = ''
  const { data, error } = await supabase
    .from('recipe_suggestions')
    .select('id, name, image_url, submitted_at, meal_times(name)')
    .order('submitted_at', { ascending: false })
  loading.value = false

  if (error) {
    message.value = 'Could not load suggestions: ' + error.message
    return
  }

  suggestions.value = (data ?? []).map((row) => ({
    id: row.id,
    name: row.name,
    image: row.image_url,
    mealTime: nameOf(row.meal_times) || '—',
    submitted: formatTime(row.submitted_at),
  }))
  totalCount.value = suggestions.value.length
}

async function toggleList() {
  if (listShown.value) {
    listShown.value = false
    return
  }
  listShown.value = true
  await loadList()
}

onMounted(loadCounts)

const shownSuggestions = computed(() => {
  const text = searchText.value.trim().toLowerCase()
  if (!text) return suggestions.value
  return suggestions.value.filter((item) => item.name.toLowerCase().includes(text))
})

// VIEW: load every column of one suggestion and show it in the panel
async function openView(id: number) {
  message.value = ''
  success.value = ''

  const { data, error } = await supabase
    .from('recipe_suggestions')
    .select(
      'id, name, description, instructions, servings, meal_time_id, missing_ingredients, status, submitted_at, image_url, meal_times(name)',
    )
    .eq('id', id)
    .single()

  if (error || !data) {
    message.value = 'Could not open the suggestion: ' + (error?.message ?? 'not found')
    return
  }

  viewing.value = {
    id: data.id,
    name: data.name,
    description: data.description,
    instructions: data.instructions,
    servings: data.servings,
    mealTimeId: data.meal_time_id,
    mealTime: nameOf(data.meal_times) || '—',
    missingIngredients: data.missing_ingredients,
    status: data.status ?? '',
    submitted: formatTime(data.submitted_at),
    image: data.image_url,
  }
  panelOpen.value = true
  markViewed(id)
}

function closePanel() {
  panelOpen.value = false
  viewing.value = null
}

// everything that changes after an approve or disapprove
async function refreshAll() {
  await loadCounts()
  if (listShown.value) await loadList()
  emit('changed')
}

// APPROVE: move the suggestion to the recipes (copy it, then remove it from suggestions).
// The photo file stays, because the new recipe uses it.
async function approve() {
  const item = viewing.value
  if (!item || item.status !== 'pending') return
  if (!window.confirm(`Approve "${item.name}"? It will be moved to the recipes.`)) return

  message.value = ''
  success.value = ''
  busy.value = true

  const { data: created, error } = await supabase
    .from('recipes')
    .insert({
      name: item.name,
      description: item.description,
      instructions: item.instructions,
      servings: item.servings,
      meal_time_id: item.mealTimeId,
      image_url: item.image,
    })
    .select('id')
    .single()

  if (error || !created) {
    busy.value = false
    message.value = 'Could not add the recipe: ' + (error?.message ?? 'nothing was created')
    return
  }

  // the recipe exists, so the suggestion can leave the suggestions table
  const { data: removed, error: removeError } = await supabase
    .from('recipe_suggestions')
    .delete()
    .eq('id', item.id)
    .select('id')

  if (removeError || !removed?.length) {
    // undo, so the same recipe is not added twice
    await supabase.from('recipes').delete().eq('id', created.id)
    busy.value = false
    message.value =
      'Could not move the suggestion: ' +
      (removeError?.message ?? 'nothing was deleted (check that you are signed in as admin)')
    return
  }

  busy.value = false
  closePanel()
  suggestions.value = suggestions.value.filter((row) => row.id !== item.id)
  success.value = `"${item.name}" was approved and moved to the recipes. Open it in the Recipes tab to add its ingredients and equipment.`
  await refreshAll()
}

// DISAPPROVE: delete the suggestion and its photo
async function disapprove() {
  const item = viewing.value
  if (!item || item.status !== 'pending') return
  if (!window.confirm(`Disapprove "${item.name}"? The suggestion and its photo will be deleted. This cannot be undone.`)) return

  message.value = ''
  success.value = ''
  busy.value = true

  const { data: removed, error } = await supabase
    .from('recipe_suggestions')
    .delete()
    .eq('id', item.id)
    .select('id')

  if (error || !removed?.length) {
    busy.value = false
    message.value =
      'Could not delete the suggestion: ' +
      (error?.message ?? 'nothing was deleted (check that you are signed in as admin)')
    return
  }

  const imageDeleted = await deleteImageFile(item.image)
  busy.value = false

  closePanel()
  suggestions.value = suggestions.value.filter((row) => row.id !== item.id)
  if (imageDeleted) {
    success.value = `"${item.name}" was disapproved and deleted.`
  } else {
    message.value = 'The suggestion was deleted, but its photo file could not be removed from storage.'
  }
  await refreshAll()
}
</script>

<template>
  <div class="dash-heading">
    <div>
      <h1>Suggestion management</h1>
      <p class="dash-subtitle">Review the recipes suggested by the community.</p>
    </div>
  </div>

  <div class="stat-grid">
    <div class="stat-card">
      <strong>{{ totalCount }}</strong>
      <span>Total suggestions</span>
    </div>
    <div class="stat-card">
      <strong>{{ pendingCount }}</strong>
      <span>Pending suggestions</span>
    </div>
  </div>

  <p v-if="message" class="dash-message" role="alert">{{ message }}</p>
  <p v-if="success" class="dash-success" role="status">{{ success }}</p>

  <div class="work-grid" :class="{ 'with-panel': panelOpen }">
    <!-- suggestion library -->
    <section class="library">
      <div class="library-header">
        <div>
          <h2>Suggestion library</h2>
          <p>{{ totalCount }} suggestions</p>
        </div>
        <input
          v-if="listShown"
          v-model="searchText"
          class="library-search"
          type="search"
          placeholder="Search suggestions"
        />
      </div>

      <template v-if="listShown">
        <p v-if="loading" class="library-empty">Loading suggestions...</p>
        <p v-else-if="!shownSuggestions.length" class="library-empty">No suggestions found.</p>

        <table v-else class="library-table">
          <thead>
            <tr>
              <th>Recipe</th>
              <th>Mealtime</th>
              <th>Submitted</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="item in shownSuggestions"
              :key="item.id"
              :class="{ 'is-viewed': viewedIds.includes(item.id) }"
            >
              <td>
                <div class="recipe-cell">
                  <img :src="item.image || defaultImage" alt="" class="recipe-thumb" />
                  <strong>{{ item.name }}</strong>
                </div>
              </td>
              <td>{{ item.mealTime }}</td>
              <td>{{ item.submitted }}</td>
              <td>
                <button
                  type="button"
                  class="cancel-button"
                  :class="{ 'view-done': viewedIds.includes(item.id) }"
                  @click="openView(item.id)"
                >
                  View
                </button>
              </td>
            </tr>
          </tbody>
        </table>
      </template>

      <!-- button at the bottom of the card -->
      <div class="edit-actions">
        <button type="button" class="cancel-button" @click="toggleList">
          {{ listShown ? 'Hide suggestion list' : 'Show suggestion list' }}
        </button>
      </div>
    </section>

    <!-- details panel (nothing can be edited here, only approve or disapprove) -->
    <section v-if="panelOpen && viewing" class="edit-panel">
      <div class="edit-header">
        <div>
          <h2>Suggestion details</h2>
        </div>
        <span class="saved-pill">{{ statusLabel(viewing.status) }}</span>
      </div>

      <div class="image-preview">
        <img :src="viewing.image || defaultImage" alt="Suggestion photo" />
      </div>

      <p class="field-label">Recipe name</p>
      <p class="detail-value">{{ viewing.name }}</p>

      <p class="field-label">Description</p>
      <p class="detail-value">{{ viewing.description || '—' }}</p>

      <div class="detail-row">
        <div>
          <p class="field-label">Mealtime</p>
          <p class="detail-value">{{ viewing.mealTime }}</p>
        </div>
        <div>
          <p class="field-label">Servings</p>
          <p class="detail-value">{{ viewing.servings ?? '—' }}</p>
        </div>
      </div>

      <p class="field-label">Method</p>
      <ol v-if="textToSteps(viewing.instructions).length" class="detail-steps">
        <li v-for="(step, index) in textToSteps(viewing.instructions)" :key="index">{{ step }}</li>
      </ol>
      <p v-else class="detail-value">—</p>

      <p class="field-label">Missing ingredients</p>
      <p class="detail-value">{{ viewing.missingIngredients || '—' }}</p>

      <p class="field-label">Submitted</p>
      <p class="detail-value">{{ viewing.submitted }}</p>

      <div class="edit-actions">
        <button type="button" class="cancel-button" @click="closePanel">Close</button>
        <template v-if="viewing.status === 'pending'">
          <button
            type="button"
            class="icon-button reject"
            title="Disapprove"
            aria-label="Disapprove"
            :disabled="busy"
            @click="disapprove"
          >
            ✕
          </button>
          <button
            type="button"
            class="icon-button accept"
            title="Approve"
            aria-label="Approve"
            :disabled="busy"
            @click="approve"
          >
            {{ busy ? '…' : '✓' }}
          </button>
        </template>
      </div>
    </section>
  </div>
</template>

<style scoped src="../assets/styles/components/admin-dashboard.css"></style>

<style scoped>
.dash-success {
  margin: 0 0 14px;
  padding: 10px 14px;
  font-size: 12px;
  font-weight: 700;
  color: #1e6b3a;
  background: #e8f6ee;
  border-radius: var(--radius-sm);
}

.detail-value {
  margin: 0;
  font-size: 12px;
  line-height: 1.5;
  white-space: pre-line;
}

.detail-row {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 10px;
}

.detail-steps {
  margin: 0;
  padding-left: 18px;
  font-size: 12px;
  line-height: 1.6;
}

/* suggestions that were already opened look "read": green row, green View button */
.library-table tr.is-viewed td {
  background: #e8f6ee;
}

.library-table .view-done {
  color: #1e6b3a;
  border-color: #9fd5b3;
  background: #ffffff;
}

/* round ✓ (approve, green) and ✕ (disapprove, red) buttons */
.icon-button {
  width: 42px;
  height: 42px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 0;
  font-size: 20px;
  font-weight: 800;
  line-height: 1;
  color: #ffffff;
  border: 0;
  border-radius: 50%;
  cursor: pointer;
}

.icon-button.accept {
  background: #1e9e57;
}

.icon-button.accept:hover {
  background: #17844a;
}

.icon-button.reject {
  background: #d64545;
}

.icon-button.reject:hover {
  background: #b93636;
}

.icon-button:disabled {
  opacity: 0.6;
  cursor: default;
}
</style>