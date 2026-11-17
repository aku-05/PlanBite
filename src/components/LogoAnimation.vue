<script setup lang="ts">
import { ref, onMounted } from 'vue'

// The same PlanBite logo animation as the home page: it plays when the page opens and every
// time it is clicked. The rest of the time the video stays on its last frame (the wordmark).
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
  <button type="button" class="logo-animation" aria-label="Replay the PlanBite animation" title="Click to replay"
    @click="playLogo">
    <video ref="logoVideo" muted playsinline preload="auto" poster="/videos/plan-bite-poster.jpg"
      @play="isPlaying = true" @ended="isPlaying = false">
      <source src="/videos/plan-bite.mp4" type="video/mp4" />
    </video>
  </button>
</template>

<style scoped>
.logo-animation {
  display: block;
  width: 100%;
  padding: 0;
  overflow: hidden;
  background: #fdfdfd;
  /* same white as the video */
  border: 1px solid var(--color-border);
  border-radius: var(--radius-lg);
  cursor: pointer;
}

.logo-animation:focus-visible {
  outline: 3px solid var(--color-primary);
  outline-offset: 2px;
}

.logo-animation video {
  display: block;
  width: 100%;
  aspect-ratio: 16 / 9;
  object-fit: cover;
  pointer-events: none;
  /* the click goes to the button */
}
</style>
