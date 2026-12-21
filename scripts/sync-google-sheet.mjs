import { createClient } from '@supabase/supabase-js'
import { google } from 'googleapis'
import { config } from 'dotenv'

config()

const supabaseUrl = process.env.SUPABASE_URL
const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY
const sheetUrl = process.env.GOOGLE_SHEET_URL
const apiKey = process.env.GOOGLE_API_KEY
const serviceAccountJson = process.env.GOOGLE_SERVICE_ACCOUNT_JSON?.trim() || ''
const range = process.env.GOOGLE_RESPONSES_RANGE?.trim() || 'Form Responses 1!A:Z'
const gid = process.env.GOOGLE_RESPONSES_GID?.trim() || ''

if (!supabaseUrl || !serviceRoleKey) {
  console.error('Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY')
  process.exit(1)
}
if (!sheetUrl) {
  console.error('Missing GOOGLE_SHEET_URL')
  process.exit(1)
}

const supabase = createClient(supabaseUrl, serviceRoleKey, {
  auth: { persistSession: false, autoRefreshToken: false },
})

function extractSpreadsheetId(url) {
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

async function fetchRows() {
  const id = extractSpreadsheetId(sheetUrl)

  if (id && (serviceAccountJson || apiKey)) {
    let auth = apiKey
    if (serviceAccountJson) {
      let credentials
      try {
        credentials = JSON.parse(serviceAccountJson)
      } catch {
        throw new Error('GOOGLE_SERVICE_ACCOUNT_JSON must contain valid service-account JSON.')
      }
      if (!credentials.client_email || !credentials.private_key) {
        throw new Error('GOOGLE_SERVICE_ACCOUNT_JSON must include client_email and private_key.')
      }
      auth = new google.auth.JWT({
        email: credentials.client_email,
        key: credentials.private_key,
        scopes: ['https://www.googleapis.com/auth/spreadsheets.readonly'],
      })
    }

    const sheets = google.sheets({ version: 'v4', auth })
    const ranges = [range, 'Form Responses 1!A:Z', 'Sheet1!A:Z'].filter(
      (value, index, list) => list.indexOf(value) === index,
    )
    let lastError
    for (const currentRange of ranges) {
      try {
        const response = await sheets.spreadsheets.values.get({
          spreadsheetId: id,
          range: currentRange,
        })
        const values = response.data.values ?? []
        if (values.length) return values
      } catch (error) {
        lastError = error
      }
    }
    if (lastError) {
      const message = lastError instanceof Error ? lastError.message : String(lastError)
      throw new Error(
        `Google Sheets API could not read the response sheet. Check spreadsheet sharing, the service-account email, and Google Sheets API access. ${message}`,
      )
    }
    throw new Error('No response sheet found')
  }

  const response = await fetch(csvUrl(sheetUrl, gid))
  if (!response.ok) throw new Error(`Sheet fetch failed with ${response.status}`)
  return parseCsv(await response.text())
}

function normalize(value) {
  return String(value ?? '').toLowerCase().replace(/[^a-z0-9]/g, '')
}

function findValue(row, aliases) {
  const keys = Object.keys(row)
  for (const alias of aliases) {
    const exact = keys.find((key) => normalize(key) === normalize(alias))
    if (exact) return String(row[exact] ?? '').trim()
  }
  for (const alias of aliases) {
    const partial = keys.find((key) => normalize(key).includes(normalize(alias)))
    if (partial) return String(row[partial] ?? '').trim()
  }
  return ''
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
  if (/(resident|home|house|apartment|flat)/.test(text)) return 'residential'
  return null
}

function key(value) {
  return normalize(value)
}

function mapRows(rows) {
  if (rows.length < 2) return []
  const headers = rows[0].map((cell) => String(cell ?? '').trim())
  return rows
    .slice(1)
    .filter((row) => row.some((cell) => String(cell ?? '').trim() !== ''))
    .map((row, index) => {
      const record = Object.fromEntries(headers.map((header, i) => [header, String(row[i] ?? '').trim()]))
      const rawCleaning = findValue(record, ['cleaning type', 'service type', 'type of cleaning', 'package'])
      const rawProperty = findValue(record, ['property type', 'space type', 'business or residential', 'residential or business', 'home or office'])
      const cleaningType = normalizeCleaningType(rawCleaning)
      const propertyType = normalizePropertyType(rawProperty, `${rawCleaning} ${cleaningType}`)
      const serviceName =
        findValue(record, ['service rendered', 'requested service', 'service name', 'cleaning service', 'service']) ||
        cleaningType ||
        'Cleaning Service'
      const name = findValue(record, ['full name', 'client name', 'customer name', 'name'])
      const phone = findValue(record, ['phone number', 'phone', 'mobile', 'whatsapp'])
      const rowId = String(index + 2)
      return {
        rowId,
        date: normalizeDate(findValue(record, ['timestamp', 'submitted at', 'date submitted', 'date'])),
        name,
        phone,
        email: findValue(record, ['email address', 'email']) || null,
        address: findValue(record, ['address', 'location', 'service address']) || null,
        cleaningType,
        propertyType,
        serviceName,
        amount: parseAmount(findValue(record, ['amount', 'quote', 'price', 'cost', 'fee', 'total'])),
        status: normalizeStatus(findValue(record, ['status', 'job status', 'request status'])),
        notes: findValue(record, ['additional information', 'instructions', 'message', 'details', 'notes']) || null,
      }
    })
    .filter((item) => item.name || item.serviceName)
}

async function upsertBy(sourceRows, table, matchFn, rowToPayload, idField = 'id') {
  const { data: existing, error } = await supabase.from(table).select('*')
  if (error) throw error
  const rows = existing ?? []
  let upserted = 0

  for (const row of sourceRows) {
    const payload = rowToPayload(row)
    const match = rows.find((candidate) => matchFn(candidate, row))
    if (match) {
      if (match.status && ['completed', 'rejected', 'paid'].includes(match.status) && table === 'jobs') {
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

async function main() {
  const rawRows = await fetchRows()
  const records = mapRows(rawRows)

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
    const serviceIdentity = `${key(record.serviceName)}|${key(record.cleaningType)}|${key(record.propertyType)}`
    if (record.serviceName && !seenServices.has(serviceIdentity)) {
      seenServices.add(serviceIdentity)
      serviceRows.push(record)
    }
  }

  let upserted = 0
  upserted += await upsertBy(
    clientRows,
    'clients',
    (candidate, row) =>
      candidate.google_row_id === row.rowId ||
      (key(candidate.full_name) === key(row.name) && key(candidate.phone) === key(row.phone)),
    (row) => ({
      full_name: row.name,
      phone: row.phone || null,
      email: row.email,
      address: row.address,
      cleaning_type: row.cleaningType || null,
      property_type: row.propertyType,
      source: 'sheet',
      google_row_id: row.rowId,
      notes: row.notes,
    }),
  )

  upserted += await upsertBy(
    serviceRows,
    'services',
    (candidate, row) =>
      candidate.google_row_id === row.rowId ||
      (key(candidate.name) === key(row.serviceName) && key(candidate.cleaning_type) === key(row.cleaningType)),
    (row) => ({
      name: row.serviceName,
      description: row.notes,
      price: row.amount,
      cleaning_type: row.cleaningType || null,
      property_type: row.propertyType,
      source: 'sheet',
      google_row_id: row.rowId,
    }),
  )

  upserted += await upsertBy(
    records,
    'jobs',
    (candidate, row) =>
      candidate.google_row_id === row.rowId ||
      (key(candidate.client_name) === key(row.name) &&
        key(candidate.service_name) === key(row.serviceName) &&
        String(candidate.job_date) === row.date),
    (row) => ({
      client_name: row.name || 'Form respondent',
      service_name: row.serviceName,
      amount: row.amount,
      job_date: row.date,
      status: row.status,
      cleaning_type: row.cleaningType || null,
      property_type: row.propertyType,
      notes: row.notes,
      google_row_id: row.rowId,
    }),
  )

  await supabase.from('sync_runs').insert({
    source: 'google_sheet',
    status: 'success',
    rows_seen: records.length,
    rows_upserted: upserted,
    message: `Synced ${records.length} form rows`,
  })

  console.log(`Sync complete: ${records.length} rows seen, ${upserted} rows upserted`)
}

main().catch(async (error) => {
  const message = error instanceof Error ? error.message : String(error)
  console.error(message)
  try {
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
