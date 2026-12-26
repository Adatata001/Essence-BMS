import { createClient } from '@supabase/supabase-js'
import { google } from 'googleapis'
import { config } from 'dotenv'
import { pathToFileURL } from 'node:url'

config()

const sheetUrl = process.env.GOOGLE_SHEET_URL
const apiKey = process.env.GOOGLE_API_KEY
const serviceAccountJson = (
  process.env.GOOGLE_SERVICE_ACCOUNT_JSON ||
  process.env.GOOGLE_ACCOUNT_SERVICE_JSON ||
  ''
).trim()
const serviceAccountJsonBase64 = process.env.GOOGLE_SERVICE_ACCOUNT_JSON_BASE64?.trim() || ''
const range = process.env.GOOGLE_RESPONSES_RANGE?.trim() || 'Form Responses 1!A:Z'
const gid = process.env.GOOGLE_RESPONSES_GID?.trim() || ''

export function extractSpreadsheetId(url) {
  const match = url.match(/\/spreadsheets\/d\/([^/?]+)/)
  return match?.[1] ?? null
}

function csvUrl(url, gidValue) {
  const parsed = new URL(url)
  const id = extractSpreadsheetId(parsed.toString())
  if (id) {
    const exportUrl = new URL(`https://docs.google.com/spreadsheets/d/${id}/export`)
    exportUrl.searchParams.set('format', 'csv')
    exportUrl.searchParams.set('gid', gidValue || parsed.searchParams.get('gid') || '0')
    return exportUrl.toString()
  }
  if (parsed.pathname.includes('/gviz/tq')) {
    parsed.searchParams.set('tqx', 'out:csv')
    return parsed.toString()
  }
  return parsed.toString()
}

function qualifiedRange(value, fallbackTab) {
  const bang = value.indexOf('!')
  const rawTab = bang >= 0 ? value.slice(0, bang) : fallbackTab
  const cells = bang >= 0 ? value.slice(bang + 1) : value
  const quotedTab = rawTab.startsWith("'")
    ? rawTab
    : `'${rawTab.replace(/'/g, "''")}'`
  return `${quotedTab}!${cells}`
}

function serviceAccountCredentials() {
  if (!serviceAccountJson && !serviceAccountJsonBase64) return null
  const raw = serviceAccountJsonBase64
    ? Buffer.from(serviceAccountJsonBase64, 'base64').toString('utf8')
    : serviceAccountJson
  let credentials
  try {
    credentials = JSON.parse(raw)
    if (typeof credentials === 'string') credentials = JSON.parse(credentials)
  } catch {
    throw new Error('GOOGLE_SERVICE_ACCOUNT_JSON must contain valid service-account JSON. You can also use GOOGLE_SERVICE_ACCOUNT_JSON_BASE64.')
  }
  if (!credentials?.client_email || !credentials?.private_key) {
    throw new Error('The Google service-account JSON must include client_email and private_key.')
  }
  return {
    ...credentials,
    private_key: String(credentials.private_key).replace(/\\n/g, '\n').replace(/\r\n/g, '\n'),
  }
}

function googleApiError(error) {
  const status = typeof error === 'object' && error !== null && 'status' in error ? error.status : undefined
  const responseMessage = typeof error === 'object' && error !== null && 'response' in error
    ? error.response?.data?.error?.message
    : ''
  const detail = typeof responseMessage === 'string' && responseMessage.trim()
    ? responseMessage.trim()
    : error instanceof Error && error.message
      ? error.message
      : 'Google Sheets could not read the workbook.'
  return { status, detail }
}

function parseCsv(text) {
  const rows = []
  let row = []
  let cell = ''
  let inQuotes = false
  for (let i = 0; i < text.length; i += 1) {
    const char = text[i]
    const next = text[i + 1]
    if (char === '"' && inQuotes && next === '"') {
      cell += '"'
      i += 1
    } else if (char === '"') {
      inQuotes = !inQuotes
    } else if (char === ',' && !inQuotes) {
      row.push(cell)
      cell = ''
    } else if ((char === '\n' || char === '\r') && !inQuotes) {
      if (char === '\r' && next === '\n') i += 1
      row.push(cell)
      cell = ''
      if (row.some((value) => value.trim() !== '')) rows.push(row)
      row = []
    } else {
      cell += char
    }
  }
  if (cell !== '' || row.length) {
    row.push(cell)
    if (row.some((value) => value.trim() !== '')) rows.push(row)
  }
  return rows
}

