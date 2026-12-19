import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import { fetchSheetData, sheetConfigured } from '../lib/sheets'
import type { SheetData } from '../lib/types'

interface SheetContextValue extends SheetData {
  configured: boolean
  loading: boolean
  refresh: () => Promise<void>
}

const emptyData: SheetData = {
  clients: [],
  services: [],
  responses: [],
  headers: [],
  errors: {},
  loadedAt: null,
}

const SheetContext = createContext<SheetContextValue | null>(null)

export function SheetProvider({ children }: { children: ReactNode }) {
  const [data, setData] = useState<SheetData>(emptyData)
  const [loading, setLoading] = useState(false)

  const refresh = useCallback(async () => {
    if (!sheetConfigured) {
      setData({ ...emptyData, errors: { responses: 'Sheet URL missing' } })
      return
    }

    setLoading(true)
    try {
      setData(await fetchSheetData())
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void refresh()
  }, [refresh])

  const value = useMemo<SheetContextValue>(
    () => ({ ...data, configured: sheetConfigured, loading, refresh }),
    [data, loading, refresh],
  )

  return <SheetContext.Provider value={value}>{children}</SheetContext.Provider>
}

export function useSheets(): SheetContextValue {
  const context = useContext(SheetContext)
  if (!context) throw new Error('useSheets must be used inside SheetProvider')
  return context
}
