<script setup lang="ts">
import { ref, computed, onMounted, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { supabase } from '@/lib/supabase'
import AdminOverview from '@/components/AdminOverview.vue'
import { ingredientNutrition, ingredientUnits } from '@/data/ingredientNutrition'
import AdminIngredients from '@/components/AdminIngredients.vue'
import AdminSuggestions from '@/components/AdminSuggestions.vue'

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

// Every admin page has its own address (see router/index.ts), so a refresh stays on the page.
const route = useRoute()
const router = useRouter()

const navItems = [
  { id: 'overview', label: 'Overview', to: 'admin-overview' },
  { id: 'recipes', label: 'Recipes', to: 'admin-recipes' },
  { id: 'suggestions', label: 'Suggestions', to: 'admin-suggestions' },
  { id: 'ingredients', label: 'Recipe data', to: 'admin-recipe-data' },
  { id: 'settings', label: 'Settings', to: 'admin-settings' },
]

// The address decides which section is shown. Creating / editing a recipe is part of 'recipes'.
const section = computed(() => {
  switch (route.name) {
    case 'admin-recipes':
    case 'admin-recipe-new':
    case 'admin-recipe-edit':
      return 'recipes'
    case 'admin-suggestions':
      return 'suggestions'
    case 'admin-recipe-data':
      return 'ingredients'
    case 'admin-settings':
      return 'settings'
    default:
      return 'overview'
  }
})
const recipes = ref<AdminRecipe[]>([])
const mealTimes = ref<{ id: number; name: string }[]>([])
const equipmentList = ref<{ id: number; name: string }[]>([])
const pickedEquipment = ref<number[]>([])

type IngredientOption = { id: number; name: string; category: string }
const ingredientOptions = ref<IngredientOption[]>([])
const allUnits = ['g', 'ml', 'cup', 'tbsp', 'tsp', 'whole']
const chosenCategory = ref('') // step 1: the category, step 2 (below) only offers its ingredients
const chosenIngredientId = ref<number | null>(null)
const chosenQuantity = ref<number | null>(null)
const chosenUnit = ref('g')
const recipeIngredients = ref<{ ingredientId: number; name: string; quantity: number; unit: string }[]>([])

// Only the units that make sense for the chosen ingredient (no "5 tbsp of bread")
const units = computed(() => {
  const option = ingredientOptions.value.find((item) => item.id === chosenIngredientId.value)
  return (option && ingredientUnits[option.name]) || allUnits
})

// A different category: the old ingredient does not belong to it any more
watch(chosenCategory, () => {
  chosenIngredientId.value = null
})

// When an ingredient is picked, switch to its most natural unit
watch(chosenIngredientId, () => {
  chosenUnit.value = units.value[0] ?? 'g'
})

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

// which recipe is being edited (null = creating a new one)
const editingId = ref<number | null>(null)

// remembers the ingredients + servings as loaded, to see if they changed
const loadedKey = ref('')

// photo chosen from the computer
const imageFile = ref<File | null>(null)
const imagePreview = ref('')
const fileInput = ref<HTMLInputElement | null>(null)

// the photo the recipe has right now (edit mode)
const currentImageUrl = ref<string | null>(null)
const removeImage = ref(false)

// what the preview shows: a newly chosen photo, else the current one, else the default
const shownImage = computed(
  () => imagePreview.value || (removeImage.value ? '' : currentImageUrl.value) || defaultImage,
)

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

// method steps: one box per step
const steps = ref<string[]>([''])

function addStep() {
  steps.value.push('')
}

function removeStep(index: number) {
  steps.value.splice(index, 1)
  if (!steps.value.length) steps.value.push('')
}

// ["Boil water", "Add pasta"] -> "1. Boil water\n2. Add pasta" (same format as the seed recipes)
function stepsToText() {
  return steps.value
    .map((step) => step.trim())
    .filter(Boolean)
    .map((step, index) => `${index + 1}. ${step}`)
    .join('\n')
}

// "1. Boil water\n2. Add pasta" -> ["Boil water", "Add pasta"]
function textToSteps(text: string | null): string[] {
  const lines = (text ?? '')
    .split('\n')
    .map((line) => line.replace(/^\s*\d+[.)]\s*/, '').trim())
    .filter(Boolean)
  return lines.length ? lines : ['']
}

