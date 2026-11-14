<script setup lang="ts">
defineProps<{ selectedCount: number; onRecipePage?: boolean }>()
defineEmits<{ home: []; goto: [section: 'search' | 'match' | 'suggest'] }>()
</script>

<template>
  <header class="nav">
    <div class="nav-inner">
      <a href="/" class="nav-logo" @click.prevent="$emit('home')">
        <img src="/images/logo.png" alt="" class="nav-logo-image" />
        <span>PlanBite</span>
      </a>

      <nav class="nav-links" aria-label="Main">
        <a href="/" :class="{ active: !onRecipePage }" @click.prevent="$emit('goto', 'search')"
          >Find recipes</a
        >
        <a href="#match-filter" @click.prevent="$emit('goto', 'match')">Plan meals</a>
        <a href="/suggest" @click.prevent="$emit('goto', 'suggest')">Suggest a recipe</a>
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