async function fetchSheet() {
  if (!sheetUrl) throw new Error('GOOGLE_SHEET_URL is not configured on the server.')
  const id = extractSpreadsheetId(sheetUrl)
  let apiReadError = ''
  const credentials = serviceAccountCredentials()

  if (!credentials && !apiKey) {
    apiReadError = 'Google Sheets API credentials are not configured on the website server. GitHub Actions credentials are separate; add GOOGLE_API_KEY for a public sheet or GOOGLE_SERVICE_ACCOUNT_JSON for a private sheet to Vercel.'
  }

  if (id && (credentials || apiKey)) {
    let auth = apiKey
    if (credentials) {
      auth = new google.auth.JWT({
        email: credentials.client_email,
        key: credentials.private_key,
        scopes: ['https://www.googleapis.com/auth/spreadsheets.readonly'],
      })
    }

    try {
      const sheets = google.sheets({ version: 'v4', auth })
      const metadata = await sheets.spreadsheets.get({
        spreadsheetId: id,
        fields: 'properties.title,sheets.properties(sheetId,title,index)',
      })
      const tabs = (metadata.data.sheets ?? []).map((sheet) => ({
        title: sheet.properties?.title ?? 'Untitled tab',
        gid: String(sheet.properties?.sheetId ?? ''),
      }))
      const requestedTab = range.includes('!') ? range.slice(0, range.indexOf('!')).replace(/^'|'$/g, '') : ''
      const selectedTab = tabs.find((tab) => tab.title === requestedTab) ??
        tabs.find((tab) => /^form responses?/i.test(tab.title)) ?? tabs[0]
      const ranges = [
        qualifiedRange(range, selectedTab?.title ?? 'Form Responses 1'),
        ...tabs.map((tab) => qualifiedRange('A:Z', tab.title)),
      ].filter((value, index, list) => list.indexOf(value) === index)
      let lastError
      for (const currentRange of ranges) {
        try {
          const response = await sheets.spreadsheets.values.get({
            spreadsheetId: id,
            range: currentRange,
          })
          const values = response.data.values ?? []
          if (values.length) return {
            values,
            title: metadata.data.properties?.title ?? 'Google Form responses',
            tabs,
            range: currentRange,
            sourceTab: currentRange.split('!')[0].replace(/^'|'$/g, ''),
            apiAccess: true,
            apiAccessMessage: '',
          }
        } catch (error) {
          lastError = error
        }
      }
      if (lastError) throw lastError
      throw new Error('No response rows were found in the configured sheet tab.')
    } catch (error) {
      const { status, detail } = googleApiError(error)
      if (credentials) {
        throw new Error(`Google Sheets API access failed${status ? ` (HTTP ${status})` : ''}: ${detail} Share the spreadsheet with ${credentials.client_email} as a Viewer and confirm the Google Sheets API is enabled.`)
      }
      apiReadError = status ? `Google Sheets API returned HTTP ${status}: ${detail}` : `Google Sheets API could not read the workbook: ${detail}`
    }
  }

  const response = await fetch(csvUrl(sheetUrl, gid))
  if (!response.ok) {
    const csvError = `The configured public CSV tab returned HTTP ${response.status}.`
    throw new Error(apiReadError
      ? `${apiReadError} ${csvError} For a private spreadsheet, share it with a Google service account and configure GOOGLE_SERVICE_ACCOUNT_JSON.`
      : csvError)
  }
  const csvText = await response.text()
  if (/<(?:!doctype\s+html|html|head|body)\b/i.test(csvText.slice(0, 500))) {
    throw new Error(apiReadError
      ? `${apiReadError} The spreadsheet's public CSV export returned a Google sign-in page. Share it with the configured service account as a Viewer.`
      : 'The spreadsheet returned a Google sign-in page instead of CSV. Share it publicly or configure GOOGLE_SERVICE_ACCOUNT_JSON for website sync.')
  }
  return {
    values: parseCsv(csvText),
    title: 'Google Form responses',
    tabs: [],
    range: `gid ${gid || '0'}`,
    sourceTab: `gid ${gid || '0'}`,
    apiAccess: false,
    apiAccessMessage: apiReadError || 'The website used public CSV access. Google Sheets API credentials are needed to list tabs.',
  }
}

