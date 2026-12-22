import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import {
  ArrowDownToLine,
  Building2,
  CheckCircle2,
  CircleDollarSign,
  Clock3,
  FileSpreadsheet,
  KeyRound,
  Moon,
  RefreshCw,
  ShieldCheck,
  Sun,
  UserRound,
  XCircle,
} from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { adminEmail, businessName, currencyCode, supabase } from '../lib/supabase'
import { useCollection } from '../lib/useCollection'
import { RESIDENTIAL_PRICES, RESIDENTIAL_SIZES } from '../lib/pricing'
import { dateTimeLabel, money } from '../lib/format'
import { getTheme, applyTheme, type Theme } from '../lib/theme'
import { PageHeader } from '../components/PageHeader'

interface SheetCheck {
  title: string
  checkedAt: string
  tabs: Array<{ title: string; gid: string }>
  sourceTab: string
  range: string
  headers: string[]
  mappings: Array<{ label: string; header: string | null }>
  rowsSeen: number
  apiAccess: boolean
  apiAccessMessage: string
  destinationCounts: { clients: number; services: number; jobs: number }
  result?: { rowsSeen: number; rowsUpserted: number; clients: number; services: number; jobs: number }
}

interface SyncResponse extends SheetCheck {
  error?: string
}

interface SyncRun {
  id: string
  status: string
  ran_at: string
  clients_upserted: number
  rows_seen: number
  rows_upserted: number
  message: string | null
}

type SettingsSection = 'profile' | 'security' | 'sync' | 'pricing' | 'appearance'

const settingsSections: SettingsSection[] = ['profile', 'security', 'sync', 'pricing', 'appearance']