// a short text that describes the ingredients and servings right now
function ingredientsKey() {
  const list = recipeIngredients.value
    .map((item) => `${item.ingredientId}:${item.quantity}:${item.unit}`)
    .sort()
  return list.join('|') + '#' + toNumber(form.value.servings)
}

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

async function loadEquipment() {
  const { data } = await supabase.from('equipment').select('id, name').order('name')
  equipmentList.value = data ?? []
}

async function loadIngredients() {
  const { data } = await supabase
    .from('ingredients')
    .select('id, name, ingredient_categories(name)')
    .order('name')

  ingredientOptions.value = (data ?? []).map((row) => ({
    id: row.id,
    name: row.name,
    category: nameOf(row.ingredient_categories) || 'Other',
  }))
}

// ingredients grouped by category
const ingredientGroups = computed(() => {
  const groups: Record<string, IngredientOption[]> = {}
  for (const item of ingredientOptions.value) {
    ; (groups[item.category] ??= []).push(item)
  }
  return Object.entries(groups).sort(([a], [b]) => a.localeCompare(b))
})

// the first dropdown: category names
const categoryNames = computed(() => ingredientGroups.value.map(([category]) => category))

// the second dropdown: only the ingredients of the chosen category
const ingredientsInCategory = computed(
  () => ingredientGroups.value.find(([category]) => category === chosenCategory.value)?.[1] ?? [],
)

function addIngredient() {
  const option = ingredientOptions.value.find((item) => item.id === chosenIngredientId.value)

  if (!option || !chosenQuantity.value || chosenQuantity.value <= 0) {
    message.value = 'Choose an ingredient and a quantity.'
    return
  }
  if (recipeIngredients.value.some((item) => item.ingredientId === option.id)) {
    message.value = `${option.name} is already added.`
    return
  }

  message.value = ''
  recipeIngredients.value.push({
    ingredientId: option.id,
    name: option.name,
    quantity: chosenQuantity.value,
    unit: chosenUnit.value,
  })
  chosenIngredientId.value = null
  chosenQuantity.value = null
}

function removeIngredient(index: number) {
  recipeIngredients.value.splice(index, 1)
}

// Turn "1 cup", "2 tbsp", "1 whole"... into grams. Gives null if we can't tell.
function toGrams(item: { name: string; quantity: number; unit: string }): number | null {
  const info = ingredientNutrition[item.name]
  if (!info) return null

  if (item.unit === 'g') return item.quantity
  if (item.unit === 'whole') return info.gramsPerWhole ? item.quantity * info.gramsPerWhole : null

  // cup, tbsp, tsp and ml all start from grams per cup (1 cup = 250 ml)
  if (!info.gramsPerCup) return null
  if (item.unit === 'cup') return item.quantity * info.gramsPerCup
  if (item.unit === 'tbsp') return (item.quantity * info.gramsPerCup * 15) / 250
  if (item.unit === 'tsp') return (item.quantity * info.gramsPerCup * 5) / 250
  if (item.unit === 'ml') return (item.quantity * info.gramsPerCup) / 250
  return null
}

function roundOne(value: number) {
  return Math.round(value * 10) / 10
}

