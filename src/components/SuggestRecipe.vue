<script setup lang="ts">
import { ref, computed, watch } from 'vue'
import { supabase } from '@/lib/supabase'
import type { Ingredients, Mealtime, Equipment } from './MatchFilter.vue'

interface Props {
  ingredients?: Ingredients[]
  mealtimes?: Mealtime[]
  equipment?: Equipment[]
}

const props = withDefaults(defineProps<Props>(), {})

const emit = defineEmits<{
  submitted: []
}>()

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
const duplicateCheckTimeout = ref<NodeJS.Timeout | null>(null)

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
      (ing) => ing.name.toLowerCase().includes(text) && !selectedIngredients.value.includes(ing.id),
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

// Upload the photo as base64 and return data URL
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
  console.log('Image uploaded successfully:', publicUrl)
  return publicUrl
}

// Upload default image to Supabase Storage and return public URL
async function uploadDefaultImage(): Promise<string | null> {
  try {
    const response = await fetch(defaultImage)
    const blob = await response.blob()
    const file = new File([blob], 'defaultImage.png', { type: 'image/png' })

    const path = `default-recipe-${Date.now()}.png`
    const { error } = await supabase.storage
      .from('recipe-images')
      .upload(path, file, { contentType: 'image/png' })

    if (error) {
      console.error('Default image upload error:', error)
      return null
    }

    const publicUrl = supabase.storage.from('recipe-images').getPublicUrl(path).data.publicUrl
    console.log('Default image uploaded:', publicUrl)
    return publicUrl
  } catch (err) {
    console.error('Error uploading default image:', err)
    return null
  }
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

// Individual field validation checks
const hasRecipeNameError = computed(() => {
  return submitError.value.length > 0 && !recipeName.value.trim()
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
    // Upload image first if one is selected
    let imageUrl: string | null = null
    if (imageFile.value) {
      imageUrl = await uploadImage(imageFile.value, recipeName.value.trim())
      if (!imageUrl) {
        isSubmitting.value = false
        return
      }
    } else {
      // Upload default image if no image was provided
      imageUrl = await uploadDefaultImage()
      if (!imageUrl) {
        submitError.value = 'Could not upload default image'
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
    console.log('Submitting with imageUrl:', imageUrl)
    const { data, error } = await supabase.rpc('submit_suggestion', {
      p_name: recipeName.value.trim(),
      p_description: description.value.trim(),
      p_instructions: stepsToText(),
      p_servings: 1,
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

    console.log('Suggestion submitted successfully:', data)
    submitMessage.value =
      'Recipe suggestion submitted successfully! Thank you for your contribution.'
    recipeName.value = ''
    selectedMealtime.value = null
    selectedIngredients.value = []
    selectedEquipment.value = []
    description.value = ''
    steps.value = ['']
    ingredientSearch.value = ''
    clearImage()

    // Wait a moment then emit the submitted event
    setTimeout(() => {
      emit('submitted')
    }, 1500)
  } catch (error) {
    submitError.value = `An unexpected error occurred: ${error}`
  } finally {
    isSubmitting.value = false
  }
}
</script>

<template>
  <div class="suggest-recipe-page">
    <div class="suggest-recipe-container">
      <div class="suggest-recipe-main">
        <div class="page-section">
          <div class="section-header">
            <h1>Share a recipe idea</h1>
            <p class="section-subtitle">
              Know a meal PlanBite should include? Suggest it without creating an account.
            </p>
          </div>

          <div class="recipe-form-card">
            <div class="form-section">
              <h2>Recipe details</h2>
              <p class="form-description">Tell us enough for the kitchen team to evaluate it.</p>

              <!-- Recipe Name -->
              <div class="form-group" :class="{ 'form-group-error': hasRecipeNameError }">
                <label for="recipe-name">
                  Recipe name
                  <span class="required-star">*</span>
                </label>
                <input
                  id="recipe-name"
                  v-model="recipeName"
                  type="text"
                  placeholder="e.g. Smoky chickpea stew"
                  class="form-input"
                />
                <!-- Duplicate check feedback -->
                <div v-if="isCheckingRecipeName" class="checking-message">
                  🔍 Checking recipe name...
                </div>
                <div
                  v-if="isDuplicateRecipeName && !isCheckingRecipeName"
                  class="duplicate-warning"
                >
                  ⚠️ A recipe with this name already exists
                </div>
              </div>

              <!-- Mealtime -->
              <div class="form-group" :class="{ 'form-group-error': hasMealtimeError }">
                <label for="mealtime">
                  Mealtime
                  <span class="required-star">*</span>
                </label>
                <select v-model.number="selectedMealtime" id="mealtime" class="form-input">
                  <option :value="null" disabled>Select a mealtime</option>
                  <option v-for="mealtime in mealtimes" :key="mealtime.id" :value="mealtime.id">
                    {{ mealtime.name }}
                  </option>
                </select>
              </div>

              <!-- Ingredients -->
              <div class="form-group" :class="{ 'form-group-error': hasIngredientsError }">
                <label>
                  Choose existing ingredients
                  <span class="required-star">*</span>
                </label>

                <!-- Search input -->
                <input
                  v-model="ingredientSearch"
                  type="text"
                  placeholder="Search ingredient..."
                  class="form-input ingredient-search-input"
                />

                <!-- Search results dropdown -->
                <div v-if="searchResults.length > 0" class="search-results">
                  <button
                    v-for="ing in searchResults"
                    :key="ing.id"
                    type="button"
                    class="search-result-item"
                    @click="addIngredient(ing.id)"
                  >
                    + {{ ing.name }}
                  </button>
                </div>

                <!-- Selected ingredients with quantity and unit -->
                <div v-if="selectedIngredients.length > 0" class="selected-ingredients-list">
                  <div v-for="ing in selectedIngredients" :key="ing.id" class="ingredient-item">
                    <div class="ingredient-name">
                      {{ allIngredients.find((i) => i.id === ing.id)?.name ?? 'Unknown' }}
                    </div>
                    <div class="ingredient-inputs">
                      <input
                        type="number"
                        :value="ing.quantity"
                        @input="
                          (e) =>
                            updateIngredientQuantity(
                              ing.id,
                              parseFloat((e.target as HTMLInputElement).value),
                            )
                        "
                        placeholder="Qty"
                        min="0.1"
                        step="0.1"
                        class="quantity-input"
                      />
                      <select
                        :value="ing.unit"
                        @input="
                          (e) => updateIngredientUnit(ing.id, (e.target as HTMLSelectElement).value)
                        "
                        class="unit-select"
                      >
                        <option value="">Select unit</option>
                        <option v-for="unit in COMMON_UNITS" :key="unit" :value="unit">
                          {{ unit }}
                        </option>
                      </select>
                      <button
                        type="button"
                        class="remove-ingredient-btn"
                        @click="removeIngredient(ing.id)"
                      >
                        ✕
                      </button>
                    </div>
                  </div>
                </div>

                <!-- Browse all ingredients by category -->
                <div class="ingredients-browser">
                  <div
                    v-for="category in shownCategories"
                    :key="category.name"
                    class="ingredient-category"
                  >
                    <h4 class="category-name">{{ category.name }}</h4>
                    <div class="category-items">
                      <button
                        v-for="ingredient in category.items"
                        :key="ingredient.id"
                        type="button"
                        class="ingredient-button"
                        :class="{
                          active: selectedIngredients.some((ing) => ing.id === ingredient.id),
                        }"
                        @click="toggleIngredient(ingredient.id)"
                      >
                        <svg
                          v-if="selectedIngredients.some((ing) => ing.id === ingredient.id)"
                          width="12"
                          height="12"
                          viewBox="0 0 12 12"
                          fill="none"
                        >
                          <path
                            d="M10 2L4.5 8L2 5.5"
                            stroke="currentColor"
                            stroke-width="1.5"
                            stroke-linecap="round"
                          />
                        </svg>
                        {{ ingredient.name }}
                      </button>
                    </div>
                  </div>

                  <!-- Show more categories button -->
                  <button
                    v-if="hiddenCountCategories > 0"
                    type="button"
                    class="browse-more-button"
                    @click="showAllIngredients = !showAllIngredients"
                  >
                    {{
                      showAllIngredients
                        ? 'Show less'
                        : `Show ${hiddenCountCategories} more categories`
                    }}
                  </button>
                </div>

                <p v-if="selectedIngredients.length > 0" class="selected-count">
                  {{ selectedIngredients.length }} selected
                </p>
              </div>

              <!-- Equipment -->
              <div class="form-group" :class="{ 'form-group-error': hasEquipmentError }">
                <label>
                  Required equipment
                  <span class="required-star">*</span>
                </label>
                <div class="equipment-buttons">
                  <button
                    v-for="equipment in equipmentOptions"
                    :key="equipment.id"
                    type="button"
                    class="equipment-button"
                    :class="{ active: selectedEquipment.includes(equipment.id) }"
                    @click="toggleEquipment(equipment.id)"
                  >
                    <svg
                      v-if="selectedEquipment.includes(equipment.id)"
                      width="14"
                      height="14"
                      viewBox="0 0 14 14"
                      fill="none"
                    >
                      <path d="M12 3L5 10L2 7" stroke="currentColor" stroke-width="2" />
                    </svg>
                    {{ equipment.name }}
                  </button>
                </div>
              </div>

              <!-- Photo -->
              <div class="form-group">
                <label for="recipe-photo">Photo</label>
                <input
                  id="recipe-photo"
                  ref="fileInput"
                  type="file"
                  class="file-input"
                  accept="image/jpeg,image/png,image/webp"
                  @change="chooseImage"
                />
                <p class="photo-hint">
                  JPG, PNG or WebP, up to 5 MB. If you don't upload a photo, a default picture will
                  be used.
                </p>
                <div class="image-preview">
                  <img
                    :src="imagePreview || defaultImage"
                    alt="Recipe preview"
                    class="preview-image"
                  />
                  <button
                    v-if="imagePreview"
                    type="button"
                    class="cancel-button"
                    @click="clearImage"
                  >
                    Remove photo
                  </button>
                </div>
              </div>

              <!-- Description -->
              <div class="form-group" :class="{ 'form-group-error': hasDescriptionError }">
                <label for="description">
                  Description
                  <span class="required-star">*</span>
                </label>
                <textarea
                  id="description"
                  v-model="description"
                  placeholder="Describe what makes the recipe special, ingredients, servings, and any substitutions..."
                  class="form-textarea"
                ></textarea>
              </div>

              <!-- Cooking Steps -->
              <div class="form-group">
                <label>
                  Cooking method
                  <span class="required-star">*</span>
                </label>
                <p class="form-description">List each step of the cooking process.</p>
                <div class="steps-container">
                  <div v-for="(step, index) in steps" :key="index" class="step-row">
                    <span class="step-number">{{ index + 1 }}.</span>
                    <input
                      v-model="steps[index]"
                      type="text"
                      :placeholder="`Step ${index + 1}...`"
                      class="step-input form-input"
                    />
                    <button
                      v-if="steps.length > 1"
                      type="button"
                      class="remove-step-btn"
                      @click="removeStep(index)"
                    >
                      ✕
                    </button>
                  </div>
                </div>
                <button type="button" class="add-step-btn" @click="addStep">+ Add step</button>
              </div>

              <p class="form-note">
                Please don't include personal information or copyrighted recipe text.
              </p>

              <!-- Messages -->
              <div v-if="submitError" class="error-message">
                {{ submitError }}
              </div>
              <div v-if="submitMessage" class="success-message">
                {{ submitMessage }}
              </div>

              <!-- Review Note -->
              <div class="review-note">
                <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
                  <path
                    d="M8 1.5C4.41 1.5 1.5 4.41 1.5 8s2.91 6.5 6.5 6.5 6.5-2.91 6.5-6.5-2.91-6.5-6.5-6.5zm0 12c-3.03 0-5.5-2.47-5.5-5.5S4.97 2.5 8 2.5s5.5 2.47 5.5 5.5-2.47 5.5-5.5 5.5z"
                    fill="currentColor"
                  />
                </svg>
                Submissions are reviewed by a PlanBite administrator before publishing.
              </div>

              <!-- Submit Button -->
              <button
                type="button"
                class="submit-button primary-button"
                :disabled="isSubmitting"
                @click="submitSuggestion"
              >
                {{ isSubmitting ? 'Submitting...' : 'Submit for review' }}
              </button>
            </div>
          </div>
        </div>
      </div>

      <!-- Sidebar -->
      <aside class="suggest-recipe-sidebar">
        <div class="sidebar-card">
          <div class="recipe-image">
            <img src="/images/cooking_recipe_picture.png" alt="Cooking" class="image" />
          </div>

          <h3 class="sidebar-title">What makes a useful suggestion?</h3>

          <ul class="checklist">
            <li class="checklist-item">
              <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
                <path d="M13 3L6 10L3 7" stroke="#00d84a" stroke-width="2" stroke-linecap="round" />
              </svg>
              A clear name and serving idea
            </li>
            <li class="checklist-item">
              <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
                <path d="M13 3L6 10L3 7" stroke="#00d84a" stroke-width="2" stroke-linecap="round" />
              </svg>
              Ingredients already in our library
            </li>
            <li class="checklist-item">
              <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
                <path d="M13 3L6 10L3 7" stroke="#00d84a" stroke-width="2" stroke-linecap="round" />
              </svg>
              Equipment and realistic timings
            </li>
            <li class="checklist-item">
              <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
                <path d="M13 3L6 10L3 7" stroke="#00d84a" stroke-width="2" stroke-linecap="round" />
              </svg>
              Enough detail to test the method
            </li>
          </ul>

          <div class="info-note">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none">
              <path
                d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm1 15h-2v-2h2v2zm0-4h-2V7h2v6z"
                fill="currentColor"
              />
            </svg>
            No account is required. You'll see a confirmation as soon as your suggestion is
            submitted.
          </div>
        </div>
      </aside>
    </div>
  </div>
</template>

<style scoped src="../assets/styles/components/suggest-recipe.css"></style>