export function SettingsPage() {
  const { requestPasswordReset } = useAuth()
  const syncRuns = useCollection<SyncRun>('sync_runs', 'ran_at')
  const latestSync = syncRuns.items[0]
  const [searchParams] = useSearchParams()
  const requestedSection = searchParams.get('section')
  const section: SettingsSection = settingsSections.includes(requestedSection as SettingsSection)
    ? requestedSection as SettingsSection
    : 'sync'
  const [theme, setTheme] = useState<Theme>(getTheme)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [sending, setSending] = useState(false)
  const [syncBusy, setSyncBusy] = useState<'check' | 'sync' | ''>('')
  const [sheetCheck, setSheetCheck] = useState<SheetCheck | null>(null)

  const callSyncApi = async (method: 'GET' | 'POST') => {
    setSyncBusy(method === 'GET' ? 'check' : 'sync')
    setError('')
    setMessage('')
    try {
      const { data: { session } } = await supabase.auth.getSession()
      if (!session) throw new Error('Your session has expired. Sign in again and retry.')
      const response = await fetch('/api/form-sync', {
        method,
        headers: { Authorization: `Bearer ${session.access_token}` },
      })
      const result = await response.json().catch(() => null) as SyncResponse | null
      if (!result) throw new Error('The sync endpoint did not return a response. Check the Vercel server function deployment and retry.')
      if (!response.ok) throw new Error(result.error || 'The sheet request failed.')
      setSheetCheck(result)
      if (method === 'GET') {
        if (result.apiAccess) setMessage('Google Sheets access check completed.')
        else setError(result.apiAccessMessage || 'Google Sheets API access is unavailable.')
      } else {
        await syncRuns.refresh()
        window.dispatchEvent(new Event('google-sheet-synced'))
        const counts = result.result
        setMessage(counts
          ? `Sync complete: ${counts.rowsSeen} responses checked and ${counts.rowsUpserted} records updated across Clients, Services, and Jobs.`
          : 'Sheet sync completed.')
      }
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Unable to check the Google Form sheet.')
      if (method === 'GET') setSheetCheck(null)
    } finally {
      setSyncBusy('')
    }
  }

  const sendResetLink = async () => {
    setSending(true)
    setError('')
    setMessage('')
    try {
      await requestPasswordReset(adminEmail)
      setMessage('Password reset link sent to the administrator account.')
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Unable to send reset link.')
    } finally {
      setSending(false)
    }
  }

  const canSync = Boolean(sheetCheck && sheetCheck.rowsSeen > 0 && sheetCheck.mappings.some((mapping) => mapping.label === 'Client name' && mapping.header))

  return (
    <div className="page-stack">
      <PageHeader title="Settings" description="Manage your workspace, security, sheet sync, pricing, and appearance." />

      {message && <div className="alert alert-success"><CheckCircle2 size={17} /> {message}</div>}
      {error && <div className="alert alert-error"><XCircle size={17} /> {error}</div>}

      {section === 'profile' && (
        <section className="card settings-card settings-detail-card">
          <div className="card-header">
            <div><h3><Building2 size={18} /> Business profile</h3><p>Your workspace identity and regional defaults.</p></div>
          </div>
          <div className="profile-summary-grid">
            <div className="profile-summary-item"><span className="settings-profile-icon"><Building2 size={17} /></span><div><span>Business name</span><strong>{businessName}</strong></div></div>
            <div className="profile-summary-item"><span className="settings-profile-icon"><CircleDollarSign size={17} /></span><div><span>Currency</span><strong>{currencyCode} · Nigerian naira</strong></div></div>
            <div className="profile-summary-item"><span className="settings-profile-icon"><UserRound size={17} /></span><div><span>Workspace access</span><strong>Administrator only</strong></div></div>
          </div>
          <p className="settings-note">Business details and currency are controlled by the workspace configuration.</p>
        </section>
      )}

      {section === 'security' && (
        <section className="card settings-card settings-detail-card">
          <div className="card-header">
            <div><h3><ShieldCheck size={18} /> Account security</h3><p>Keep administrator access protected.</p></div>
          </div>
          <div className="security-note"><ShieldCheck size={18} /><p>Single administrator access is enforced by Supabase. This page does not display or prefill the account email.</p></div>
          <button className="button button-secondary" type="button" onClick={() => void sendResetLink()} disabled={sending}>
            <KeyRound size={16} /> {sending ? 'Sending…' : 'Send password reset link'}
          </button>
        </section>
      )}

      {section === 'sync' && (
        <section className="card sync-settings-card">
          <div className="card-header">
            <div>
              <h3><FileSpreadsheet size={18} /> Google Form responses</h3>
              <p>Check the source tab and column mapping before importing into the app.</p>
            </div>
            <span className="sync-schedule-chip"><RefreshCw size={14} /> Daily at 12:00 PM WAT</span>
          </div>
          <div className="sync-actions">
            <button className="button button-secondary" type="button" onClick={() => void callSyncApi('GET')} disabled={syncBusy !== ''}>
              <RefreshCw size={16} className={syncBusy === 'check' ? 'spin' : ''} />
              {syncBusy === 'check' ? 'Checking tabs...' : 'Check sheet and tabs'}
            </button>
            <button className="button button-primary" type="button" onClick={() => void callSyncApi('POST')} disabled={!canSync || syncBusy !== ''}>
              <ArrowDownToLine size={16} /> {syncBusy === 'sync' ? 'Syncing responses...' : 'Sync now'}
            </button>
          </div>
          <div className="sync-last-run">
            <Clock3 size={16} />
            <span>Last sync</span>
            <strong>{dateTimeLabel(latestSync?.ran_at)}</strong>
            {latestSync && <span className={`sync-run-state sync-run-${latestSync.status}`}>{latestSync.status}</span>}
          </div>
        </section>
      )}

      {section === 'pricing' && (
        <section className="card settings-card settings-detail-card">
          <div className="card-header">
            <div><h3><CircleDollarSign size={18} /> Residential fixed prices</h3><p>These rates fill the amount on residential jobs and services.</p></div>
          </div>
          <div className="pricing-table-wrap">
            <table className="pricing-table">
              <thead><tr><th>Property size</th><th>Standard</th><th>Deep</th><th>Move in/out</th></tr></thead>
              <tbody>
                {RESIDENTIAL_SIZES.map((size) => (
                  <tr key={size}>
                    <th>{size}</th>
                    <td>{money(RESIDENTIAL_PRICES['Standard Cleaning'][size])}</td>
                    <td>{money(RESIDENTIAL_PRICES['Deep Cleaning'][size])}</td>
                    <td>{money(RESIDENTIAL_PRICES['Move-in / Move-out Cleaning'][size])}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="settings-note">Office cleaning is custom quoted after the office size and number of rooms are assessed.</p>
        </section>
      )}

      {section === 'appearance' && (
        <section className="card settings-card settings-detail-card">
          <div className="card-header">
            <div><h3><Sun size={18} /> Appearance</h3><p>Choose a comfortable workspace theme. Your choice is saved in this browser.</p></div>
          </div>
          <div className="theme-picker" role="group" aria-label="Colour theme">
            <button className={`theme-option ${theme === 'light' ? 'theme-option-active' : ''}`} type="button" aria-pressed={theme === 'light'} onClick={() => { setTheme('light'); applyTheme('light') }}>
              <span className="theme-option-icon"><Sun size={18} /></span>
              <span><strong>Light</strong><small>Bright surfaces and dark text</small></span>
              {theme === 'light' && <CheckCircle2 size={17} />}
            </button>
            <button className={`theme-option ${theme === 'dark' ? 'theme-option-active' : ''}`} type="button" aria-pressed={theme === 'dark'} onClick={() => { setTheme('dark'); applyTheme('dark') }}>
              <span className="theme-option-icon"><Moon size={18} /></span>
              <span><strong>Dark</strong><small>Low light surfaces and soft text</small></span>
              {theme === 'dark' && <CheckCircle2 size={17} />}
            </button>
          </div>
        </section>
      )}
    </div>
  )
}
