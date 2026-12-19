import Papa from 'papaparse'
import type {
  JobStatus,
  SheetClient,
  SheetData,
  SheetResponse,
  SheetService,
} from './types'

const rawSheetUrl = import.meta.env.VITE_GOOGLE_SHEET_URL?.trim() ?? ''
const apiKey = import.meta.env.VITE_GOOGLE_API_KEY?.trim() ?? ''
const responsesRange =
  import.meta.env.VITE_GOOGLE_RESPONSES_RANGE?.trim() || 'Form Responses 1!A:Z'
const responsesGid = import.meta.env.VITE_GOOGLE_RESPONSES_GID?.trim() ?? ''

export const sheetConfigured = Boolean(rawSheetUrl)

function extractSpreadsheetId(url: string): string | null {
  const match = url.match(/\/spreadsheets\/d\/([^/?]+)/)
  return match?.[1] ?? null
}

function csvUrl(url: string, gid: string): string {
  try {
    const parsed = new URL(url)
    const id = extractSpreadsheetId(parsed.toString())

    if (id) {
      const exportUrl = new URL(`https://docs.google.com/spreadsheets/d/${id}/export`)
      exportUrl.searchParams.set('format', 'csv')
      exportUrl.searchParams.set('gid', gid || parsed.searchParams.get('gid') || '0')
      return exportUrl.toString()
    }

    if (parsed.pathname.includes('/gviz/tq')) {
      parsed.searchParams.set('tqx', 'out:csv')
      return parsed.toString()
    }

    if (parsed.pathname.includes('/pub') || parsed.pathname.endsWith('/export')) {
      parsed.searchParams.set('format', 'csv')
      return parsed.toString()
    }

    return parsed.toString()
  } catch {
    return url
  }
}

async function fetchRows(range: string, gid: string): Promise<string[][]> {
  const id = extractSpreadsheetId(rawSheetUrl)

  if (id && apiKey) {
    const endpoint = new URL(
      `https://sheets.googleapis.com/v4/spreadsheets/${id}/values/${encodeURIComponent(range)}`,
    )
    endpoint.searchParams.set('key', apiKey)
    const response = await fetch(endpoint.toString())
    if (!response.ok) throw new Error(`Google Sheets API returned ${response.status}`)
    const data = (await response.json()) as { values?: string[][] }
    return data.values ?? []
  }

  const response = await fetch(csvUrl(rawSheetUrl, gid))
  if (!response.ok) throw new Error(`Google Sheet returned ${response.status}`)
  const csv = await response.text()
  const parsed = Papa.parse<string[]>(csv, { skipEmptyLines: true })
  if (parsed.errors.length > 0) throw new Error(parsed.errors[0]?.message ?? 'Invalid CSV')
  return parsed.data
}

async function fetchResponseRows(): Promise<string[][]> {
  const ranges = [
    responsesRange,
    'Form Responses 1!A:Z',
    'Sheet1!A:Z',
    'Sheet 1!A:Z',
  ].filter((range, index, list) => list.indexOf(range) === index)

  if (extractSpreadsheetId(rawSheetUrl) && apiKey) {
    let lastError: unknown
    for (const range of ranges) {
      try {
        const rows = await fetchRows(range, responsesGid)
        if (rows.length >= 1) return rows
      } catch (error) {
        lastError = error
      }
    }
    throw lastError ?? new Error('No response sheet was found')
  }

  return fetchRows(responsesRange, responsesGid)
}

function recordsFromRows(rows: string[][]) {
  if (rows.length === 0) return { headers: [] as string[], records: [] as Array<Record<string, string>> }
  const headers = rows[0].map((cell) => String(cell ?? '').trim())
  const records = rows
    .slice(1)
    .filter((row) => row.some((cell) => String(cell ?? '').trim() !== ''))
    .map((row) =>
      Object.fromEntries(
        headers.map((header, index) => [header, String(row[index] ?? '').trim()]),
      ),
    )
  return { headers, records }
}

function normalize(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]/g, '')
}

function findValue(row: Record<string, string>, aliases: string[]): string {
  const keys = Object.keys(row)
  for (const alias of aliases) {
    const exact = keys.find((key) => normalize(key) === normalize(alias))
    if (exact) return row[exact]
  }
  for (const alias of aliases) {
    const partial = keys.find((key) => normalize(key).includes(normalize(alias)))
    if (partial) return row[partial]
  }
  return ''
}

function parseAmount(value: string): number {
  if (!value) return 0
  const cleaned = value.replace(/[^\d.,-]/g, '')
  if (!cleaned) return 0

  const lastComma = cleaned.lastIndexOf(',')
  const lastDot = cleaned.lastIndexOf('.')
  const normalized =
    lastComma > lastDot
      ? cleaned.replace(/\./g, '').replace(',', '.')
      : cleaned.replace(/,/g, '')

  const parsed = Number.parseFloat(normalized)
  return Number.isFinite(parsed) ? parsed : 0
}

