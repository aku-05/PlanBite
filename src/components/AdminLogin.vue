<script setup lang="ts">
import { ref, onMounted } from 'vue'
import { supabase } from '@/lib/supabase'

const email = ref('')
const password = ref('')
const remember = ref(true)
const loading = ref(false)
const errorMessage = ref('')
const signedInEmail = ref<string | null>(null)
const needs2FA = ref(false)
const needsEnrollment = ref(false)
const totpCode = ref('')
const factorId = ref('')
const qrCodeSvg = ref('')
const isHelpPopupOpen = ref(false)
const emit = defineEmits<{ signedIn: [] }>()

// Asks the database if the signed-in user is in the admins table
async function checkAdmin(): Promise<boolean> {
  const { data } = await supabase.rpc('is_admin')
  return data === true
}

// ---- PlanBite logo animation ----
// Plays when the site opens and every time it is clicked. The rest of the time the video
// simply stays on its last frame, which is the "PlanBite" wordmark.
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

// If the admin is already signed in, show that instead of the form
onMounted(async () => {
  const { data } = await supabase.auth.getSession()
  if (data.session && (await checkAdmin())) {
    signedInEmail.value = data.session.user.email ?? null
  }

  const video = logoVideo.value
  if (!video) return
  video.muted = true // browsers only start a video by themselves when it is muted
  // people who turned off animations in their system just get the finished logo
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) showFinalFrame()
  else playLogo()
})

async function signIn() {
  errorMessage.value = ''
  loading.value = true

  // Save their checkbox preference before logging in
  if (remember.value) {
    window.localStorage.setItem('planbite_remember', 'true')
  } else {
    window.localStorage.setItem('planbite_remember', 'false')
  }

  const { error } = await supabase.auth.signInWithPassword({
    email: email.value.trim(),
    password: password.value,
  })

  if (error) {
    loading.value = false
    errorMessage.value = 'Incorrect email or password.'
    return
  }

  // Fetch the user's 2FA factors directly
  const factors = await supabase.auth.mfa.listFactors()
  const totpFactor = factors.data?.totp.find((factor) => factor.status === 'verified')

  if (totpFactor) {
    // Returning user: They already have a verified 2FA set up
    factorId.value = totpFactor.id
    needs2FA.value = true
    loading.value = false
    return
  } else {
    // Force enrollment: For old users who never set it up, and brand new users
    await setupEnrollment()
    loading.value = false
    return
  }
}

async function setupEnrollment() {
  const { data, error } = await supabase.auth.mfa.enroll({
    factorType: 'totp',
    issuer: 'PlanBite',
  })
  if (error) {
    errorMessage.value = 'Failed to start 2FA enrollment.'
    return
  }
  factorId.value = data.id
  qrCodeSvg.value = data.totp.qr_code
  needsEnrollment.value = true
}

async function verify2FA() {
  loading.value = true
  errorMessage.value = ''

  const challenge = await supabase.auth.mfa.challenge({ factorId: factorId.value })
  if (challenge.error) {
    errorMessage.value = 'Failed to request 2FA challenge.'
    loading.value = false
    return
  }

  const verify = await supabase.auth.mfa.verify({
    factorId: factorId.value,
    challengeId: challenge.data.id,
    code: totpCode.value,
  })

  if (verify.error) {
    errorMessage.value = 'Invalid code. Please try again.'
    loading.value = false
    return
  }

  const session = await supabase.auth.getSession()
  await completeLogin(session.data.session?.user.email)
}

async function completeLogin(userEmail: string | undefined | null) {
  if (!(await checkAdmin())) {
    await supabase.auth.signOut()
    loading.value = false
    errorMessage.value = 'This account is not an administrator.'
    return
  }
  loading.value = false
  password.value = ''
  signedInEmail.value = userEmail ?? null
  emit('signedIn')
}

async function signOut() {
  await supabase.auth.signOut()
  signedInEmail.value = null
}

// Show help alert
function showHelp() {
  isHelpPopupOpen.value = true
}

function closeHelp() {
  isHelpPopupOpen.value = false
}
</script>