function normalize(value) {
  return String(value ?? '').toLowerCase().replace(/[^a-z0-9]/g, '')
}

function findValue(row, aliases) {
  const keys = Object.keys(row)
  for (const alias of aliases) {
    const exact = keys.find((key) => normalize(key) === normalize(alias) && String(row[key] ?? '').trim())
    if (exact) return String(row[exact] ?? '').trim()
  }
  for (const alias of aliases) {
    const partial = keys.find((key) => normalize(key).includes(normalize(alias)) && String(row[key] ?? '').trim())
    if (partial) return String(row[partial] ?? '').trim()
  }
  return ''
}

const serviceDateAliases = [
  'date for the service to be rendered',
  'date for service to be rendered',
  'date the service will be rendered',
  'date the service was rendered',
  'date you would like the service',
  'date you would like to be serviced',
  'date you want the service',
  'preferred service date',
  'scheduled service date',
  'service date',
  'date of service',
  'service rendered date',
  'date service rendered',
  'date cleaning was done',
  'date cleaning will be done',
  'cleaning date',
  'date to be serviced',
  'service appointment date',
  'appointment date',
  'scheduled date',
  'preferred date',
  'job date',
]

function findServiceDate(row) {
  const serviceDate = findValue(row, serviceDateAliases)
  if (serviceDate) return serviceDate
  const exactDateHeader = Object.keys(row).find((header) =>
    normalize(header) === 'date' && String(row[header] ?? '').trim(),
  )
  return exactDateHeader ? String(row[exactDateHeader]).trim() : ''
}

function parseAmount(value) {
  if (!value) return 0
  const cleaned = String(value).replace(/[^\d.,-]/g, '')
  if (!cleaned) return 0
  const lastComma = cleaned.lastIndexOf(',')
  const lastDot = cleaned.lastIndexOf('.')
  const normalized =
    lastComma > lastDot ? cleaned.replace(/\./g, '').replace(',', '.') : cleaned.replace(/,/g, '')
  const parsed = Number.parseFloat(normalized)
  return Number.isFinite(parsed) ? parsed : 0
}

function normalizeDate(value) {
  if (!value) return new Date().toISOString().slice(0, 10)
  const parsed = new Date(value)
  if (!Number.isNaN(parsed.getTime())) return parsed.toISOString().slice(0, 10)
  return String(value).slice(0, 10)
}

function normalizeStatus(value) {
  const text = String(value ?? '').toLowerCase()
  if (text.includes('reject') || text.includes('declin')) return 'rejected'
  if (text.includes('paid')) return 'paid'
  if (text.includes('complete')) return 'completed'
  return 'pending'
}

function normalizeCleaningType(value, fallback = '') {
  const text = `${value} ${fallback}`.toLowerCase()
  if (text.includes('move')) return 'Move-in / Move-out Cleaning'
  if (text.includes('deep')) return 'Deep Cleaning'
  if (text.includes('standard') || text.includes('residen')) return 'Standard Cleaning'
  return value || fallback
}

function normalizePropertyType(value, context = '') {
  const text = `${value} ${context}`.toLowerCase()
  if (/(office|workplace)/.test(text)) return 'office'
  if (/(commercial|shop|store|warehouse|facility|business)/.test(text)) return 'commercial'
  if (/(resident|residence|home|house|apartment|flat)/.test(text)) return 'residential'
  return null
}

