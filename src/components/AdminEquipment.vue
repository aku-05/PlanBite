<script setup lang="ts">
import { ref, computed, onMounted, nextTick } from 'vue'
import { supabase } from '@/lib/supabase'

// tells the parent page to refresh its totals
const emit = defineEmits<{ changed: [] }>()

interface Equipment {
  id: number
  name: string
}

const equipment = ref<Equipment[]>([])
const totalCount = ref(0)
const listShown = ref(false)
const loading = ref(false)
const searchText = ref('')
const message = ref('')

// add / update panel
const panelOpen = ref(false)
const editingId = ref<number | null>(null) // null = adding new equipment
const formName = ref('')
const saving = ref(false)
const justSaved = ref(false)

// number shown in the library header (loaded right away, without the list)
async function loadCount() {
  const { count } = await supabase.from('equipment').select('*', { count: 'exact', head: true })
  totalCount.value = count ?? 0
}

// the full list (loaded when the admin presses the button)
async function loadList() {
  loading.value = true
  message.value = ''
  const { data, error } = await supabase.from('equipment').select('id, name').order('name')
  loading.value = false

  if (error) {
    message.value = 'Could not load equipment: ' + error.message
    return
  }
  equipment.value = data ?? []
  totalCount.value = equipment.value.length
}

async function toggleList() {
  if (listShown.value) {
    listShown.value = false
    return
  }
  listShown.value = true
  await loadList()
}

onMounted(loadCount)

const shownEquipment = computed(() => {
  const text = searchText.value.trim().toLowerCase()
  if (!text) return equipment.value
  return equipment.value.filter((item) => item.name.toLowerCase().includes(text))
})

const panelEl = ref<HTMLElement | null>(null)

// wait for the panel to be drawn, then scroll to it and focus the name field
async function showPanel() {
  panelOpen.value = true
  await nextTick()
  panelEl.value?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  document.getElementById('category-name')?.focus({ preventScroll: true }) // ← change per file
}

// ADD: open an empty panel
function startNew() {
  message.value = ''
  justSaved.value = false
  editingId.value = null
  formName.value = ''
  showPanel()
}

// UPDATE: open the panel with existing equipment
function startEdit(item: Equipment) {
  message.value = ''
  justSaved.value = false
  editingId.value = item.id
  formName.value = item.name
  showPanel()
}

function closePanel() {
  panelOpen.value = false
  justSaved.value = false
}

async function saveEquipment() {
  message.value = ''
  justSaved.value = false

  const name = formName.value.trim()
  if (!name) {
    message.value = 'The equipment needs a name.'
    return
  }

  // duplicate check works on the loaded list, so load it first if needed
  if (!equipment.value.length) await loadList()
  const duplicate = equipment.value.some(
    (item) => item.name.toLowerCase() === name.toLowerCase() && item.id !== editingId.value,
  )
  if (duplicate) {
    message.value = `"${name}" already exists.`
    return
  }

  saving.value = true
  const { error } =
    editingId.value === null
      ? await supabase.from('equipment').insert({ name })
      : await supabase.from('equipment').update({ name }).eq('id', editingId.value)
  saving.value = false

  if (error) {
    message.value = 'Could not save the equipment: ' + error.message
    return
  }

  justSaved.value = true
  if (editingId.value === null) formName.value = '' // ready for the next one
  await loadCount()
  if (listShown.value) await loadList()
  emit('changed')
}
</script>

<template>
  <div class="equipment-section" style="margin-top: 40px">
    <div class="dash-heading">
      <div>
        <h1 style="margin-bottom: 22px">Equipment management</h1>
      </div>
    </div>

    <p v-if="message" class="dash-message" role="alert">{{ message }}</p>

    <div class="work-grid" :class="{ 'with-panel': panelOpen }">
      <!-- equipment library -->
      <section class="library">
        <div class="library-header">
          <div>
            <h2>Equipment library</h2>
            <p>{{ totalCount }} items</p>
          </div>
          <input v-if="listShown" v-model="searchText" class="library-search" type="search"
            placeholder="Search equipment" />
        </div>

        <template v-if="listShown">
          <p v-if="loading" class="library-empty">Loading equipment...</p>
          <p v-else-if="!shownEquipment.length" class="library-empty">No equipment found.</p>

          <table v-else class="library-table">
            <thead>
              <tr>
                <th>Equipment</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="item in shownEquipment" :key="item.id">
                <td>
                  <strong>{{ item.name }}</strong>
                </td>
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
            {{ listShown ? 'Hide equipment list' : 'Show equipment list' }}
          </button>
          <button type="button" class="primary-button" @click="startNew">Add equipment</button>
        </div>
      </section>

      <!-- add / update panel -->
      <section v-if="panelOpen" ref="panelEl" class="edit-panel">
        <form @submit.prevent="saveEquipment">
          <div class="edit-header">
            <div>
              <h2>{{ editingId === null ? 'New equipment' : 'Update equipment' }}</h2>
              <p v-if="justSaved">
                {{ editingId === null ? 'Equipment added. You can add another one.' : 'Changes saved.' }}
              </p>
            </div>
            <span v-if="justSaved" class="saved-pill">Saved</span>
          </div>

          <label class="field-label" for="equipment-name">Equipment name</label>
          <input id="equipment-name" v-model="formName" class="field" type="text" required />

          <div class="edit-actions">
            <button type="button" class="cancel-button" @click="closePanel">Close</button>
            <button type="submit" class="primary-button" :disabled="saving">
              {{ saving ? 'Saving...' : editingId === null ? 'Add equipment' : 'Update equipment' }}
            </button>
          </div>
        </form>
      </section>
    </div>
  </div>
</template>

<style scoped src="../assets/styles/components/admin-dashboard.css"></style>
