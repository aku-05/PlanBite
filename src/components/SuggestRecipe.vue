<script setup lang="ts">
import { ref, computed, watch } from 'vue'
import { supabase } from '@/lib/supabase'
import type { Ingredients, Mealtime, Equipment } from './MatchFilter.vue'
import LogoAnimation from '@/components/LogoAnimation.vue'

interface Props {
  ingredients?: Ingredients[]
  mealtimes?: Mealtime[]
  equipment?: Equipment[]
}

const props = withDefaults(defineProps<Props>(), {})

// Form state
const recipeName = ref('')
const selectedMealtime = ref<number | null>(null)
const selectedIngredients = ref<Array<{ id: number; quantity: number; unit: string }>>([])
const ingredientSearch = ref('')
const selectedEquipment = ref<number[]>([])
const description = ref('')
const steps = ref<string[]>([''])
const isSubmitting = ref(false)
const submitMessage = ref('')
const submitError = ref('')
const showAllIngredients = ref(false)
const isDuplicateRecipeName = ref(false)
const isCheckingRecipeName = ref(false)
const duplicateCheckTimeout = ref<ReturnType<typeof setTimeout> | null>(null)

// How many people the recipe serves (the ingredient quantities are for this many)
const MIN_SERVINGS = 1
const MAX_SERVINGS = 20
const DEFAULT_SERVINGS = 2
const servings = ref<number | null>(DEFAULT_SERVINGS)

// How long the recipe takes, in minutes (saved with the suggestion, copied to the recipe on approval)
const MIN_PREP_MINUTES = 1
const MAX_PREP_MINUTES = 600
const prepMinutes = ref<number | null>(null)

// Common units for cooking (must match the unit check constraint in the database)
const COMMON_UNITS = ['g', 'ml', 'cup', 'tbsp', 'tsp', 'whole']

// Image upload
const defaultImage = '/images/default-recipe.png'
const maxImageSize = 5 * 1024 * 1024 // 5 MB
const allowedImageTypes = ['image/jpeg', 'image/png', 'image/webp']
const imageFile = ref<File | null>(null)
const imagePreview = ref('')
const fileInput = ref<HTMLInputElement | null>(null)

// Computed properties
const allIngredients = computed(() => props.ingredients ?? [])
const mealtimes = computed(() => props.mealtimes ?? [])
const equipmentOptions = computed(() => props.equipment ?? [])

// Group ingredients by category
const categories = computed(() => {
  const cats = props.ingredients?.map((ing) => ing.category) ?? []
  return [...new Set(cats)].sort((a, b) => a.localeCompare(b))
})

const ingredientsByCategory = computed(() =>
  categories.value.map((cat) => ({
    name: cat,
    items: allIngredients.value.filter((i) => i.category === cat),
  })),
)

const shownCategories = computed(() =>
  showAllIngredients.value ? ingredientsByCategory.value : ingredientsByCategory.value.slice(0, 4),
)

const hiddenCountCategories = computed(() => Math.max(ingredientsByCategory.value.length - 4, 0))

// Filtered ingredients based on search
const searchResults = computed(() => {
  const text = ingredientSearch.value.trim().toLowerCase()
  if (!text || text.length < 1) return []

  return allIngredients.value
    .filter(
      (ing) =>
        ing.name.toLowerCase().includes(text) &&
        !selectedIngredients.value.some((selected) => selected.id === ing.id),
    )
    .slice(0, 8)
})

// Add ingredient from search
function addIngredient(ingredientId: number) {
  if (!selectedIngredients.value.some((ing) => ing.id === ingredientId)) {
    selectedIngredients.value.push({ id: ingredientId, quantity: 1, unit: 'cup' })
  }
  ingredientSearch.value = ''
}

// Remove ingredient
function removeIngredient(ingredientId: number) {
  selectedIngredients.value = selectedIngredients.value.filter((ing) => ing.id !== ingredientId)
}

// Toggle ingredient from category list
function toggleIngredient(ingredientId: number) {
  const index = selectedIngredients.value.findIndex((ing) => ing.id === ingredientId)
  if (index > -1) {
    selectedIngredients.value.splice(index, 1)
  } else {
    selectedIngredients.value.push({ id: ingredientId, quantity: 1, unit: 'cup' })
  }
}

// Update ingredient quantity
function updateIngredientQuantity(ingredientId: number, quantity: number) {
  const ing = selectedIngredients.value.find((i) => i.id === ingredientId)
  if (ing) {
    ing.quantity = quantity
  }
}

