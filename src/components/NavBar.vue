<script setup lang="ts">
import { useRouter } from 'vue-router'

defineProps<{ selectedCount: number; onRecipePage?: boolean }>()
defineEmits<{ home: []; goto: [section: 'search' | 'match' | 'results'] }>()

const router = useRouter()

function goHome() {
  router.push({ name: 'home' })
}

function goToMatch() {
  router.push({ name: 'home' }).then(() => {
    setTimeout(() => {
      const element = document.getElementById('match-filter')
      element?.scrollIntoView({ behavior: 'smooth' })
    }, 100)
  })
}

function goToSuggest() {
  router.push({ name: 'suggest-recipe' })
}
</script>

<template>
  <header class="nav">
    <div class="nav-inner">
      <a href="/" class="nav-logo" @click.prevent="goHome">
        <img src="/images/logo.png" alt="" class="nav-logo-image" />
        <span>PlanBite</span>
      </a>

      <nav class="nav-links" aria-label="Main">
        <a href="/" :class="{ active: !onRecipePage }" @click.prevent="goHome">Find recipes</a>
        <a href="#match-filter" @click.prevent="goToMatch">Plan meals</a>
        <a href="/suggest" @click.prevent="goToSuggest">Suggest a recipe</a>
      </nav>

      <div class="nav-right">
        <span class="nav-note">No sign-up required</span>
        <button class="primary-button nav-selected-button" type="button">
          Selected · {{ selectedCount }}
        </button>
      </div>
    </div>
  </header>
</template>

<style scoped src="../assets/styles/components/nav-bar.css"></style>
