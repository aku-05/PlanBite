<script setup lang="ts">
import { ref, watch, onMounted } from 'vue'

const props = defineProps<{ modelValue?: string }>()
const emit = defineEmits<{ (e: 'update:modelValue', value: string): void; (e: 'search'): void }>()

const searchText = ref(props.modelValue ?? '')

// keep the parent in sync as the user types
watch(searchText, (value) => emit('update:modelValue', value))
// keep the box in sync if the parent changes the value
watch(() => props.modelValue, (value) => {
  if (value !== undefined && value !== searchText.value) searchText.value = value
})

function searchRecipes() {
  emit('update:modelValue', searchText.value)
  emit('search')
}

// ---- PlanBite logo animation ----
// Plays when the site opens and every time it is clicked. The rest of the time the video
// simply stays on its last frame, which is the "PlanBite" wordmark.
const logoVideo = ref<HTMLVideoElement | null>(null)
const isPlaying = ref(false)

// Jump to the last frame without playing
function showFinalFrame() {
  const video = logoVideo.value
  if (!video) return
  const jump = () => {
    video.currentTime = video.duration
  }
  if (video.readyState >= 1) jump()
  else video.addEventListener('loadedmetadata', jump, { once: true })
}

function playLogo() {
  const video = logoVideo.value
  if (!video || isPlaying.value) return // a click while it is playing does nothing
  video.currentTime = 0
  // if the browser refuses to play it, just show the finished logo
  video.play().catch(showFinalFrame)
}

onMounted(() => {
  const video = logoVideo.value
  if (!video) return
  video.muted = true // browsers only start a video by themselves when it is muted
  // people who turned off animations in their system just get the finished logo
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) showFinalFrame()
  else playLogo()
})
</script>

<template>
  <section class="hero">
    <div>
      <p class="hero-tag"><span class="hero-dot" /> Use what you have. Eat something great.</p>
      <h1>What can we make tonight?</h1>
      <p class="hero-subtitle">
        Search recipes or match your ingredients and kitchen equipment.<br />
        PlanBite ranks the most compatible meals first — no account, no friction.
      </p>

      <form class="search-box" role="search" @submit.prevent="searchRecipes">
        <input v-model="searchText" type="search" placeholder="Search by recipe or ingredient" />
        <button class="primary-button" type="submit">Search recipes</button>
      </form>
    </div>

    <button type="button" class="hero-logo" aria-label="Replay the PlanBite animation" title="Click to replay"
      @click="playLogo">
      <video ref="logoVideo" muted playsinline preload="auto" poster="/videos/plan-bite-poster.jpg"
        @play="isPlaying = true" @ended="isPlaying = false">
        <source src="/videos/plan-bite.mp4" type="video/mp4" />
      </video>
    </button>
  </section>
</template>

<style scoped src="../assets/styles/components/hero-section.css"></style>
