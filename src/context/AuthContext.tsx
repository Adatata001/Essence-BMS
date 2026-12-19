import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import type { Session, User } from '@supabase/supabase-js'
import { adminEmail, supabase, supabaseConfigured } from '../lib/supabase'

interface AuthContextValue {
  user: User | null
  isAdmin: boolean
  loading: boolean
  notice: string | null
  signIn: (email: string, password: string) => Promise<void>
  signOut: () => Promise<void>
  requestPasswordReset: (email: string) => Promise<void>
  updatePassword: (password: string) => Promise<void>
}

const AuthContext = createContext<AuthContextValue | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  const [loading, setLoading] = useState(true)
  const [notice, setNotice] = useState<string | null>(null)

  const applyUser = useCallback((nextUser: User | null) => {
    if (nextUser && nextUser.email?.toLowerCase() !== adminEmail) {
      void supabase.auth.signOut()
      setUser(null)
      setNotice(`Only ${adminEmail} can access this system.`)
      return
    }
    setUser(nextUser)
  }, [])

  useEffect(() => {
    if (!supabaseConfigured) {
      setNotice('Supabase is not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in your hosting environment, then rebuild.')
      setLoading(false)
      return
    }

    let active = true

    void supabase.auth.getSession().then(({ data }) => {
      if (!active) return
      applyUser(data.session?.user ?? null)
      setLoading(false)
    })

    const { data } = supabase.auth.onAuthStateChange((_event: string, session: Session | null) => {
      applyUser(session?.user ?? null)
      setLoading(false)
    })

    return () => {
      active = false
      data.subscription.unsubscribe()
    }
  }, [applyUser])

  const signIn = useCallback(
    async (email: string, password: string) => {
      if (!supabaseConfigured) throw new Error('Supabase is not configured.')
      if (email.trim().toLowerCase() !== adminEmail) {
        throw new Error(`Only ${adminEmail} can sign in.`)
      }

      const { error } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      })
      if (error) throw error
    },
    [],
  )

  const signOut = useCallback(async () => {
    await supabase.auth.signOut()
    setUser(null)
  }, [])

  const requestPasswordReset = useCallback(
    async (email: string) => {
      if (!supabaseConfigured) throw new Error('Supabase is not configured.')
      if (email.trim().toLowerCase() !== adminEmail) {
        throw new Error(`Reset links are only sent to ${adminEmail}.`)
      }

      const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
        redirectTo: `${window.location.origin}/reset-password`,
      })
      if (error) throw error
    },
    [],
  )

  const updatePassword = useCallback(async (password: string) => {
    const { error } = await supabase.auth.updateUser({ password })
    if (error) throw error
  }, [])

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      isAdmin: Boolean(user && user.email?.toLowerCase() === adminEmail),
      loading,
      notice,
      signIn,
      signOut,
      requestPasswordReset,
      updatePassword,
    }),
    [user, loading, notice, signIn, signOut, requestPasswordReset, updatePassword],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext)
  if (!context) throw new Error('useAuth must be used inside AuthProvider')
  return context
}
