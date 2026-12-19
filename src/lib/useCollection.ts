import { useCallback, useEffect, useState } from 'react'
import { supabase, supabaseConfigured } from './supabase'

export function useCollection<T>(table: string, orderBy?: string, ascending = false) {
  const [items, setItems] = useState<T[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const refresh = useCallback(async () => {
    if (!supabaseConfigured) {
      setError('Supabase is not configured.')
      setLoading(false)
      return
    }

    setLoading(true)
    let query = supabase.from(table).select('*')
    if (orderBy) query = query.order(orderBy, { ascending })
    const { data, error: fetchError } = await query
    setItems((data ?? []) as T[])
    setError(fetchError?.message ?? '')
    setLoading(false)
  }, [table, orderBy, ascending])

  useEffect(() => {
    void refresh()
  }, [refresh])

  return { items, setItems, loading, error, refresh }
}
