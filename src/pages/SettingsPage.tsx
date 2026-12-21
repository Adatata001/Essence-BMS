import { useEffect, useRef, useState } from 'react'
import type { ChangeEvent } from 'react'
import {
  ArrowDownToLine,
  Building2,
  CheckCircle2,
  CircleDollarSign,
  Clock3,
  FileSpreadsheet,
  KeyRound,
  RefreshCw,
  ShieldCheck,
  Upload,
  XCircle,
} from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { adminEmail, businessName, currencyCode, supabase } from '../lib/supabase'
import { useCollection } from '../lib/useCollection'
import { applyFavicon, clearBrandLogo, getBrandLogo, saveBrandLogo } from '../lib/brand'
import { RESIDENTIAL_PRICES, RESIDENTIAL_SIZES } from '../lib/pricing'
import { dateTimeLabel, money } from '../lib/format'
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

export function SettingsPage() {
  const { requestPasswordReset } = useAuth()
  const syncRuns = useCollection<SyncRun>('sync_runs', 'ran_at')
  const latestSync = syncRuns.items[0]
  const fileInput = useRef<HTMLInputElement>(null)
  const [logo, setLogo] = useState(getBrandLogo)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [sending, setSending] = useState(false)
  const [syncBusy, setSyncBusy] = useState<'check' | 'sync' | ''>('')
  const [sheetCheck, setSheetCheck] = useState<SheetCheck | null>(null)

  useEffect(() => {
    applyFavicon()
    const updateLogo = () => setLogo(getBrandLogo())
    window.addEventListener('brand-logo-updated', updateLogo)
    return () => window.removeEventListener('brand-logo-updated', updateLogo)
  }, [])

  const uploadLogo = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    if (!file) return
    setError('')
    setMessage('')
    if (!file.type.startsWith('image/')) {
      setError('Choose an image file for your logo.')
      return
    }

    const reader = new FileReader()
    reader.onload = () => {
      const image = new Image()
      image.onload = () => {
        const canvas = document.createElement('canvas')
        canvas.width = 256
        canvas.height = 256
        const context = canvas.getContext('2d')
        if (!context) {
          setError('Unable to process this image.')
          return
        }
        const side = Math.min(image.width, image.height)
        context.drawImage(image, (image.width - side) / 2, (image.height - side) / 2, side, side, 0, 0, 256, 256)
        saveBrandLogo(canvas.toDataURL('image/png'))
        setMessage('Logo saved and applied across the app.')
      }
      image.src = String(reader.result)
    }
    reader.readAsDataURL(file)
  }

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
      if (!result) throw new Error('The sync endpoint did not return a response. Configure the Vercel server function and retry.')
      if (!response.ok) throw new Error(result.error || 'The sheet request failed.')
      setSheetCheck(result)
      if (method === 'POST') {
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
      <PageHeader title="Settings" description="Google Form sync, service pricing, account security, and branding." />

      {message && <div className="alert alert-success"><CheckCircle2 size={17} /> {message}</div>}
      {error && <div className="alert alert-error"><XCircle size={17} /> {error}</div>}

      <section className="card sync-settings-card">
        <div className="card-header">
          <div>
            <h3><FileSpreadsheet size={18} /> Google Form responses</h3>
            <p>Check the source tab and column mapping before importing into the app.</p>
          </div>
          <span className="sync-schedule-chip"><RefreshCw size={14} /> Daily schedule stays active</span>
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
        <p className="settings-note sync-credential-note">Private sheets need their Google service account shared as a Viewer. The website sync runs on server credentials configured in Vercel.</p>
        {sheetCheck ? (
          <div className="sync-inspection">
            <div className="sync-overview">
              <div><span>Spreadsheet</span><strong>{sheetCheck.title}</strong></div>
              <div><span>Source tab</span><strong>{sheetCheck.sourceTab}</strong></div>
              <div><span>Response rows</span><strong>{sheetCheck.rowsSeen}</strong></div>
              <div><span>Checked at</span><strong>{dateTimeLabel(sheetCheck.checkedAt)}</strong></div>
            </div>
            <div className="sync-destinations">
              <div><span>Clients</span><strong>{sheetCheck.destinationCounts.clients}</strong></div>
              <div><span>Services</span><strong>{sheetCheck.destinationCounts.services}</strong></div>
              <div><span>Jobs</span><strong>{sheetCheck.destinationCounts.jobs}</strong></div>
            </div>
            {sheetCheck.tabs.length > 0 ? (
              <div className="sync-tabs">
                <span>Available sheet tabs</span>
                {sheetCheck.tabs.map((tab) => (
                  <span className={`sync-tab ${tab.title === sheetCheck.sourceTab ? 'sync-tab-active' : ''}`} key={tab.gid || tab.title}>
                    {tab.title}{tab.title === sheetCheck.sourceTab ? ' - selected' : ''}
                  </span>
                ))}
              </div>
            ) : (
              <div className="alert alert-warning">The sheet is readable, but Google tab names are hidden without API access. The configured sheet tab was checked.</div>
            )}
            <div className="sync-mapping">
              <div className="sync-mapping-heading"><strong>Column mapping</strong><span>Unmatched fields stay blank or use safe defaults.</span></div>
              <div className="sync-mapping-grid">
                {sheetCheck.mappings.map((mapping) => (
                  <div key={mapping.label}>
                    <span>{mapping.label}</span>
                    <strong title={mapping.header || undefined} className={mapping.header ? 'mapping-found' : 'mapping-missing'}>{mapping.header || 'Not found'}</strong>
                  </div>
                ))}
              </div>
            </div>
            {!canSync && <div className="alert alert-warning">Add a name column and at least one response row before syncing.</div>}
          </div>
        ) : (
          <div className="settings-empty-note"><FileSpreadsheet size={17} /> Run a check to see the sheet tabs, detected columns, and number of records for each app section.</div>
        )}
      </section>

      <div className="settings-grid">
        <section className="card settings-card pricing-settings-card">
          <div className="card-header">
            <div>
              <h3><CircleDollarSign size={18} /> Residential fixed prices</h3>
              <p>These rates fill the amount on residential jobs and services.</p>
            </div>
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

        <div className="settings-side-stack">
          <section className="card settings-card">
            <div className="card-header">
              <div><h3><Building2 size={18} /> Business profile</h3><p>Workspace and account preferences.</p></div>
            </div>
            <div className="settings-profile-row"><span className="settings-profile-icon"><Building2 size={17} /></span><div><span>Business name</span><strong>{businessName}</strong></div></div>
            <div className="settings-profile-row"><span className="settings-profile-icon"><CircleDollarSign size={17} /></span><div><span>Currency</span><strong>{currencyCode} · Nigerian naira</strong></div></div>
            <div className="security-note"><ShieldCheck size={18} /><p>Single administrator access is enforced by Supabase. This page does not display or prefill the account email.</p></div>
            <button className="button button-secondary button-sm" type="button" onClick={() => void sendResetLink()} disabled={sending}>
              <KeyRound size={15} /> {sending ? 'Sending…' : 'Send password reset link'}
            </button>
          </section>

          <section className="card settings-card">
            <div className="card-header">
              <div><h3>Branding</h3><p>Update the logo shown across your workspace.</p></div>
            </div>
            <div className="logo-settings">
              <img src={logo} alt="Current business logo" />
              <div>
                <strong>Business logo</strong>
                <p>A square PNG or JPG works best.</p>
                <div className="button-group">
                  <button className="button button-secondary button-sm" type="button" onClick={() => fileInput.current?.click()}><Upload size={15} /> Upload logo</button>
                  <button className="button button-ghost button-sm" type="button" onClick={() => { clearBrandLogo(); setMessage('Default logo restored.') }}>Use default</button>
                </div>
                <input ref={fileInput} type="file" accept="image/*" hidden onChange={uploadLogo} />
              </div>
            </div>
          </section>
        </div>
      </div>
    </div>
  )
}