// Update ingredient unit
function updateIngredientUnit(ingredientId: number, unit: string) {
  const ing = selectedIngredients.value.find((i) => i.id === ingredientId)
  if (ing) {
    ing.unit = unit
  }
}

// Toggle equipment
function toggleEquipment(equipmentId: number) {
  const index = selectedEquipment.value.indexOf(equipmentId)
  if (index > -1) {
    selectedEquipment.value.splice(index, 1)
  } else {
    selectedEquipment.value.push(equipmentId)
  }
}

// Step management functions
function addStep() {
  steps.value.push('')
}

function removeStep(index: number) {
  steps.value.splice(index, 1)
  if (!steps.value.length) steps.value.push('')
}

function stepsToText() {
  return steps.value
    .map((step) => step.trim())
    .filter(Boolean)
    .map((step, index) => `${index + 1}. ${step}`)
    .join('\n')
}

// Image upload handler
function chooseImage(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0] ?? null

  if (file && !allowedImageTypes.includes(file.type)) {
    submitError.value = 'Please choose a JPG, PNG or WebP image.'
    input.value = ''
    return
  }
  if (file && file.size > maxImageSize) {
    submitError.value = 'The photo must be smaller than 5 MB.'
    input.value = ''
    return
  }

  submitError.value = ''
  imageFile.value = file
  imagePreview.value = file ? URL.createObjectURL(file) : ''
}

function clearImage() {
  imageFile.value = null
  imagePreview.value = ''
  if (fileInput.value) fileInput.value.value = ''
}

// Upload the photo to Supabase Storage and return its public URL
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
    console.error('Image upload error:', error)
    submitError.value = 'Could not upload the photo: ' + error.message
    return null
  }

  const publicUrl = supabase.storage.from('recipe-images').getPublicUrl(path).data.publicUrl
  return publicUrl
}

// Check if recipe name already exists in database
async function checkRecipeNameDuplicate(name: string) {
  if (!name.trim() || name.trim().length < 2) {
    isDuplicateRecipeName.value = false
    return
  }

  isCheckingRecipeName.value = true
  try {
    const { data, error } = await supabase
      .from('recipes')
      .select('id')
      .ilike('name', name.trim())
      .limit(1)

    if (error) {
      console.error('Error checking recipe name:', error)
      isDuplicateRecipeName.value = false
      return
    }

    isDuplicateRecipeName.value = data && data.length > 0
  } catch (error) {
    console.error('Error checking recipe name:', error)
    isDuplicateRecipeName.value = false
  } finally {
    isCheckingRecipeName.value = false
  }
}

// Watch for recipe name changes with debounce
watch(recipeName, (newName) => {
  // Clear previous timeout
  if (duplicateCheckTimeout.value) {
    clearTimeout(duplicateCheckTimeout.value)
  }

  // Debounce: wait 500ms after user stops typing
  duplicateCheckTimeout.value = setTimeout(() => {
    checkRecipeNameDuplicate(newName)
  }, 500)
})

// Validate form and return error message if any field is missing
function getValidationErrors(): string[] {
  const errors: string[] = []
  if (!recipeName.value.trim()) errors.push('Recipe name')
  if (isDuplicateRecipeName.value) errors.push('A recipe with this name already exists')
  if (selectedMealtime.value === null) errors.push('Mealtime')
  if (!description.value.trim()) errors.push('Description')
  if (!isValidServings(servings.value)) {
    errors.push(`Servings (a whole number from ${MIN_SERVINGS} to ${MAX_SERVINGS})`)
  }
  if (!isValidPrepMinutes(prepMinutes.value)) {
    errors.push(`Prep time (whole minutes from ${MIN_PREP_MINUTES} to ${MAX_PREP_MINUTES})`)
  }
  if (selectedIngredients.value.length === 0) errors.push('At least one ingredient')
  // Check that all ingredients have quantity and unit
  if (selectedIngredients.value.some((ing) => ing.quantity <= 0 || !ing.unit.trim())) {
    errors.push('All ingredients need quantity and unit')
  }
  if (selectedEquipment.value.length === 0) errors.push('At least one equipment')
  // Check that at least one step has content
  if (!stepsToText().trim()) errors.push('At least one cooking step')
  return errors
}

function isValidPrepMinutes(value: number | null): value is number {
  return (
    typeof value === 'number' &&
    Number.isInteger(value) &&
    value >= MIN_PREP_MINUTES &&
    value <= MAX_PREP_MINUTES
  )
}