// Nutrition per serving, added up from the ingredients and updated live
const nutrition = computed(() => {
  const total = { calories: 0, protein: 0, carbs: 0, fat: 0, sodium: 0, saturatedFat: 0, transFat: 0 }
  const skipped: string[] = []

  for (const item of recipeIngredients.value) {
    const info = ingredientNutrition[item.name]
    const grams = toGrams(item)
    if (!info || grams === null) {
      skipped.push(item.name)
      continue
    }
    const factor = grams / 100
    total.calories += info.calories * factor
    total.protein += info.protein * factor
    total.carbs += info.carbs * factor
    total.fat += info.fat * factor
    total.sodium += info.sodium * factor
    total.saturatedFat += info.saturatedFat * factor
    total.transFat += info.transFat * factor
  }

  const servings = form.value.servings && form.value.servings > 0 ? form.value.servings : 1

  return {
    calories: Math.round(total.calories / servings),
    protein: roundOne(total.protein / servings),
    carbs: roundOne(total.carbs / servings),
    fat: roundOne(total.fat / servings),
    sodium: Math.round(total.sodium / servings),
    saturatedFat: roundOne(total.saturatedFat / servings),
    transFat: roundOne(total.transFat / servings),
    skipped,
  }
})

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
  loadEquipment()
  loadIngredients()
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

// Delete a photo file from the recipe-images bucket, given its public link
async function deleteImageFile(url: string | null) {
  if (!url) return
  const marker = '/recipe-images/'
  const index = url.indexOf(marker)
  if (index === -1) return
  const path = decodeURIComponent(url.slice(index + marker.length))
  await supabase.storage.from('recipe-images').remove([path])
}

function resetPicker() {
  chosenCategory.value = ''
  chosenIngredientId.value = null
  chosenQuantity.value = null
}

// Show an empty panel to create a recipe (runs when the address is /admin/recipes/new)
function openNewPanel() {
  message.value = ''
  justSaved.value = false
  editingId.value = null
  currentImageUrl.value = null
  removeImage.value = false
  form.value = emptyForm()
  steps.value = ['']
  pickedEquipment.value = []
  recipeIngredients.value = []
  resetPicker()
  clearImage()
  panelOpen.value = true
}

// Load an existing recipe from the database into the panel (runs when the address is
// /admin/recipes/12/edit, so it also works after a refresh)
async function openEditPanel(id: number) {
  message.value = ''
  justSaved.value = false

  const { data, error } = await supabase
    .from('recipes')
    .select(
      'id, name, description, instructions, servings, prep_minutes, image_url, meal_time_id, recipe_equipment(equipment_id), recipe_ingredients(ingredient_id, quantity, unit, ingredients(name))',
    )
    .eq('id', id)
    .single()

  if (error || !data) {
    message.value = 'Could not open the recipe: ' + (error?.message ?? 'not found')
    panelOpen.value = false
    router.replace({ name: 'admin-recipes' })
    return
  }

  form.value = {
    ...emptyForm(),
    name: data.name,
    description: data.description ?? '',
    servings: data.servings,
    prepMinutes: data.prep_minutes,
    mealTimeId: data.meal_time_id,
  }
  steps.value = textToSteps(data.instructions)
  pickedEquipment.value = (data.recipe_equipment ?? []).map((row) => row.equipment_id)
  recipeIngredients.value = (data.recipe_ingredients ?? []).map((row) => ({
    ingredientId: row.ingredient_id,
    name: nameOf(row.ingredients),
    quantity: Number(row.quantity),
    unit: row.unit ?? 'g',
  }))
  resetPicker()
  clearImage()
  editingId.value = id
  currentImageUrl.value = data.image_url
  removeImage.value = false
  panelOpen.value = true
  loadedKey.value = ingredientsKey()
}

function resetPanel() {
  panelOpen.value = false
  justSaved.value = false
  editingId.value = null
  currentImageUrl.value = null
  removeImage.value = false
  clearImage()
}

// The address decides what the recipes page shows: the list only, the new-recipe panel,
// or the edit panel of one recipe.
watch(
  () => [route.name, route.params.id] as const,
  ([name, id]) => {
    if (name === 'admin-recipe-new') openNewPanel()
    else if (name === 'admin-recipe-edit') openEditPanel(Number(id))
    else if (name === 'admin-recipes') resetPanel()
  },
  { immediate: true },
)

// "Create new recipe" button. When the new-recipe address is already open, the address
// does not change, so we clear the form ourselves.
function startNew() {
  if (route.name === 'admin-recipe-new') openNewPanel()
  else router.push({ name: 'admin-recipe-new' })
}

