<script setup lang="ts">
import { ref, computed, onMounted, watch } from 'vue'
import { fetchOverview, type Overview, type RecipeStat } from '@/lib/analytics'
import AdminBarList from '@/components/AdminBarList.vue'
import AdminLineChart from '@/components/AdminLineChart.vue'
import AdminScatterPlot from '@/components/AdminScatterPlot.vue'

const rangeOptions = [
  { days: 7, label: 'Last 7 days' },
  { days: 30, label: 'Last 30 days' },
  { days: 90, label: 'Last 90 days' },
]

const days = ref(30)
const data = ref<Overview | null>(null)
const loading = ref(true)
const error = ref('')
let requestId = 0 // lets us ignore an old answer when the admin changes the range quickly

async function load() {
  const id = ++requestId
  loading.value = true
  error.value = ''
  try {
    const result = await fetchOverview(days.value)
    if (id !== requestId) return
    data.value = result
  } catch (err) {
    if (id !== requestId) return
    error.value = err instanceof Error ? err.message : 'Unknown error'
  } finally {
    if (id === requestId) loading.value = false
  }
}

onMounted(load)
watch(days, load) // load again when the admin picks another period

// ---- small helpers ----

// "+25%" compared with the period right before. Nothing to compare = no badge.
function trend(now: number, before: number) {
  if (now === 0 && before === 0) return null
  if (before === 0) return { label: 'New', dir: 'up' }
  const percent = Math.round(((now - before) / before) * 100)
  return {
    label: `${percent > 0 ? '+' : ''}${percent}%`,
    dir: percent > 0 ? 'up' : percent < 0 ? 'down' : 'flat',
  }
}

function formatDay(iso: string) {
  // defaults keep TypeScript happy: array items may be undefined as far as it knows
  const [year = 1970, month = 1, day = 1] = iso.split('-').map(Number)
  return new Date(year, month - 1, day).toLocaleDateString('en-CA', { month: 'short', day: 'numeric' })
}

function formatDate(iso: string) {
  return new Date(iso).toLocaleDateString('en-CA', { month: 'short', day: 'numeric', year: 'numeric' })
}

function stars(value: number | null) {
  return value === null ? '—' : `${value} ★`
}

function percentOf(part: number, total: number) {
  return total ? Math.round((part / total) * 100) : 0
}

// "Eggs" + "Milk, Egg" + "Dinner" -> text for the zero-results table
function describeSearch(search: { query: string | null; ingredients: string[]; mealtime: string | null }) {
  const parts: string[] = []
  if (search.query) parts.push(`"${search.query}"`)
  if (search.ingredients.length) parts.push(search.ingredients.join(' + '))
  if (search.mealtime) parts.push(search.mealtime)
  return parts.join(' · ') || '—'
}

// ---- values prepared for the page ----

const kpiCards = computed(() => {
  const o = data.value
  if (!o) return []
  const k = o.kpis
  return [
    { label: 'Total recipes', value: k.total_recipes, note: `+${k.recipes_added} added in this period` },
    { label: 'Recipe views', value: k.views, trend: trend(k.views, k.views_prev) },
    {
      label: 'Searches',
      value: k.searches,
      trend: trend(k.searches, k.searches_prev),
      note: k.searches ? `${percentOf(o.searches.zero_results, k.searches)}% found nothing` : '',
    },
    { label: 'Recipes selected (+)', value: k.selects, trend: trend(k.selects, k.selects_prev) },
    {
      label: 'New ratings',
      value: k.ratings,
      trend: trend(k.ratings, k.ratings_prev),
      note: `Overall ${stars(k.avg_rating)} from ${k.raters} people`,
    },
    {
      label: 'Pending suggestions',
      value: k.pending_suggestions,
      trend: trend(k.suggestions, k.suggestions_prev),
      note: `${k.suggestions} received in this period`,
    },
    {
      label: 'Approval rate',
      value: o.suggestions.approval_rate === null ? '—' : `${o.suggestions.approval_rate}%`,
      note:
        o.suggestions.avg_review_hours === null
          ? 'No reviewed suggestions yet'
          : `Reviewed in ${o.suggestions.avg_review_hours} h on average`,
    },
    { label: 'Recipes to fix', value: o.needs_attention_content, note: 'Missing a photo, nutrition or method' },
  ]
})

