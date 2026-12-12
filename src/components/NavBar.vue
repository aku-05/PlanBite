<script setup lang="ts">
defineProps<{ selectedCount: number; onRecipePage?: boolean; onPlanPage?: boolean; onSuggestPage?: boolean; onSourcesPage?: boolean }>()
defineEmits<{ home: []; goto: [section: 'search' | 'match' | 'suggest' | 'plan'] }>()
</script>

<template>
  <header class="nav">
    <div class="nav-inner">
      <a href="/" class="nav-logo" @click.prevent="$emit('home')">
        <img src="/images/logo.png" alt="" class="nav-logo-image" />
        <span>PlanBite</span>
      </a>

      <nav class="nav-links" aria-label="Main">
        <a href="/" :class="{ active: !onRecipePage && !onPlanPage && !onSuggestPage && !onSourcesPage }"
          @click.prevent="$emit('goto', 'search')">Find
          recipes</a>
        <a href="/plan" :class="{ active: onPlanPage }" @click.prevent="$emit('goto', 'plan')">Plan meals</a>
        <a href="/suggest" :class="{ active: onSuggestPage }" @click.prevent="$emit('goto', 'suggest')">Suggest a
          recipe</a>
      </nav>

      <div class="nav-right">
        <span class="nav-note">No sign-up required</span>
        <button class="primary-button nav-selected-button" type="button" @click="$emit('goto', 'plan')">
          Selected · {{ selectedCount }}
        </button>
      </div>
    </div>
  </header>
</template>

<style scoped src="../assets/styles/components/nav-bar.css"></style>
