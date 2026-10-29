import { createRouter, createWebHistory, type RouteRecordRaw } from 'vue-router'
import { defineComponent } from 'vue'

// App.vue draws the home page and the recipe details itself,
// so the routes only describe the addresses and need no component of their own.
const NoView = defineComponent({ render: () => null })

const routes: RouteRecordRaw[] = [
  { path: '/', name: 'home', component: NoView },
  { path: '/recipe/:id(\\d+)', name: 'recipe', component: NoView },
  // the admin area: AdminPage draws it (App.vue shows it when the address starts with /admin)
  { path: '/admin', name: 'admin', component: NoView },
  { path: '/admin/:pathMatch(.*)*', redirect: '/admin' },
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