// "Update" button of a recipe row
function startEdit(recipe: AdminRecipe) {
  if (route.name === 'admin-recipe-edit' && Number(route.params.id) === recipe.id) {
    openEditPanel(recipe.id)
  } else {
    router.push({ name: 'admin-recipe-edit', params: { id: recipe.id } })
  }
}

function closePanel() {
  router.push({ name: 'admin-recipes' })
}

// Save the new recipe in Supabase
async function createRecipe() {

  if (editingId.value !== null) return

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

  // nutrition comes from the ingredients (empty if there are no ingredients)
  const calculated = recipeIngredients.value.length ? nutrition.value : null
  const { data: created, error } = await supabase.from('recipes').insert({
    name: form.value.name.trim(),
    description: form.value.description.trim() || null,
    instructions: stepsToText() || null,
    servings: toNumber(form.value.servings),
    prep_minutes: toNumber(form.value.prepMinutes),
    meal_time_id: toNumber(form.value.mealTimeId),
    image_url: imageUrl,
    calories: calculated?.calories ?? null,
    protein_g: calculated?.protein ?? null,
    carbs_g: calculated?.carbs ?? null,
    fat_g: calculated?.fat ?? null,
    sodium_mg: calculated?.sodium ?? null,
    saturated_fat_g: calculated?.saturatedFat ?? null,
    trans_fat_g: calculated?.transFat ?? null,
  }).select('id').single()

  saving.value = false

  if (error) {
    message.value = 'Could not create the recipe: ' + error.message
    return
  }

  // link the chosen equipment to the new recipe
  if (created && pickedEquipment.value.length) {
    const { error: equipmentError } = await supabase.from('recipe_equipment').insert(
      pickedEquipment.value.map((equipmentId) => ({
        recipe_id: created.id,
        equipment_id: equipmentId,
      })),
    )
    if (equipmentError) {
      message.value = 'Recipe saved, but the equipment was not: ' + equipmentError.message
    }
  }

  // link the ingredients to the new recipe
  if (created && recipeIngredients.value.length) {
    const { error: ingredientError } = await supabase.from('recipe_ingredients').insert(
      recipeIngredients.value.map((item) => ({
        recipe_id: created.id,
        ingredient_id: item.ingredientId,
        quantity: item.quantity,
        unit: item.unit,
      })),
    )
    if (ingredientError) {
      message.value = 'Recipe saved, but the ingredients were not: ' + ingredientError.message
    }
  }

  // ready for the next recipe
  form.value = emptyForm()
  steps.value = ['']
  pickedEquipment.value = []
  recipeIngredients.value = []
  resetPicker()
  clearImage()
  justSaved.value = true
  await loadRecipes()
}

// The form's Save button: create a new recipe or save changes to an old one
function saveRecipe() {
  return editingId.value === null ? createRecipe() : updateRecipe()
}