function normalizeDate(value: string): string {
  if (!value) return ''
  const parsed = new Date(value)
  if (!Number.isNaN(parsed.getTime())) {
    const offset = parsed.getTimezoneOffset() * 60_000
    return new Date(parsed.getTime() - offset).toISOString().slice(0, 10)
  }
  return value.length >= 10 ? value.slice(0, 10) : value
}

function normalizeStatus(value: string): JobStatus {
  const text = value.toLowerCase()
  if (text.includes('reject') || text.includes('declin')) return 'rejected'
  if (text.includes('paid')) return 'paid'
  if (text.includes('complete')) return 'completed'
  return 'pending'
}

function normalizeCleaningType(value: string, fallback = ''): string {
  const text = (value || fallback).toLowerCase()
  if (text.includes('standard')) return 'Standard Cleaning'
  if (text.includes('deep')) return 'Deep Cleaning'
  if (text.includes('move')) return 'Move-out Cleaning'
  if (text.includes('business') || text.includes('commercial') || text.includes('office')) {
    return 'Business Cleaning'
  }
  if (text.includes('residen') || text.includes('home') || text.includes('house')) {
    return 'Residential Cleaning'
  }
  return value || fallback
}

function normalizePropertyType(value: string, cleaningType: string): string {
  const text = `${value} ${cleaningType}`.toLowerCase()
  if (/business|commercial|office|company/.test(text)) return 'Business'
  if (/residen|home|house|apartment/.test(text)) return 'Residential'
  return ''
}

function buildResponses(records: Array<Record<string, string>>): SheetResponse[] {
  return records.map((row, index) => {
    const rawCleaningType = findValue(row, [
      'cleaning type',
      'service type',
      'type of cleaning',
      'standard or residential cleaning',
      'package',
      'service category',
    ])
    const rawPropertyType = findValue(row, [
      'business or residential',
      'residential or business',
      'property type',
      'property',
      'home or office',
      'home/office',
    ])
    const cleaningType = normalizeCleaningType(rawCleaningType)
    const propertyType = normalizePropertyType(rawPropertyType, `${rawCleaningType} ${cleaningType}`)
    const serviceName =
      findValue(row, [
        'service rendered',
        'requested service',
        'service name',
        'cleaning service',
        'service',
      ]) || cleaningType || 'Cleaning Service'

    return {
      rowId: String(index + 2),
      date: normalizeDate(
        findValue(row, ['timestamp', 'submitted at', 'date submitted', 'date']),
      ),
      name: findValue(row, ['full name', 'client name', 'customer name', 'name']),
      phone: findValue(row, ['phone number', 'phone', 'mobile', 'whatsapp']),
      email: findValue(row, ['email address', 'email']),
      address: findValue(row, ['address', 'location', 'service address']),
      cleaningType,
      propertyType,
      serviceName,
      amount: parseAmount(
        findValue(row, ['amount', 'quote', 'price', 'cost', 'fee', 'total']),
      ),
      status: normalizeStatus(findValue(row, ['status', 'job status', 'request status'])),
      notes: findValue(row, [
        'additional information',
        'instructions',
        'message',
        'details',
        'notes',
      ]),
    }
  })
}

function buildClients(responses: SheetResponse[]): SheetClient[] {
  const clients = new Map<string, SheetClient>()
  responses.forEach((response) => {
    if (!response.name) return
    const identity = `${response.name.toLowerCase()}|${response.phone.toLowerCase()}`
    if (clients.has(identity)) return
    clients.set(identity, {
      name: response.name,
      phone: response.phone,
      email: response.email,
      address: response.address,
      cleaningType: response.cleaningType,
      propertyType: response.propertyType,
      notes: response.notes,
      rowId: response.rowId,
    })
  })
  return [...clients.values()]
}

function buildServices(responses: SheetResponse[]): SheetService[] {
  const services = new Map<string, SheetService>()
  responses.forEach((response) => {
    if (!response.serviceName) return
    const identity = response.serviceName.toLowerCase()
    const existing = services.get(identity)
    if (existing) {
      if (!existing.price && response.amount) existing.price = response.amount
      return
    }
    services.set(identity, {
      name: response.serviceName,
      price: response.amount,
      description: response.notes,
      duration: '',
      cleaningType: response.cleaningType,
      propertyType: response.propertyType,
      rowId: response.rowId,
    })
  })
  return [...services.values()]
}

export async function fetchSheetData(): Promise<SheetData> {
  if (!sheetConfigured) {
    return {
      clients: [],
      services: [],
      responses: [],
      headers: [],
      errors: { responses: 'Add VITE_GOOGLE_SHEET_URL to your .env file.' },
      loadedAt: null,
    }
  }

  try {
    const rows = await fetchResponseRows()
    const { headers, records } = recordsFromRows(rows)
    const responses = buildResponses(records)
    return {
      clients: buildClients(responses),
      services: buildServices(responses),
      responses,
      headers,
      errors: {},
      loadedAt: new Date().toISOString(),
    }
  } catch (error) {
    return {
      clients: [],
      services: [],
      responses: [],
      headers: [],
      errors: {
        responses: `Form response sheet: ${error instanceof Error ? error.message : String(error)}`,
      },
      loadedAt: new Date().toISOString(),
    }
  }
}
