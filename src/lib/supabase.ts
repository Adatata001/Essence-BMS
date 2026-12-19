import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL?.trim() ?? ''
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY?.trim() ?? ''

export const supabaseConfigured = Boolean(url && anonKey)

export const supabase = createClient(
  url || 'https://placeholder.supabase.co',
  anonKey || 'placeholder-anon-key',
  {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
    },
  },
)

export const adminEmail = (
  import.meta.env.VITE_ADMIN_EMAIL?.trim() || 'udehjudith714@gmail.com'
).toLowerCase()

export const adminPassword = import.meta.env.VITE_ADMIN_PASSWORD?.trim() ?? ''

export const businessName =
  import.meta.env.VITE_BUSINESS_NAME?.trim() || 'ESSENCE CLEANING SERVICES'

export const currencyCode = import.meta.env.VITE_CURRENCY?.trim() || 'NGN'
