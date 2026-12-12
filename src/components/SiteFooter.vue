<script setup lang="ts">
defineEmits<{ sources: [] }>()
</script>

<template>
  <footer class="site-footer">
    <div class="site-footer-inner">
      <p>
        Nutrition values are estimates based on Health Canada's Canadian Nutrient File.
        Logo designed and animated by Pedro Tobar Baires.
      </p>
      <a href="/sources" @click.prevent="$emit('sources')">Sources &amp; credits</a>
    </div>
  </footer>
</template>

<style scoped>
.site-footer {
  margin-top: auto;
  /* pushed to the bottom of the window on short pages (see #app rule below) */
  border-top: 1px solid #d6d4cb;
  background: #e8e6de;
  /* the nav bar's off-white, a few shades deeper */
}

.site-footer-inner {
  max-width: var(--page-width);
  margin: 0 auto;
  padding: 22px 24px;
  display: flex;
  flex-wrap: wrap;
  gap: 10px 32px;
  align-items: center;
  justify-content: space-between;
  font-size: 14px;
  line-height: 1.5;
  color: var(--color-text);
}

.site-footer-inner p {
  margin: 0;
  max-width: 760px;
}

.site-footer-inner a {
  color: var(--color-primary-dark);
  font-weight: 800;
  text-underline-offset: 3px;
  white-space: nowrap;
}

.site-footer-inner a:hover,
.site-footer-inner a:focus-visible {
  color: var(--color-text);
}

@media print {
  .site-footer {
    display: none;
  }
}
</style>

<style>
/* Public pages only (the ones with the footer): fill the window so the footer sits at the bottom */
#app:has(> .site-footer) {
  min-height: 100vh;
  display: flex;
  flex-direction: column;
}

/* keep every page section full width (centred sections use max-width + auto margins) */
#app:has(> .site-footer)>* {
  width: 100%;
  box-sizing: border-box;
}
</style>