const activityLabels = computed(() => data.value?.activity.map((row) => formatDay(row.day)) ?? [])
const activitySeries = computed(() => {
  const rows = data.value?.activity ?? []
  return [
    { key: 'views', label: 'Recipe views', color: '#00a63a', values: rows.map((row) => row.views) },
    { key: 'searches', label: 'Searches', color: '#3b82f6', values: rows.map((row) => row.searches) },
    { key: 'ratings', label: 'Ratings', color: '#f59e0b', values: rows.map((row) => row.ratings) },
  ]
})

const starBars = computed(() =>
  [...(data.value?.star_distribution ?? [])].reverse().map((row) => ({ name: `${row.stars} ★`, count: row.count })),
)

const weeklyMax = computed(() => Math.max(1, ...(data.value?.suggestions.weekly.map((w) => w.count) ?? [1])))

const recipeTables = computed<{ title: string; hint: string; rows: RecipeStat[] }[]>(() => {
  const o = data.value
  if (!o) return []
  return [
    { title: 'Most viewed (all time)', hint: 'Recipes visitors open the most.', rows: o.top_viewed },
    { title: 'Best rated', hint: 'Highest average stars.', rows: o.top_rated },
    { title: 'Popular but low rated', hint: 'Viewed a lot, under 3.5 stars: fix or replace.', rows: o.popular_low_rated },
  ]
})

const trendingBars = computed(() => data.value?.trending.map((r) => ({ name: r.name, count: r.views })) ?? [])
const selectedBars = computed(() => data.value?.top_selected.map((r) => ({ name: r.name, count: r.selects })) ?? [])

const noTracking = computed(() => {
  const k = data.value?.kpis
  return !!k && k.views === 0 && k.searches === 0 && k.selects === 0
})
</script>