function normalizePropertySize(value) {
  const text = String(value ?? '').toLowerCase().replace(/\s+/g, ' ').trim()
  if (text.includes('self') || text.includes('studio') || text.includes('bachelor')) return 'Self-contain / Studio'
  if (text.includes('single') || text.includes('one room') || text === 'room') return 'Single room'
  const bedroomWords = { one: '1', two: '2', three: '3', four: '4', five: '5', six: '6' }
  const bedrooms = text.match(/([1-6])\s*[- ]?bed(?:room)?s?\b/) ??
    text.match(/\b(one|two|three|four|five|six)\s*[- ]?bed(?:room)?s?\b/)
  const count = bedrooms?.[1] ?? (/^[1-6]$/.test(text) ? text : '')
  return count ? `${bedroomWords[count] ?? count}-bedroom flat` : ''
}

const defaultFixedPrices = {
  'Deep Cleaning': [35000, 40000, 50000, 80000, 120000, 150000, 180000, 210000],
  'Standard Cleaning': [15000, 20000, 30000, 60000, 90000, 120000, 150000, 180000],
  'Move-in / Move-out Cleaning': [40000, 45000, 55000, 85000, 125000, 155000, 185000, 215000],
}
const residentialSizes = ['Single room', 'Self-contain / Studio', '1-bedroom flat', '2-bedroom flat', '3-bedroom flat', '4-bedroom flat', '5-bedroom flat', '6-bedroom flat']

function fixedResidentialPrice(cleaningType, propertySize, prices = defaultFixedPrices) {
  const sizeIndex = residentialSizes.indexOf(propertySize)
  const configured = prices?.[cleaningType]
  return sizeIndex < 0 ? 0 : Number(configured?.[sizeIndex] ?? configured?.[propertySize]) || 0
}

async function loadResidentialPrices() {
  const supabaseUrl = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!supabaseUrl || !serviceRoleKey) return defaultFixedPrices

  const supabase = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
  const { data, error } = await supabase
    .from('business_settings')
    .select('residential_prices')
    .eq('id', 'default')
    .maybeSingle()
  if (error) throw new Error(`Could not load saved residential prices: ${error.message}`)
  if (!data?.residential_prices) return defaultFixedPrices

  return Object.fromEntries(Object.entries(defaultFixedPrices).map(([cleaningType, defaults]) => [
    cleaningType,
    residentialSizes.map((size, index) => {
      const amount = Number(data.residential_prices?.[cleaningType]?.[size])
      return Number.isFinite(amount) && amount >= 0 ? amount : defaults[index]
    }),
  ]))
}

function key(value) {
  return normalize(value)
}