// Save changes to an existing recipe
async function updateRecipe() {
  const id = editingId.value
  if (id === null) return

  message.value = ''
  justSaved.value = false

  if (!form.value.name.trim()) {
    message.value = 'The recipe needs a name.'
    return
  }

  saving.value = true

  const changes: Record<string, unknown> = {
    name: form.value.name.trim(),
    description: form.value.description.trim() || null,
    instructions: stepsToText() || null,
    servings: toNumber(form.value.servings),
    prep_minutes: toNumber(form.value.prepMinutes),
    meal_time_id: toNumber(form.value.mealTimeId),
  }

  // only recalculate nutrition if the ingredients or servings changed,
  // so the original recipes keep their saved numbers
  if (ingredientsKey() !== loadedKey.value) {
    const calculated = recipeIngredients.value.length ? nutrition.value : null
    changes.calories = calculated?.calories ?? null
    changes.protein_g = calculated?.protein ?? null
    changes.carbs_g = calculated?.carbs ?? null
    changes.fat_g = calculated?.fat ?? null
    changes.sodium_mg = calculated?.sodium ?? null
    changes.saturated_fat_g = calculated?.saturatedFat ?? null
    changes.trans_fat_g = calculated?.transFat ?? null
  }

  // photo: a new one replaces the old one, "Remove photo" goes back to the default.
  // undefined = leave the photo alone
  let newImageUrl: string | null | undefined
  if (imageFile.value) {
    const uploaded = await uploadImage(imageFile.value, form.value.name)
    if (!uploaded) {
      saving.value = false
      return
    }
    newImageUrl = uploaded
  } else if (removeImage.value) {
    newImageUrl = null
  }
  if (newImageUrl !== undefined) changes.image_url = newImageUrl

  const { data: updated, error } = await supabase
    .from('recipes')
    .update(changes)
    .eq('id', id)
    .select('id')

  if (error || !updated?.length) {
    saving.value = false
    if (newImageUrl) await deleteImageFile(newImageUrl)
    message.value = 'Could not save the changes: ' + (error?.message ?? 'nothing was updated (check that you are signed in as admin)')
    return
  }

  // the recipe saved, so the old photo file can go
  if (newImageUrl !== undefined) {
    await deleteImageFile(currentImageUrl.value)
    currentImageUrl.value = newImageUrl
    removeImage.value = false
    clearImage()
  }

  let problem = ''

  // replace the equipment
  const clearEquipment = await supabase.from('recipe_equipment').delete().eq('recipe_id', id)
  if (clearEquipment.error) problem = clearEquipment.error.message
  if (!problem && pickedEquipment.value.length) {
    const addEquipment = await supabase.from('recipe_equipment').insert(
      pickedEquipment.value.map((equipmentId) => ({ recipe_id: id, equipment_id: equipmentId })),
    )
    if (addEquipment.error) problem = addEquipment.error.message
  }

  // replace the ingredients
  const clearIngredients = await supabase.from('recipe_ingredients').delete().eq('recipe_id', id)
  if (!problem && clearIngredients.error) problem = clearIngredients.error.message
  if (!problem && recipeIngredients.value.length) {
    const addIngredients = await supabase.from('recipe_ingredients').insert(
      recipeIngredients.value.map((item) => ({
        recipe_id: id,
        ingredient_id: item.ingredientId,
        quantity: item.quantity,
        unit: item.unit,
      })),
    )
    if (addIngredients.error) problem = addIngredients.error.message
  }

  saving.value = false

  if (problem) {
    message.value = 'The recipe was saved, but something else was not: ' + problem
    return
  }

  loadedKey.value = ingredientsKey()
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

  await deleteImageFile(recipe.image)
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
        <router-link v-for="item in navItems.slice(0, 3)" :key="item.id" :to="{ name: item.to }"
          :class="{ active: section === item.id }">
          {{ item.label }}
        </router-link>
      </nav>

      <button type="button" class="dash-signout" @click="$emit('signOut')">Sign out</button>
    </header>

    <div class="dash-body">
      <!-- dark sidebar -->
      <aside class="dash-sidebar">
        <p class="dash-sidebar-label">Admin workspace</p>
        <router-link v-for="item in navItems" :key="item.id" :to="{ name: item.to }" class="dash-nav-item"
          :class="{ active: section === item.id }">
          {{ item.label }}
          <span v-if="item.id === 'suggestions' && pendingCount" class="dash-badge">
            {{ pendingCount }}
          </span>
        </router-link>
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
                <input v-model="searchText" class="library-search" type="search" placeholder="Search recipes" />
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
                    <td class="row-actions">
                      <button type="button" class="cancel-button" @click="startEdit(recipe)">Update</button>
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
              <form @submit.prevent="saveRecipe">
                <div class="edit-header">
                  <div>
                    <h2>{{ editingId ? 'Update recipe' : 'New recipe' }}</h2>
                    <p v-if="justSaved">{{ editingId ? 'Changes saved.' : 'Recipe created. You can add another one.' }}
                    </p>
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

                <p class="field-label">Ingredients</p>
                <div class="ingredient-add">
                  <!-- step 1: category -->
                  <select v-model="chosenCategory" class="field ingredient-select" aria-label="Ingredient category">
                    <option value="">1. Choose a category...</option>
                    <option v-for="category in categoryNames" :key="category" :value="category">{{ category }}</option>
                  </select>
                  <!-- step 2: ingredient of that category -->
                  <select v-model="chosenIngredientId" class="field ingredient-select" :disabled="!chosenCategory"
                    aria-label="Ingredient">
                    <option :value="null">{{ chosenCategory ? '2. Choose an ingredient...' : '2. Pick a category first'
                      }}
                    </option>
                    <option v-for="item in ingredientsInCategory" :key="item.id" :value="item.id">{{ item.name }}
                    </option>
                  </select>
                  <input v-model.number="chosenQuantity" class="field" type="number" min="0" step="any"
                    placeholder="Quantity" :disabled="chosenIngredientId === null" />
                  <select v-model="chosenUnit" class="field" :disabled="chosenIngredientId === null">
                    <option v-for="unit in units" :key="unit" :value="unit">{{ unit }}</option>
                  </select>
                  <button type="button" class="cancel-button" @click="addIngredient">+ Add</button>
                </div>
                <ul v-if="recipeIngredients.length" class="ingredient-added">
                  <li v-for="(item, index) in recipeIngredients" :key="item.ingredientId">
                    <span>{{ item.quantity }} {{ item.unit }} {{ item.name }}</span>
                    <button type="button" class="step-remove" aria-label="Remove ingredient"
                      @click="removeIngredient(index)">×</button>
                  </li>
                </ul>

                <p class="field-label">Equipment</p>
                <div class="check-grid">
                  <label v-for="item in equipmentList" :key="item.id" class="check-item">
                    <input v-model="pickedEquipment" type="checkbox" :value="item.id" />
                    {{ item.name }}
                  </label>
                </div>

                <label class="field-label" for="recipe-image">Photo</label>
                <input id="recipe-image" ref="fileInput" class="file-input" type="file"
                  accept="image/jpeg,image/png,image/webp" @change="chooseImage" />
                <p class="photo-hint">JPG, PNG or WebP, up to 5 MB. Without a photo, a default picture is shown.</p>
                <div class="image-preview">
                  <img :src="shownImage" alt="Photo preview" />
                  <button v-if="imagePreview" type="button" class="cancel-button" @click="clearImage">
                    Remove
                  </button>
                  <button v-else-if="currentImageUrl && !removeImage" type="button" class="cancel-button"
                    @click="removeImage = true">
                    Remove photo
                  </button>
                  <span v-else class="photo-hint">Default picture</span>
                </div>

                <p class="field-label">Method</p>
                <div v-for="(step, index) in steps" :key="index" class="step-row">
                  <span class="step-number">{{ index + 1 }}</span>
                  <input v-model="steps[index]" class="field" type="text" placeholder="Describe this step" />
                  <button type="button" class="step-remove" aria-label="Remove step"
                    @click="removeStep(index)">×</button>
                </div>
                <button type="button" class="cancel-button add-step" @click="addStep">+ Add step</button>

                <p class="field-label">Nutrition per serving</p>
                <p class="photo-hint">Calculated automatically from the ingredients when you save.</p>

                <p v-if="message" class="dash-message" role="alert">{{ message }}</p>

                <div class="edit-actions">
                  <button type="button" class="cancel-button" @click="closePanel">Close</button>
                  <button type="submit" class="primary-button" :disabled="saving">
                    {{ saving ? 'Saving...' : editingId ? 'Update recipe' : 'Create recipe' }}
                  </button>
                </div>
              </form>
            </section>
          </div>
        </template>
        <AdminIngredients v-else-if="section === 'ingredients'" />
       <AdminSuggestions v-else-if="section === 'suggestions'" @changed="loadStats(); loadRecipes()" />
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
