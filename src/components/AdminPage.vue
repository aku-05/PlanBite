<script setup lang="ts">
import { ref, onMounted } from 'vue'
import { supabase } from '@/lib/supabase'
import AdminLogin from '@/components/AdminLogin.vue'
import AdminDashboard from '@/components/AdminDashboard.vue'

const checking = ref(true)
const isSignedIn = ref(false)

// If an admin is already signed in, go straight to the dashboard
onMounted(async () => {
  const { data } = await supabase.auth.getSession()
  if (data.session) {
    const { data: isAdmin } = await supabase.rpc('is_admin')
    isSignedIn.value = isAdmin === true
  }
  checking.value = false
})

async function signOut() {
  await supabase.auth.signOut()
  isSignedIn.value = false
}
</script>

<template>
  <template v-if="!checking">
    <AdminDashboard v-if="isSignedIn" @sign-out="signOut" />
    <AdminLogin v-else @signed-in="isSignedIn = true" />
  </template>
</template>