<template>
  <div class="overview">
    <div class="ov-heading">
      <div>
        <h1>Overview</h1>
        <p class="ov-subtitle">How visitors use PlanBite and where the library needs work.</p>
      </div>
      <div class="ov-controls">
        <select v-model.number="days" class="ov-select" aria-label="Period">
          <option v-for="option in rangeOptions" :key="option.days" :value="option.days">
            {{ option.label }}
          </option>
        </select>
        <button type="button" class="ov-refresh" :disabled="loading" @click="load">
          {{ loading ? 'Loading...' : 'Refresh' }}
        </button>
      </div>
    </div>

    <p v-if="error" class="ov-error" role="alert">
      Could not load the analytics: {{ error }}
      <button type="button" class="ov-link" @click="load">Try again</button>
    </p>
    <p v-else-if="loading && !data" class="ov-muted">Loading analytics...</p>

    <template v-if="data">
      <p v-if="noTracking" class="ov-note">
        No visitor activity has been recorded in this period yet. Views, searches and selections
        appear here as people use the site.
      </p>

      <!-- 1. KPI cards -->
      <div class="ov-kpis" :class="{ 'is-loading': loading }">
        <div v-for="card in kpiCards" :key="card.label" class="ov-kpi">
          <span class="ov-kpi-label">{{ card.label }}</span>
          <strong>{{ card.value }}</strong>
          <span v-if="card.trend" class="ov-trend" :class="card.trend.dir">
            {{ card.trend.label }} <small>vs previous {{ data.period_days }} days</small>
          </span>
          <span v-if="card.note" class="ov-kpi-note">{{ card.note }}</span>
        </div>
      </div>

      <div class="ov-grid" :class="{ 'is-loading': loading }">
        <!-- 2. activity -->
        <section class="ov-card wide">
          <h2>Activity</h2>
          <p class="ov-hint">Recipe views, searches and ratings per day.</p>
          <AdminLineChart :labels="activityLabels" :series="activitySeries" />
        </section>

        <!-- 3. ratings -->
        <section class="ov-card">
          <h2>Ratings</h2>
          <p class="ov-hint">
            {{ data.kpis.ratings_total }} ratings in total, average {{ stars(data.kpis.avg_rating) }}.
          </p>
          <AdminBarList :items="starBars" empty-text="No ratings yet." />
        </section>

        <!-- 4. recipe performance -->
        <section class="ov-card wide">
          <h2>Recipe performance</h2>
          <div class="ov-triple">
            <div v-for="table in recipeTables" :key="table.title">
              <h3>{{ table.title }}</h3>
              <p class="ov-hint">{{ table.hint }}</p>
              <table v-if="table.rows.length" class="ov-table">
                <thead>
                  <tr>
                    <th>Recipe</th>
                    <th>Views</th>
                    <th>Rating</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="row in table.rows" :key="row.id">
                    <td>{{ row.name }}</td>
                    <td>{{ row.views }}</td>
                    <td>{{ stars(row.avg_rating) }} <small>({{ row.rating_count }})</small></td>
                  </tr>
                </tbody>
              </table>
              <p v-else class="ov-muted">Nothing here yet.</p>
            </div>
          </div>
        </section>

        <section class="ov-card">
          <h2>Trending this period</h2>
          <p class="ov-hint">Most opened recipes in the selected range.</p>
          <AdminBarList :items="trendingBars" empty-text="No views recorded in this period." />
        </section>

        <section class="ov-card">
          <h2>Most selected</h2>
          <p class="ov-hint">Recipes added with the + button: strong interest.</p>
          <AdminBarList :items="selectedBars" color="#3b82f6" empty-text="No selections in this period." />
        </section>

        <section class="ov-card wide">
          <h2>Views vs rating</h2>
          <p class="ov-hint">
            Orange dots are rated under 3.5 stars. Bigger dot = more ratings.
            <template v-if="data.scatter_total > data.scatter.length">
              Showing the {{ data.scatter.length }} most viewed of {{ data.scatter_total }} rated recipes.
            </template>
          </p>
          <AdminScatterPlot :points="data.scatter" />
        </section>

        <!-- 5. needs attention -->
        <section class="ov-card wide">
          <h2>Recipes that need attention</h2>
          <p class="ov-hint">
            Missing information (red) or no audience yet (grey).
            <template v-if="data.needs_attention_total > data.needs_attention.length">
              Showing the {{ data.needs_attention.length }} most urgent of {{ data.needs_attention_total }};
              fix these and the next ones appear.
            </template>
          </p>
          <table v-if="data.needs_attention.length" class="ov-table">
            <thead>
              <tr>
                <th>Recipe</th>
                <th>Missing</th>
                <th>Engagement</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="row in data.needs_attention" :key="row.id">
                <td>{{ row.name }}</td>
                <td>
                  <span v-for="issue in row.issues" :key="issue" class="ov-chip bad">{{ issue }}</span>
                  <span v-if="!row.issues.length" class="ov-muted">—</span>
                </td>
                <td>
                  <span v-for="item in row.engagement" :key="item" class="ov-chip">{{ item }}</span>
                  <span v-if="!row.engagement.length" class="ov-muted">—</span>
                </td>
              </tr>
            </tbody>
          </table>
          <p v-else class="ov-muted">Every recipe is complete. Nice work.</p>
        </section>

        <!-- 6. suggestions -->
        <section class="ov-card wide">
          <h2>Suggestions</h2>
          <div class="ov-pills">
            <span class="ov-pill pending"><b>{{ data.suggestions.pending }}</b> pending</span>
            <span class="ov-pill approved"><b>{{ data.suggestions.approved }}</b> approved</span>
            <span class="ov-pill rejected"><b>{{ data.suggestions.rejected }}</b> rejected</span>
          </div>
          <div class="ov-triple">
            <div>
              <h3>Oldest pending</h3>
              <table v-if="data.suggestions.oldest_pending.length" class="ov-table">
                <thead>
                  <tr>
                    <th>Suggestion</th>
                    <th>Waiting</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="row in data.suggestions.oldest_pending" :key="row.id">
                    <td>{{ row.name }}</td>
                    <td>{{ row.days_waiting }} d <small>({{ formatDate(row.submitted_at) }})</small></td>
                  </tr>
                </tbody>
              </table>
              <p v-else class="ov-muted">No suggestion is waiting.</p>
            </div>
            <div>
              <h3>Received per week</h3>
              <div class="ov-weeks" role="img" aria-label="Suggestions received per week">
                <div v-for="week in data.suggestions.weekly" :key="week.week" class="ov-week"
                  :title="`Week of ${formatDay(week.week)}: ${week.count}`">
                  <span class="ov-week-count">{{ week.count }}</span>
                  <span class="ov-week-bar" :style="{ height: (week.count / weeklyMax) * 60 + 'px' }"></span>
                  <span class="ov-week-label">{{ formatDay(week.week) }}</span>
                </div>
              </div>
            </div>
            <div>
              <h3>Ingredients people say are missing</h3>
              <AdminBarList :items="data.suggestions.top_missing" color="#f59e0b"
                empty-text="No missing ingredients mentioned." />
            </div>
          </div>
        </section>

        <!-- 7. library coverage -->
        <section class="ov-card">
          <h2>Recipes per mealtime</h2>
          <p class="ov-hint">Short bars show where the library is thin.</p>
          <AdminBarList :items="data.coverage.by_mealtime" />
        </section>

        <section class="ov-card">
          <h2>Recipes per equipment</h2>
          <p class="ov-hint">How many recipes need each piece of equipment.</p>
          <AdminBarList :items="data.coverage.by_equipment" color="#3b82f6" />
        </section>

        <section class="ov-card">
          <h2>Ingredients per category</h2>
          <AdminBarList :items="data.coverage.by_category" />
        </section>

        <section class="ov-card">
          <h2>Most used ingredients</h2>
          <p class="ov-hint">In how many recipes each one appears.</p>
          <AdminBarList :items="data.coverage.top_ingredients" color="#3b82f6" />
          <p class="ov-hint ov-gap">
            {{ data.coverage.unused_ingredient_count }} ingredients are not used by any recipe
            <template v-if="data.coverage.unused_ingredients.length">:</template>
          </p>
          <div>
            <span v-for="name in data.coverage.unused_ingredients" :key="name" class="ov-chip">{{ name }}</span>
          </div>
        </section>

        <!-- 8. nutrition -->
        <section class="ov-card wide">
          <h2>Nutrition snapshot</h2>
          <p class="ov-hint">
            Average per serving, by mealtime.
            <template v-if="data.nutrition.missing_count">
              <b>{{ data.nutrition.missing_count }}</b> recipes have incomplete nutrition and are not fully counted.
            </template>
          </p>
          <table class="ov-table">
            <thead>
              <tr>
                <th>Mealtime</th>
                <th>Recipes</th>
                <th>Calories</th>
                <th>Protein</th>
                <th>Carbs</th>
                <th>Fat</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="row in data.nutrition.by_mealtime" :key="row.mealtime">
                <td>{{ row.mealtime }}</td>
                <td>{{ row.recipes }}</td>
                <td>{{ row.calories ?? '—' }}</td>
                <td>{{ row.protein === null ? '—' : row.protein + ' g' }}</td>
                <td>{{ row.carbs === null ? '—' : row.carbs + ' g' }}</td>
                <td>{{ row.fat === null ? '—' : row.fat + ' g' }}</td>
              </tr>
            </tbody>
          </table>
        </section>

        <!-- 9. search insights -->
        <section class="ov-card wide">
          <h2>Search insights</h2>
          <p class="ov-hint">
            {{ data.searches.total }} searches in this period,
            {{ data.searches.zero_results }} found no recipe.
          </p>
          <div class="ov-triple">
            <div>
              <h3>Top search words</h3>
              <AdminBarList :items="data.searches.top_queries" empty-text="No searches yet." />
            </div>
            <div>
              <h3>Ingredients people have</h3>
              <AdminBarList :items="data.searches.top_ingredients" color="#3b82f6"
                empty-text="No ingredient searches yet." />
            </div>
            <div>
              <h3>Equipment people have</h3>
              <AdminBarList :items="data.searches.top_equipment" color="#f59e0b"
                empty-text="No equipment picked yet." />
            </div>
          </div>

          <h3 class="ov-gap">Searches with no results: recipes to add next</h3>
          <table v-if="data.searches.zero_result_searches.length" class="ov-table">
            <thead>
              <tr>
                <th>Search</th>
                <th>Times</th>
                <th>Last seen</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="(row, index) in data.searches.zero_result_searches" :key="index">
                <td>{{ describeSearch(row) }}</td>
                <td>{{ row.count }}</td>
                <td>{{ formatDate(row.last_seen) }}</td>
              </tr>
            </tbody>
          </table>
          <p v-else class="ov-muted">Every search found at least one recipe.</p>
        </section>
      </div>
    </template>
  </div>
</template>

<style scoped src="../assets/styles/components/admin-overview.css"></style>
