import { createContext, useCallback, useContext, useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import { supabase } from '../lib/supabase'
import { DEFAULT_RESIDENTIAL_PRICES, type ResidentialPrices } from '../lib/pricing'

interface PricingContextValue {
  prices: ResidentialPrices
  loading: boolean
  error: string
  savePrices: (nextPrices: ResidentialPrices) => Promise<void>
}

const PricingContext = createContext<PricingContextValue | null>(null)

function parsePrices(value: unknown): ResidentialPrices {
  const next = Object.fromEntries(
    Object.entries(DEFAULT_RESIDENTIAL_PRICES).map(([cleaningType, values]) => [cleaningType, { ...values }]),
  ) as ResidentialPrices
  if (!value || typeof value !== 'object') return next

  for (const cleaningType of Object.keys(next) as Array<keyof ResidentialPrices>) {
    const candidate = (value as Record<string, unknown>)[cleaningType]
    if (!candidate || typeof candidate !== 'object') continue
    for (const size of Object.keys(next[cleaningType]) as Array<keyof ResidentialPrices[typeof cleaningType]>) {
      const amount = Number((candidate as Record<string, unknown>)[size])
      if (Number.isFinite(amount) && amount >= 0) next[cleaningType][size] = amount
    }
  }
  return next
}

export function PricingProvider({ children }: { children: ReactNode }) {
  const [prices, setPrices] = useState<ResidentialPrices>(DEFAULT_RESIDENTIAL_PRICES)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    void (async () => {
      try {
        const { data, error: queryError } = await supabase
          .from('business_settings')
          .select('residential_prices')
          .eq('id', 'default')
          .maybeSingle()
        if (!active) return
        if (queryError) setError(queryError.message)
        else if (data?.residential_prices) setPrices(parsePrices(data.residential_prices))
        setLoading(false)
      } catch (caught) {
        if (!active) return
        setError(caught instanceof Error ? caught.message : 'Unable to load residential service prices.')
        setLoading(false)
      }
    })()
    return () => { active = false }
  }, [])

  const savePrices = useCallback(async (nextPrices: ResidentialPrices) => {
    const { error: saveError } = await supabase
      .from('business_settings')
      .upsert({ id: 'default', residential_prices: nextPrices, updated_at: new Date().toISOString() })
    if (saveError) throw saveError
    setPrices(parsePrices(nextPrices))
    setError('')
  }, [])

  return <PricingContext.Provider value={{ prices, loading, error, savePrices }}>{children}</PricingContext.Provider>
}

export function useResidentialPricing(): PricingContextValue {
  const context = useContext(PricingContext)
  if (!context) throw new Error('useResidentialPricing must be used inside PricingProvider.')
  return context
}