export function mapRows(rows, prices = defaultFixedPrices) {
  if (rows.length < 2) return []
  const headers = rows[0].map((cell) => String(cell ?? '').trim())
  return rows
    .slice(1)
    .filter((row) => row.some((cell) => String(cell ?? '').trim() !== ''))
    .map((row, index) => {
      const record = Object.fromEntries(headers.map((header, i) => [header, String(row[i] ?? '').trim()]))
      const rawCleaning = findValue(record, ['service required', 'cleaning type', 'service type', 'type of cleaning', 'cleaning package', 'package'])
      const rawProperty = findValue(record, [
        'is this booking for a residence or a business', 'residence or business',
        'business or residential', 'residential or business', 'home or office', 'property type', 'space type',
      ])
      const rawSize = findValue(record, [
        'property size', 'home size', 'house size', 'type of apartment', 'type of business',
        'business size', 'number of rooms', 'room type', 'number of bedrooms', 'bedroom count',
      ]) || rawProperty
      const cleaningType = normalizeCleaningType(rawCleaning)
      const propertyType = normalizePropertyType(rawProperty, `${rawCleaning} ${cleaningType}`)
      const propertySize = propertyType === 'residential' ? normalizePropertySize(rawSize) : ''
      const serviceName = cleaningType ||
        findValue(record, ['service required', 'service rendered', 'requested service', 'service name', 'cleaning service']) ||
        'Cleaning Service'
      const name = findValue(record, ['full name', 'client name', 'customer name', 'name'])
      const phone = findValue(record, ['phone number', 'phone', 'mobile', 'whatsapp'])
      const rowId = String(index + 2)
      const quotedAmount = parseAmount(findValue(record, ['amount', 'quote', 'price', 'cost', 'fee', 'total']))
      const fixedAmount = fixedResidentialPrice(cleaningType, propertySize, prices)
      const baseAmount = fixedAmount || quotedAmount
      const percentField = findValue(record, ['discount percent', 'discount percentage'])
      const discountField = percentField || findValue(record, ['discount amount', 'discount given', 'discount'])
      const percentColumn = Object.keys(record).some((header) => normalize(header).includes('discount') && /%|percent/i.test(header))
      const isPercent = Boolean(percentField) || percentColumn || /%|percent/i.test(String(discountField))
      const discountType = !discountField ? 'none' : isPercent ? 'percent' : 'fixed'
      const discountValue = discountType === 'none' ? 0 : parseAmount(discountField)
      const requestedDiscount = discountType === 'percent' ? baseAmount * Math.min(discountValue, 100) / 100 : discountValue
      const discountAmount = Math.min(baseAmount, Math.round(requestedDiscount * 100) / 100)
      const additionalServices = findValue(record, ['any additional services', 'additional service', 'extra service'])
      const otherDetails = findValue(record, ['instructions', 'message', 'details', 'business size', 'notes'])
      const notes = [additionalServices, otherDetails].filter(Boolean).join(' | ') || null
      return {
        rowId,
        date: normalizeDate(findServiceDate(record)),
        name,
        phone,
        email: findValue(record, ['email address', 'email']) || null,
        address: findValue(record, ['address', 'location', 'service address']) || null,
        cleaningType,
        propertyType,
        propertySize,
        serviceName,
        baseAmount,
        discountType,
        discountValue,
        discountAmount,
        amount: Math.max(0, baseAmount - discountAmount),
        status: normalizeStatus(findValue(record, ['status', 'job status', 'request status'])),
        notes,
      }
    })
    .filter((item) => item.name || item.serviceName)
}

async function upsertBy(supabase, sourceRows, table, matchFn, rowToPayload, idField = 'id', preserveMatch = () => false) {
  const { data: existing, error } = await supabase.from(table).select('*')
  if (error) throw error
  const rows = existing ?? []
  let upserted = 0

  for (const row of sourceRows) {
    const match = rows.find((candidate) => matchFn(candidate, row))
    const payload = rowToPayload(row, match)
    if (match) {
      if (preserveMatch(match)) {
        const safeUpdates = {}
        if (table === 'jobs') {
          if (match.job_date !== payload.job_date) safeUpdates.job_date = payload.job_date
          if (!match.service_id && payload.service_id) safeUpdates.service_id = payload.service_id
        }
        if (Object.keys(safeUpdates).length) {
          const { error: linkError } = await supabase.from(table).update(safeUpdates).eq(idField, match[idField])
          if (linkError) throw linkError
          Object.assign(match, safeUpdates)
          upserted += 1
        }
        continue
      }
      const { error: updateError } = await supabase.from(table).update(payload).eq(idField, match[idField])
      if (updateError) throw updateError
      Object.assign(match, payload)
      upserted += 1
    } else {
      const { data: inserted, error: insertError } = await supabase.from(table).insert(payload).select('*').single()
      if (insertError) throw insertError
      rows.push(inserted)
      upserted += 1
    }
  }
  return upserted
}

