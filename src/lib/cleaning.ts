import type { PropertyType } from './types'

export const CLEANING_OPTIONS = [
  'Standard Cleaning',
  'Deep Cleaning',
  'Move-in / Move-out Cleaning',
] as const

export type CleaningOption = (typeof CLEANING_OPTIONS)[number]

export const PROPERTY_OPTIONS: Array<{ value: PropertyType; label: string }> = [
  { value: 'residential', label: 'Residential' },
  { value: 'office', label: 'Office' },
  { value: 'commercial', label: 'Commercial' },
]

export function propertyLabel(type: string | null | undefined): string {
  const value = (type ?? '').toLowerCase()
  if (value === 'office') return 'Office'
  if (value === 'commercial') return 'Commercial'
  if (value === 'business') return 'Business'
  if (value === 'residential') return 'Residential'
  return ''
}

export function normalizeCleaningType(value: string, fallback = ''): string {
  const text = (value || fallback).toLowerCase()
  if (text.includes('move')) return 'Move-in / Move-out Cleaning'
  if (text.includes('deep')) return 'Deep Cleaning'
  if (text.includes('standard') || text.includes('residen')) return 'Standard Cleaning'
  return value || fallback
}

export function normalizePropertyType(value: string, context = ''): '' | PropertyType {
  const text = `${value} ${context}`.toLowerCase()
  if (/(office|workplace)/.test(text)) return 'office'
  if (/(commercial|shop|store|warehouse|facility|business)/.test(text)) return 'commercial'
  if (/(resident|home|house|apartment|flat)/.test(text)) return 'residential'
  return ''
}
