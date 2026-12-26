import type { PropertyType } from './types'

export const RESIDENTIAL_SIZES = [
  'Single room',
  'Self-contain / Studio',
  '1-bedroom flat',
  '2-bedroom flat',
  '3-bedroom flat',
  '4-bedroom flat',
  '5-bedroom flat',
  '6-bedroom flat',
] as const

export type ResidentialSize = (typeof RESIDENTIAL_SIZES)[number]

export type ResidentialPrices = Record<string, Record<ResidentialSize, number>>

export const DEFAULT_RESIDENTIAL_PRICES: ResidentialPrices = {
  'Deep Cleaning': {
    'Single room': 35000,
    'Self-contain / Studio': 40000,
    '1-bedroom flat': 50000,
    '2-bedroom flat': 80000,
    '3-bedroom flat': 120000,
    '4-bedroom flat': 150000,
    '5-bedroom flat': 180000,
    '6-bedroom flat': 210000,
  },
  'Standard Cleaning': {
    'Single room': 15000,
    'Self-contain / Studio': 20000,
    '1-bedroom flat': 30000,
    '2-bedroom flat': 60000,
    '3-bedroom flat': 90000,
    '4-bedroom flat': 120000,
    '5-bedroom flat': 150000,
    '6-bedroom flat': 180000,
  },
  'Move-in / Move-out Cleaning': {
    'Single room': 40000,
    'Self-contain / Studio': 45000,
    '1-bedroom flat': 55000,
    '2-bedroom flat': 85000,
    '3-bedroom flat': 125000,
    '4-bedroom flat': 155000,
    '5-bedroom flat': 185000,
    '6-bedroom flat': 215000,
  },
}

// Keep the original export for non-React callers that need a default.
export const RESIDENTIAL_PRICES = DEFAULT_RESIDENTIAL_PRICES

export function residentialPrice(
  cleaningType: string,
  propertySize: string,
  prices: ResidentialPrices = DEFAULT_RESIDENTIAL_PRICES,
): number | null {
  const cleaning = Object.keys(prices).find((name) =>
    name.toLowerCase().includes(cleaningType.toLowerCase()) ||
    cleaningType.toLowerCase().includes(name.toLowerCase().replace(' cleaning', '')),
  )
  const size = RESIDENTIAL_SIZES.find((name) => name.toLowerCase() === propertySize.trim().toLowerCase())
  return cleaning && size ? prices[cleaning][size] : null
}

export function normalizeResidentialSize(value: string | null | undefined): ResidentialSize | '' {
  const text = (value ?? '').toLowerCase().replace(/\s+/g, ' ').trim()
  if (!text) return ''
  if (text.includes('self') || text.includes('studio') || text.includes('bachelor')) return 'Self-contain / Studio'
  if (text.includes('single') || text.includes('one room') || text === 'room') return 'Single room'
  const bedrooms = text.match(/([1-6])\s*[- ]?bed(?:room)?s?\b/)
  if (bedrooms) return `${bedrooms[1]}-bedroom flat` as ResidentialSize
  return RESIDENTIAL_SIZES.find((size) => size.toLowerCase() === text) ?? ''
}

export function inferResidentialSize(value: string | null | undefined): ResidentialSize | '' {
  return normalizeResidentialSize(value)
}

export function fixedResidentialPrice(
  cleaningType: string,
  propertyType: PropertyType | '',
  propertySize: string,
  prices: ResidentialPrices = DEFAULT_RESIDENTIAL_PRICES,
): number | null {
  return propertyType === 'residential' ? residentialPrice(cleaningType, propertySize, prices) : null
}