export async function inspectGoogleSheet() {
  const sheet = await fetchSheet()
  const residentialPrices = await loadResidentialPrices()
  const headers = (sheet.values[0] ?? []).map((cell) => String(cell ?? '').trim())
  const records = mapRows(sheet.values, residentialPrices)
  const mappings = [
    ['Client name', ['full name', 'client name', 'customer name', 'name']],
    ['Phone', ['phone number', 'phone', 'mobile', 'whatsapp']],
    ['Address', ['address', 'location', 'service address']],
    ['Cleaning type', ['service required', 'cleaning type', 'service type', 'type of cleaning', 'cleaning package', 'package']],
    ['Property type', ['is this booking for a residence or a business', 'residence or business', 'business or residential', 'residential or business', 'home or office', 'property type', 'space type']],
    ['Property size', ['property size', 'home size', 'house size', 'type of apartment', 'type of business', 'business size', 'number of rooms', 'room type', 'number of bedrooms', 'bedroom count']],
    ['Service', ['service required', 'service rendered', 'requested service', 'service name', 'cleaning service']],
    ['Amount', ['amount', 'quote', 'price', 'cost', 'fee', 'total']],
    ['Discount', ['discount percent', 'discount percentage', 'discount amount', 'discount given', 'discount']],
    ['Date', [...serviceDateAliases, 'date']],
    ['Email', ['email address', 'email']],
    ['Notes', ['any additional services', 'additional information', 'instructions', 'message', 'business size', 'details', 'notes']],
  ].map(([label, aliases]) => {
    const normalizedHeaders = headers.map((header) => [header, key(header)])
    const matchedHeaders = aliases.flatMap((alias) => {
      const normalizedAlias = key(alias)
      return normalizedHeaders
        .filter(([header, normalized]) =>
          (normalized === normalizedAlias || normalized.includes(normalizedAlias)) &&
          !(label === 'Address' && key(header).includes('email')) &&
          !(label === 'Date' && /(timestamp|submitted|submission)/.test(key(header))),
        )
        .map(([header]) => header)
    })
    const header = [...new Set(matchedHeaders)].join(' / ')
    return { label, header: header || null }
  })
  const seenClients = new Set(records.filter((row) => row.name).map((row) => `${key(row.name)}|${key(row.phone)}`))
  const seenServices = new Set(records.map((row) => `${key(row.name)}|${key(row.phone)}|${key(row.serviceName)}|${key(row.cleaningType)}|${key(row.propertyType)}|${key(row.propertySize)}`))
  return {
    title: sheet.title,
    tabs: sheet.tabs,
    sourceTab: sheet.sourceTab,
    range: sheet.range,
    headers,
    mappings,
    apiAccess: sheet.apiAccess,
    apiAccessMessage: sheet.apiAccessMessage,
    rowsSeen: records.length,
    destinationCounts: { clients: seenClients.size, services: seenServices.size, jobs: records.length },
    records,
  }
}

