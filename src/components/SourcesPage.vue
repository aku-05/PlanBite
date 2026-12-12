<script setup lang="ts">
import { computed } from 'vue'
import type { Recipe } from '@/components/RecipeCard.vue'
import { photoCredits, dataSources, logoCredit } from '@/data/credits'

// "Beer, I." already ends with a period; "FAGE USA" needs one
function authorText(author: string) {
  return author.endsWith('.') ? author : `${author}.`
}

const props = defineProps<{ recipes: Recipe[] }>()

// Each credit with the recipe's photo from the database (matched by name)
const photos = computed(() =>
  photoCredits.map((credit) => ({
    ...credit,
    image:
      props.recipes.find((recipe) => recipe.title.toLowerCase() === credit.recipe.toLowerCase())
        ?.image ?? null,
  })),
)
</script>

<template>
  <div class="sources-page">
    <h1 class="sources-title">Sources &amp; credits</h1>
    <p class="sources-subtitle">Where the nutrition data, the logo and the recipe photos on PlanBite come from.</p>

    <section class="sources-card" aria-labelledby="nutrition-heading">
      <h2 id="nutrition-heading">Nutrition values are estimates</h2>
      <p>
        PlanBite takes the nutrient values of every ingredient from Health Canada's
        <strong>Canadian Nutrient File (CNF)</strong>. Calories, protein, carbohydrates, fat, sodium,
        saturated fat and trans fat are worked out from those values and the ingredient amounts in each
        recipe.
      </p>
      <p>
        Because brands, sizes and cooking methods differ, <strong>all nutrition values on this site are
        estimates</strong>. They are meant as a general guide, not as medical or dietary advice. Health
        Canada does not endorse PlanBite.
      </p>
    </section>

    <section class="sources-card" aria-labelledby="logo-heading">
      <h2 id="logo-heading">Logo &amp; animation</h2>
      <div class="logo-row">
        <img src="/images/logo.png" alt="PlanBite logo" class="logo-image" />
        <p>{{ logoCredit.note }}</p>
      </div>
    </section>

    <section class="sources-card" aria-labelledby="photos-heading">
      <h2 id="photos-heading">Recipe photos</h2>
      <p>
        The photos of the starter recipes come from the pages below (APA 7th edition). They belong to
        their creators and are used here for a non-commercial student project.
      </p>
      <ul class="photo-list">
        <li v-for="photo in photos" :key="photo.recipe" class="photo-item">
          <img :src="photo.image || '/images/default-recipe.svg'" alt="" class="photo-thumb" />
          <div>
            <strong>{{ photo.recipe }}</strong>
            <p class="citation">
              {{ authorText(photo.author) }} ({{ photo.year }}). <em>{{ photo.title }}</em> [{{ photo.kind }}].
              <template v-if="photo.site">{{ photo.site }}. </template>
              <a :href="photo.url" target="_blank" rel="noopener noreferrer">{{ photo.url }}</a>
            </p>
          </div>
        </li>
      </ul>
      <p class="sources-note">Photos uploaded with user suggestions belong to the people who submitted them.</p>
    </section>

    <section class="sources-card" aria-labelledby="data-heading">
      <h2 id="data-heading">References</h2>
      <ul class="reference-list">
        <li v-for="source in dataSources" :key="source.url">
          <p class="citation">
            {{ authorText(source.author) }} ({{ source.year }}). <em>{{ source.title }}</em> [{{ source.kind }}].
            <template v-if="source.site">{{ source.site }}. </template>
            <a :href="source.url" target="_blank" rel="noopener noreferrer">{{ source.url }}</a>
          </p>
          <p class="sources-note">{{ source.note }}</p>
        </li>
      </ul>
    </section>
  </div>
</template>

<style scoped src="../assets/styles/components/sources-page.css"></style>