function isValidServings(value: number | null): value is number {
  return (
    typeof value === 'number' &&
    Number.isInteger(value) &&
    value >= MIN_SERVINGS &&
    value <= MAX_SERVINGS
  )
}

// Individual field validation checks
const hasRecipeNameError = computed(() => {
  return submitError.value.length > 0 && !recipeName.value.trim()
})

const hasServingsError = computed(() => {
  return submitError.value.length > 0 && !isValidServings(servings.value)
})
const hasPrepMinutesError = computed(() => {
  return submitError.value.length > 0 && !isValidPrepMinutes(prepMinutes.value)
})

const hasMealtimeError = computed(() => {
  return submitError.value.length > 0 && selectedMealtime.value === null
})

const hasIngredientsError = computed(() => {
  return submitError.value.length > 0 && selectedIngredients.value.length === 0
})

const hasEquipmentError = computed(() => {
  return submitError.value.length > 0 && selectedEquipment.value.length === 0
})

const hasDescriptionError = computed(() => {
  return submitError.value.length > 0 && !description.value.trim()
})

// Progress list in the side card: the required parts, ticked as the user fills them in
const checklist = computed(() => [
  { label: 'Recipe name', done: recipeName.value.trim().length > 0 && !isDuplicateRecipeName.value },
  { label: 'Mealtime', done: selectedMealtime.value !== null },
  { label: 'Prep time', done: isValidPrepMinutes(prepMinutes.value) },
  { label: 'Description', done: description.value.trim().length > 0 },
  { label: 'Ingredients', done: selectedIngredients.value.length > 0 },
  { label: 'Equipment', done: selectedEquipment.value.length > 0 },
  { label: 'Cooking method', done: stepsToText().trim().length > 0 },
])
const doneCount = computed(() => checklist.value.filter((item) => item.done).length)

// Submit form using the submit_suggestion stored procedure
async function submitSuggestion() {
  const errors = getValidationErrors()
  if (errors.length > 0) {
    submitError.value = `Please fill in: ${errors.join(', ')}`
    return
  }

  isSubmitting.value = true
  submitError.value = ''
  submitMessage.value = ''

  try {
    // Upload the photo first, if one was chosen.
    // No photo: save null, and the site shows its default picture.
    let imageUrl: string | null = null
    if (imageFile.value) {
      imageUrl = await uploadImage(imageFile.value, recipeName.value.trim())
      if (!imageUrl) {
        isSubmitting.value = false
        return
      }
    }

    // Prepare ingredients with quantity and unit from form
    const ingredientsData = selectedIngredients.value.map((ing) => ({
      ingredient_id: ing.id,
      quantity: ing.quantity,
      unit: ing.unit,
    }))

    // Call the submit_suggestion stored procedure
    const { error } = await supabase.rpc('submit_suggestion', {
      p_name: recipeName.value.trim(),
      p_description: description.value.trim(),
      p_instructions: stepsToText(),
      p_servings: servings.value,
      p_prep_minutes: prepMinutes.value,
      p_meal_time_id: selectedMealtime.value,
      p_missing: '',
      p_ingredients: ingredientsData,
      p_equipment_ids: selectedEquipment.value,
      p_image_url: imageUrl,
    })

    if (error) {
      console.error('RPC Error:', error)
      submitError.value = `Failed to submit recipe: ${error.message}`
      isSubmitting.value = false
      return
    }

    submitMessage.value =
      'Recipe suggestion submitted successfully! Thank you for your contribution.'
    recipeName.value = ''
    selectedMealtime.value = null
    servings.value = DEFAULT_SERVINGS
    prepMinutes.value = null
    selectedIngredients.value = []
    selectedEquipment.value = []
    description.value = ''
    steps.value = ['']
    ingredientSearch.value = ''
    clearImage()
  } catch (error) {
    submitError.value = `An unexpected error occurred: ${error}`
  } finally {
    isSubmitting.value = false
  }
}
</script>

