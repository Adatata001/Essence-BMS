import { createClient } from '@supabase/supabase-js'
import { inspectGoogleSheet, syncRecords } from '../scripts/sync-google-sheet.mjs'

const adminEmail = (process.env.VITE_ADMIN_EMAIL || 'udehjudith714@gmail.com').toLowerCase()

export default async function handler(request, response) {
  if (request.method !== 'GET' && request.method !== 'POST') {
    response.setHeader('Allow', 'GET, POST')
    return response.status(405).json({ error: 'Use GET to check the sheet or POST to sync it.' })
  }

  const supabaseUrl = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!supabaseUrl || !serviceRoleKey) {
    return response.status(503).json({ error: 'Add SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY to the server environment.' })
  }

  const token = request.headers.authorization?.replace(/^Bearer\s+/i, '')
  if (!token) return response.status(401).json({ error: 'Sign in again to use sheet sync.' })

  const supabase = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
  const { data, error: authError } = await supabase.auth.getUser(token)
  if (authError || data.user?.email?.toLowerCase() !== adminEmail) {
    return response.status(403).json({ error: 'Only the configured administrator can use sheet sync.' })
  }

  try {
    const inspection = await inspectGoogleSheet()
    const summary = {
      title: inspection.title,
      checkedAt: new Date().toISOString(),
      tabs: inspection.tabs,
      sourceTab: inspection.sourceTab,
      range: inspection.range,
      apiAccess: inspection.apiAccess,
      apiAccessMessage: inspection.apiAccessMessage,
      headers: inspection.headers,
      mappings: inspection.mappings,
      rowsSeen: inspection.rowsSeen,
      destinationCounts: inspection.destinationCounts,
    }

    if (request.method === 'GET') return response.status(200).json(summary)

    const result = await syncRecords(inspection.records)
    return response.status(200).json({ ...summary, result })
  } catch (caught) {
    const message = caught instanceof Error ? caught.message : 'Google Form sync failed.'
    if (request.method === 'POST') {
      await supabase.from('sync_runs').insert({
        source: 'google_sheet',
        status: 'error',
        rows_seen: 0,
        rows_upserted: 0,
        message,
      })
    }
    return response.status(502).json({ error: message })
  }
}
