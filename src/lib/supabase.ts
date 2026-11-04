import { createClient } from '@supabase/supabase-js'

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY

if (!supabaseUrl || !supabaseAnonKey) {
  throw new Error('Missing Supabase environment variables. Check your .env file.')
}

// 3 days in milliseconds (3 days * 24 hours * 60 minutes * 60 seconds * 1000 milliseconds)
const THREE_DAYS_MS = 3 * 24 * 60 * 60 * 1000

const customStorage = {
  getItem: (key: string) => {
    // Check if the 3-day timer has expired
    const expiry = window.localStorage.getItem('planbite_expiry')
    if (expiry && Date.now() > parseInt(expiry, 10)) {
      // Time is up! Clear everything so Supabase treats them as logged out
      window.localStorage.removeItem(key)
      window.localStorage.removeItem('planbite_expiry')
      window.localStorage.removeItem('planbite_remember')
      return null
    }

    // If time is still valid, return the session normally
    return window.localStorage.getItem(key) || window.sessionStorage.getItem(key)
  },
  setItem: (key: string, value: string) => {
    if (window.localStorage.getItem('planbite_remember') === 'true') {
      // Save session permanently AND set the 3-day expiration timestamp
      window.localStorage.setItem(key, value)
      window.localStorage.setItem('planbite_expiry', (Date.now() + THREE_DAYS_MS).toString())
    } else {
      // If not checked, save to session (auto-deletes when tab closes)
      window.sessionStorage.setItem(key, value)
    }
  },
  removeItem: (key: string) => {
    // Clear everything when they manually sign out
    window.localStorage.removeItem(key)
    window.localStorage.removeItem('planbite_expiry')
    window.localStorage.removeItem('planbite_remember')
    window.sessionStorage.removeItem(key)
  },
}

export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  auth: {
    storage: customStorage,
  },
})