<template>
  <div class="suggest-page">
    <!-- header: title on the left, the PlanBite animation on the right (same as the home page) -->
    <header class="suggest-hero">
      <div>
        <p class="suggest-tag"><span class="suggest-dot" /> Help us grow the recipe library</p>
        <h1>Share a recipe idea</h1>
        <p class="suggest-subtitle">
          Know a meal PlanBite should include? Suggest it without creating an account. An
          administrator reviews every suggestion before it is published.
        </p>
      </div>
      <LogoAnimation class="suggest-logo" />
    </header>

    <div class="suggest-layout">
      <div class="suggest-form">
        <!-- 1. basics -->
        <section class="step-card">
          <h2 class="step-title"><span class="step-badge">1</span> The basics</h2>
          <p class="step-hint">A clear name and a short description help us test your idea.</p>

          <div class="form-row form-row-4">
            <div class="form-group" :class="{ 'has-error': hasRecipeNameError }">
              <label for="recipe-name">Recipe name <span class="required-star">*</span></label>
              <input id="recipe-name" v-model="recipeName" type="text" placeholder="e.g. Smoky chickpea stew"
                class="form-input" />
              <p v-if="isCheckingRecipeName" class="field-note">Checking recipe name...</p>
              <p v-else-if="isDuplicateRecipeName" class="field-note field-note-error">
                A recipe with this name already exists.
              </p>
            </div>

            <div class="form-group" :class="{ 'has-error': hasMealtimeError }">
              <label for="mealtime">Mealtime <span class="required-star">*</span></label>
              <select v-model.number="selectedMealtime" id="mealtime" class="form-input">
                <option :value="null" disabled>Select a mealtime</option>
                <option v-for="mealtime in mealtimes" :key="mealtime.id" :value="mealtime.id">
                  {{ mealtime.name }}
                </option>
              </select>
            </div>

            <div class="form-group" :class="{ 'has-error': hasServingsError }">
              <label for="servings">Servings <span class="required-star">*</span></label>
              <input id="servings" v-model.number="servings" type="number" :min="MIN_SERVINGS" :max="MAX_SERVINGS"
                step="1" inputmode="numeric" class="form-input" />
            </div>

            <div class="form-group" :class="{ 'has-error': hasPrepMinutesError }">
              <label for="prep-minutes">Prep time (min) <span class="required-star">*</span></label>
              <input id="prep-minutes" v-model.number="prepMinutes" type="number" :min="MIN_PREP_MINUTES"
                :max="MAX_PREP_MINUTES" step="1" inputmode="numeric" placeholder="e.g. 20" class="form-input" />
            </div>
          </div>

          <div class="form-group" :class="{ 'has-error': hasDescriptionError }">
            <label for="description">Description <span class="required-star">*</span></label>
            <textarea id="description" v-model="description"
              placeholder="What makes the recipe special? Mention any substitutions."
              class="form-textarea"></textarea>
          </div>
        </section>

        <!-- 2. ingredients -->
        <section class="step-card" :class="{ 'has-error': hasIngredientsError }">
          <h2 class="step-title">
            <span class="step-badge">2</span> Ingredients <span class="required-star">*</span>
            <span v-if="selectedIngredients.length" class="count-tag">
              {{ selectedIngredients.length }} selected
            </span>
          </h2>
          <p class="step-hint">
            Pick from our library so PlanBite can match your recipe with what people have at home.
            Enter the quantities for the number of servings above.
          </p>

          <input v-model="ingredientSearch" type="text" placeholder="Search ingredient..." class="form-input" />

          <div v-if="searchResults.length > 0" class="search-results">
            <button v-for="ing in searchResults" :key="ing.id" type="button" class="search-result-item"
              @click="addIngredient(ing.id)">
              + {{ ing.name }}
            </button>
          </div>

          <!-- chosen ingredients with quantity and unit -->
          <div v-if="selectedIngredients.length > 0" class="selected-ingredients-list">
            <div v-for="ing in selectedIngredients" :key="ing.id" class="ingredient-item">
              <span class="ingredient-name">
                {{allIngredients.find((i) => i.id === ing.id)?.name ?? 'Unknown'}}
              </span>
              <input type="number" :value="ing.quantity" @input="
                (e) =>
                  updateIngredientQuantity(
                    ing.id,
                    parseFloat((e.target as HTMLInputElement).value),
                  )
              " placeholder="Qty" min="0.1" step="0.1" class="quantity-input" aria-label="Quantity" />
              <select :value="ing.unit"
                @input="(e) => updateIngredientUnit(ing.id, (e.target as HTMLSelectElement).value)" class="unit-select"
                aria-label="Unit">
                <option value="">Unit</option>
                <option v-for="unit in COMMON_UNITS" :key="unit" :value="unit">{{ unit }}</option>
              </select>
              <button type="button" class="remove-btn" aria-label="Remove ingredient" @click="removeIngredient(ing.id)">
                ×
              </button>
            </div>
          </div>

          <!-- browse by category -->
          <div class="ingredients-browser">
            <div v-for="category in shownCategories" :key="category.name" class="ingredient-category">
              <h3 class="category-name">{{ category.name }}</h3>
              <div class="category-items">
                <button v-for="ingredient in category.items" :key="ingredient.id" type="button" class="chip"
                  :class="{ active: selectedIngredients.some((ing) => ing.id === ingredient.id) }"
                  @click="toggleIngredient(ingredient.id)">
                  <svg v-if="selectedIngredients.some((ing) => ing.id === ingredient.id)" width="12" height="12"
                    viewBox="0 0 12 12" fill="none">
                    <path d="M10 2L4.5 8L2 5.5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" />
                  </svg>
                  {{ ingredient.name }}
                </button>
              </div>
            </div>

            <button v-if="hiddenCountCategories > 0" type="button" class="link-button"
              @click="showAllIngredients = !showAllIngredients">
              {{ showAllIngredients ? 'Show less' : `Show ${hiddenCountCategories} more categories` }}
            </button>
          </div>
        </section>

        <!-- 3. equipment -->
        <section class="step-card" :class="{ 'has-error': hasEquipmentError }">
          <h2 class="step-title">
            <span class="step-badge">3</span> Equipment <span class="required-star">*</span>
          </h2>
          <p class="step-hint">What does someone need in their kitchen to cook it?</p>
          <div class="category-items">
            <button v-for="equipment in equipmentOptions" :key="equipment.id" type="button" class="chip chip-large"
              :class="{ active: selectedEquipment.includes(equipment.id) }" @click="toggleEquipment(equipment.id)">
              <svg v-if="selectedEquipment.includes(equipment.id)" width="14" height="14" viewBox="0 0 14 14"
                fill="none">
                <path d="M12 3L5 10L2 7" stroke="currentColor" stroke-width="2" />
              </svg>
              {{ equipment.name }}
            </button>
          </div>
        </section>

        <!-- 4. method -->
        <section class="step-card">
          <h2 class="step-title">
            <span class="step-badge">4</span> Cooking method <span class="required-star">*</span>
          </h2>
          <p class="step-hint">Keep each step short and in order.</p>

          <div class="steps-container">
            <div v-for="(step, index) in steps" :key="index" class="step-row">
              <span class="step-number">{{ index + 1 }}</span>
              <input v-model="steps[index]" type="text" :placeholder="`Step ${index + 1}...`"
                class="form-input step-input" />
              <button v-if="steps.length > 1" type="button" class="remove-btn" aria-label="Remove step"
                @click="removeStep(index)">
                ×
              </button>
            </div>
          </div>
          <button type="button" class="link-button" @click="addStep">+ Add step</button>
        </section>

        <!-- 5. photo -->
        <section class="step-card">
          <h2 class="step-title">
            <span class="step-badge">5</span> Photo <span class="optional-tag">Optional</span>
          </h2>

          <div class="photo-row">
            <img :src="imagePreview || defaultImage" alt="Recipe preview" class="preview-image" />
            <div class="photo-controls">
              <input id="recipe-photo" ref="fileInput" type="file" class="file-input"
                accept="image/jpeg,image/png,image/webp" @change="chooseImage" />
              <p class="photo-hint">
                JPG, PNG or WebP, up to 5 MB. Without a photo, a default picture is used.
              </p>
              <button v-if="imagePreview" type="button" class="cancel-button" @click="clearImage">
                Remove photo
              </button>
            </div>
          </div>
        </section>
      </div>

      <!-- progress + submit, stays on screen while the form scrolls -->
      <aside class="suggest-side">
        <div class="side-card">
          <h3>Your suggestion</h3>
          <p class="side-progress-text">
            {{ doneCount }} of {{ checklist.length }} required parts done
          </p>
          <div class="progress" aria-hidden="true">
            <div class="progress-fill" :style="{ width: (doneCount / checklist.length) * 100 + '%' }"></div>
          </div>

          <ul class="side-list">
            <li v-for="item in checklist" :key="item.label" :class="{ done: item.done }">
              <span class="check" aria-hidden="true">✓</span>
              {{ item.label }}
            </li>
          </ul>

          <div v-if="submitError" class="error-message" role="alert">{{ submitError }}</div>
          <div v-if="submitMessage" class="success-message" role="status">{{ submitMessage }}</div>

          <button type="button" class="submit-button primary-button" :disabled="isSubmitting" @click="submitSuggestion">
            {{ isSubmitting ? 'Submitting...' : 'Submit for review' }}
          </button>

          <p class="side-note">
            No account needed. Please don't include personal information or copyrighted recipe
            text.
          </p>
        </div>
      </aside>
    </div>
  </div>
</template>

<style scoped src="../assets/styles/components/suggest-recipe.css"></style>