<template>
  <div class="admin-page">
    <!-- dark side on the left -->
    <section class="admin-intro">
      <div class="admin-brand">
        <img src="/images/logo.png" alt="" />
        <span>PlanBite</span>
      </div>

      <div>
        <p class="admin-tag">Administrator workspace</p>
        <h1>Keep every bite trustworthy.</h1>
        <p class="admin-intro-text">
          Review community ideas, maintain recipe quality, and keep PlanBite's kitchen matching
          accurate.
        </p>
      </div>

      <div class="admin-animation">
        <button
          type="button"
          class="admin-animation-button"
          aria-label="Replay the PlanBite animation"
          title="Click to replay"
          @click="playLogo"
        >
          <video
            ref="logoVideo"
            muted
            playsinline
            preload="auto"
            poster="/videos/plan-bite-poster.jpg"
            @play="isPlaying = true"
            @ended="isPlaying = false"
          >
            <source src="/videos/plan-bite.mp4" type="video/mp4" />
          </video>
        </button>
      </div>
    </section>

    <!-- form side on the right -->
    <section class="admin-form-side">
      <div class="admin-card">
        <div class="admin-shield">
          <svg
            viewBox="0 0 24 24"
            width="20"
            height="20"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
            stroke-linejoin="round"
            aria-hidden="true"
          >
            <path d="M12 3l7 3v5c0 4.5-3 8.2-7 10-4-1.8-7-5.5-7-10V6l7-3z" />
            <path d="M9 12l2 2 4-4" />
          </svg>
        </div>

        <!-- already signed in -->
        <template v-if="signedInEmail">
          <h2>You're signed in</h2>
          <p class="admin-card-text">
            Signed in as {{ signedInEmail }}. The admin dashboard comes next.
          </p>
          <button type="button" class="admin-signout" @click="signOut">Sign out</button>
        </template>

        <!-- 2FA Enrollment (First Time Setup) -->
        <form v-else-if="needsEnrollment" @submit.prevent="verify2FA">
          <h2>Set up Two-Factor Authentication</h2>
          <p class="admin-card-text">
            Scan this QR code with your authenticator app (like Google Authenticator or Authy), then
            enter the 6-digit code below.
          </p>

          <div style="margin: 1rem 0; display: flex; justify-content: center">
            <img :src="qrCodeSvg" alt="2FA QR Code" class="admin-qr-code" />
          </div>

          <label class="admin-label" for="enroll-totp-code">Authentication Code</label>
          <div class="admin-field">
            <input
              id="enroll-totp-code"
              v-model="totpCode"
              type="text"
              inputmode="numeric"
              maxlength="6"
              placeholder="000000"
              required
              @keyup.enter="verify2FA"
            />
          </div>

          <p v-if="errorMessage" class="admin-error" role="alert">{{ errorMessage }}</p>

          <button
            type="submit"
            class="primary-button admin-submit"
            :disabled="loading"
            style="margin-top: 1.5rem"
          >
            {{ loading ? 'Verifying...' : 'Verify code' }}
          </button>
        </form>

        <!-- 2FA Verification (Returning Users) -->
        <form v-else-if="needs2FA" @submit.prevent="verify2FA">
          <h2>Two-Factor Authentication</h2>
          <p class="admin-card-text">
            Enter the 6-digit code from your authenticator app to continue.
          </p>

          <label class="admin-label" for="verify-totp-code">Authentication Code</label>
          <div class="admin-field">
            <input
              id="verify-totp-code"
              v-model="totpCode"
              type="text"
              inputmode="numeric"
              maxlength="6"
              placeholder="000000"
              required
              @keyup.enter="verify2FA"
            />
          </div>

          <p v-if="errorMessage" class="admin-error" role="alert">{{ errorMessage }}</p>

          <button
            type="submit"
            class="primary-button admin-submit"
            :disabled="loading"
            style="margin-top: 1.5rem"
          >
            {{ loading ? 'Verifying...' : 'Verify code' }}
          </button>
        </form>

        <!-- Standard sign in form -->
        <form v-else @submit.prevent="signIn">
          <h2>PlanBite admin</h2>
          <p class="admin-card-text">
            Sign in with your existing administrator credentials to manage recipes and suggestions.
          </p>

          <label class="admin-label" for="admin-email">Admin email</label>
          <div class="admin-field">
            <svg
              viewBox="0 0 24 24"
              width="16"
              height="16"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
              stroke-linecap="round"
              stroke-linejoin="round"
              aria-hidden="true"
            >
              <rect x="3" y="5" width="18" height="14" rx="2" />
              <path d="M3 7l9 6 9-6" />
            </svg>
            <input
              id="admin-email"
              v-model="email"
              type="email"
              autocomplete="email"
              placeholder="admin@planbite.com"
              required
            />
          </div>

          <label class="admin-label" for="admin-password">Password</label>
          <div class="admin-field">
            <svg
              viewBox="0 0 24 24"
              width="16"
              height="16"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
              stroke-linecap="round"
              stroke-linejoin="round"
              aria-hidden="true"
            >
              <rect x="5" y="11" width="14" height="9" rx="2" />
              <path d="M8 11V8a4 4 0 018 0v3" />
            </svg>
            <input
              id="admin-password"
              v-model="password"
              type="password"
              autocomplete="current-password"
              placeholder="Your password"
              required
              @keyup.enter="signIn"
            />
          </div>

          <div class="admin-options">
            <label class="admin-remember">
              <input v-model="remember" type="checkbox" />
              Remember this device
            </label>
            <button type="button" class="admin-help" @click="showHelp">Need access help?</button>
          </div>

          <p v-if="errorMessage" class="admin-error" role="alert">{{ errorMessage }}</p>

          <button type="submit" class="primary-button admin-submit" :disabled="loading">
            {{ loading ? 'Signing in...' : 'Secure sign in' }}
          </button>

          <div class="admin-notice">
            <svg
              viewBox="0 0 24 24"
              width="14"
              height="14"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
              stroke-linecap="round"
              stroke-linejoin="round"
              aria-hidden="true"
            >
              <circle cx="12" cy="12" r="9" />
              <path d="M12 11v5M12 8h.01" />
            </svg>
            <span>
              Admin credentials are issued by the backend team. Registration and password creation
              are not available here.
            </span>
          </div>
        </form>
      </div>

      <p class="admin-footer">Secure admin-only access · PlanBite</p>
    </section>

    <div v-if="isHelpPopupOpen" class="help-popup-overlay">
      <div class="help-popup-box">
        <h3>PlanBite</h3>
        <p>Please contact the IT department to get help.</p>
        <button type="button" class="primary-button" @click="closeHelp">OK</button>
      </div>
    </div>
  </div>
</template>

<style scoped src="../assets/styles/components/admin-login.css"></style>