export async function syncRecords(records) {
  const supabaseUrl = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!supabaseUrl || !serviceRoleKey) throw new Error('Supabase server credentials are not configured.')
  const supabase = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
  const clientRows = []
  const serviceRows = []
  const seenClients = new Set()
  const seenServices = new Set()

  for (const record of records) {
    const clientIdentity = `${key(record.name)}|${key(record.phone)}`
    if (record.name && !seenClients.has(clientIdentity)) {
      seenClients.add(clientIdentity)
      clientRows.push(record)
    }
    const serviceIdentity = `${key(record.name)}|${key(record.phone)}|${key(record.serviceName)}|${key(record.cleaningType)}|${key(record.propertyType)}|${key(record.propertySize)}`
    if (record.serviceName && !seenServices.has(serviceIdentity)) {
      seenServices.add(serviceIdentity)
      serviceRows.push(record)
    }
  }

  let upserted = 0
  upserted += await upsertBy(supabase,
    clientRows,
    'clients',
    (candidate, row) =>
      candidate.google_row_id === row.rowId ||
      (key(candidate.full_name) === key(row.name) && key(candidate.phone) === key(row.phone)),
    (row, match) => ({
      full_name: row.name,
      phone: row.phone || null,
      email: row.email,
      address: row.address,
      cleaning_type: row.cleaningType || null,
      property_type: row.propertyType,
      property_size: row.propertySize || null,
      source: 'sheet',
      google_row_id: row.rowId,
      notes: row.notes,
      client_date: match?.client_date || row.date,
    }),
  )

  const { data: syncedClients, error: clientLookupError } = await supabase
    .from('clients')
    .select('id,full_name,phone,google_row_id')
  if (clientLookupError) throw clientLookupError
  const findClientId = (row) => syncedClients?.find((client) =>
    key(client.full_name) === key(row.name) && key(client.phone) === key(row.phone),
  )?.id ?? null

  upserted += await upsertBy(supabase,
    serviceRows,
    'services',
    (candidate, row) =>
      candidate.google_row_id === row.rowId ||
      (key(candidate.name) === key(row.serviceName) &&
        key(candidate.cleaning_type) === key(row.cleaningType) &&
        key(candidate.property_type) === key(row.propertyType) &&
        key(candidate.property_size) === key(row.propertySize) &&
        candidate.client_id === findClientId(row)),
    (row) => ({
      client_id: findClientId(row),
      name: row.serviceName,
      description: row.notes,
      price: row.baseAmount,
      cleaning_type: row.cleaningType || null,
      property_type: row.propertyType,
      property_size: row.propertySize || null,
      service_date: row.date,
      source: 'sheet',
      google_row_id: row.rowId,
    }),
  )

  const { data: syncedServices, error: serviceLookupError } = await supabase
    .from('services')
    .select('id,name,client_id,cleaning_type,property_type,property_size,google_row_id')
  if (serviceLookupError) throw serviceLookupError
  const findServiceId = (row) => syncedServices?.find((service) =>
    service.google_row_id === row.rowId ||
    (key(service.name) === key(row.serviceName) &&
      key(service.cleaning_type) === key(row.cleaningType) &&
      key(service.property_type) === key(row.propertyType) &&
      key(service.property_size) === key(row.propertySize) &&
      service.client_id === findClientId(row)),
  )?.id ?? null

  const { data: jobsWithPayments, error: paymentLookupError } = await supabase
    .from('job_payments')
    .select('job_id')
  if (paymentLookupError) throw paymentLookupError
  const jobIdsWithPayments = new Set((jobsWithPayments ?? []).map((payment) => payment.job_id))

  upserted += await upsertBy(supabase,
    records,
    'jobs',
    (candidate, row) =>
      candidate.google_row_id === row.rowId ||
      (candidate.client_id === findClientId(row) && key(candidate.client_name) === key(row.name) &&
        key(candidate.service_name) === key(row.serviceName) &&
        String(candidate.job_date) === row.date),
    (row) => ({
      client_id: findClientId(row),
      client_name: row.name || 'Form respondent',
      service_id: findServiceId(row),
      service_name: row.serviceName,
      base_amount: row.baseAmount,
      discount_type: row.discountType,
      discount_value: row.discountValue,
      discount_amount: row.discountAmount,
      amount: row.amount,
      job_date: row.date,
      status: row.status,
      cleaning_type: row.cleaningType || null,
      property_type: row.propertyType,
      property_size: row.propertySize || null,
      notes: row.notes,
      google_row_id: row.rowId,
    }),
    'id',
    (match) =>
      ['completed', 'rejected', 'paid'].includes(match.status) || jobIdsWithPayments.has(match.id),
  )

  const { error } = await supabase.from('sync_runs').insert({
    source: 'google_sheet',
    status: 'success',
    rows_seen: records.length,
    rows_upserted: upserted,
    clients_upserted: clientRows.length,
    message: `Synced ${records.length} form rows`,
  })
  if (error) throw error

  return { rowsSeen: records.length, rowsUpserted: upserted, clients: clientRows.length, services: serviceRows.length, jobs: records.length }
}

async function main() {
  if (!(process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL) || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
    throw new Error('Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY')
  }
  const inspection = await inspectGoogleSheet()
  const result = await syncRecords(inspection.records)
  console.log(`Sync complete: ${result.rowsSeen} rows seen, ${result.rowsUpserted} rows upserted`)
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch(async (error) => {
  const message = error instanceof Error ? error.message : String(error)
  console.error(message)
  try {
    const supabaseUrl = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL
    const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY
    if (!supabaseUrl || !serviceRoleKey) throw new Error('No server credentials')
    const supabase = createClient(supabaseUrl, serviceRoleKey, { auth: { persistSession: false, autoRefreshToken: false } })
    await supabase.from('sync_runs').insert({
      source: 'google_sheet',
      status: 'error',
      rows_seen: 0,
      rows_upserted: 0,
      message,
    })
  } catch {
    // ignore secondary logging failure
  }
  process.exit(1)
  })
}
