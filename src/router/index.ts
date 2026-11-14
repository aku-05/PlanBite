import { createRouter, createWebHistory, type RouteRecordRaw } from 'vue-router'
import { defineComponent } from 'vue'

// App.vue draws the home page and the recipe details itself,
// so the routes only describe the addresses and need no component of their own.
const NoView = defineComponent({ render: () => null })

const routes: RouteRecordRaw[] = [
  { path: '/', name: 'home', component: NoView },
  { path: '/recipe/:id(\\d+)', name: 'recipe', component: NoView },
  { path: '/suggest', name: 'suggest-recipe', component: NoView },
  { path: '/plan', name: 'plan', component: NoView },
  // The admin area: every page has its own address, so a refresh stays on the same page.
  // AdminPage draws it (App.vue shows it when the route has meta.admin).
  { path: '/admin', redirect: '/admin/overview' },
  { path: '/admin/overview', name: 'admin-overview', component: NoView, meta: { admin: true } },
  { path: '/admin/recipes', name: 'admin-recipes', component: NoView, meta: { admin: true } },
  { path: '/admin/recipes/new', name: 'admin-recipe-new', component: NoView, meta: { admin: true } },
  {
    path: '/admin/recipes/:id(\\d+)/edit',
    name: 'admin-recipe-edit',
    component: NoView,
    meta: { admin: true },
  },
  { path: '/admin/suggestions', name: 'admin-suggestions', component: NoView, meta: { admin: true } },
  { path: '/admin/recipe-data', name: 'admin-recipe-data', component: NoView, meta: { admin: true } },
  { path: '/admin/settings', name: 'admin-settings', component: NoView, meta: { admin: true } },
  // an unknown admin address goes to the overview
  { path: '/admin/:pathMatch(.*)*', redirect: '/admin/overview' },
  // any other address goes to the home page
  { path: '/:pathMatch(.*)*', redirect: '/' },
]

const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes,
  // new page: start at the top. Back / forward button: return to where the user was.
  scrollBehavior: (_to, _from, savedPosition) => savedPosition ?? { top: 0 },
})

export default router
