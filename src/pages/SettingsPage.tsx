import { useEffect, useRef, useState } from 'react'
import type { ChangeEvent } from 'react'
import { Link } from 'react-router-dom'
import { CheckCircle2, KeyRound, RefreshCw, ShieldCheck, Upload, XCircle } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { useSheets } from '../context/SheetContext'
import { adminEmail, businessName, currencyCode, supabaseConfigured } from '../lib/supabase'
import { sheetConfigured } from '../lib/sheets'
import { applyFavicon, clearBrandLogo, getBrandLogo, saveBrandLogo } from '../lib/brand'
import { PageHeader } from '../components/PageHeader'
import { dateLabel } from '../lib/format'

export function SettingsPage() {
  const { requestPasswordReset } = useAuth()
  const sheets = useSheets()
  const fileInput = useRef<HTMLInputElement>(null)
  const [logo, setLogo] = useState(getBrandLogo)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [sending, setSending] = useState(false)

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
        context.drawImage(
          image,
          (image.width - side) / 2,
          (image.height - side) / 2,
          side,
          side,
          0,
          0,
          256,
          256,
        )
        const dataUrl = canvas.toDataURL('image/png')
        saveBrandLogo(dataUrl)
        setMessage('Logo saved and applied as the app favicon.')
      }
      image.src = String(reader.result)
    }
    reader.readAsDataURL(file)
  }

  const sendResetLink = async () => {
    setSending(true)
    setError('')
    setMessage('')
    try {
      await requestPasswordReset(adminEmail)
      setMessage(`Password reset link sent to ${adminEmail}.`)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Unable to send reset link.')
    } finally {
      setSending(false)
    }
  }

  return (
    <div className="page-stack">
      <PageHeader
        title="Settings"
        description="Branding, spreadsheet connection and account security."
      />

      {message && <div className="alert alert-success"><CheckCircle2 size={17} /> {message}</div>}
      {error && <div className="alert alert-error"><XCircle size={17} /> {error}</div>}

      <div className="settings-grid">
        <section className="card settings-card">
          <div className="card-header">
            <div>
              <h3>Branding</h3>
              <p>Your logo is used in the sidebar, sign-in page and favicon.</p>
            </div>
          </div>
          <div className="logo-settings">
            <img src={logo} alt="Current brand logo" />
            <div>
              <strong>ESSENCE CLEANING SERVICES</strong>
              <p>Upload a square PNG or JPG for the best result.</p>
              <div className="button-group">
                <button className="button button-secondary button-sm" type="button" onClick={() => fileInput.current?.click()}>
                  <Upload size={15} /> Upload logo
                </button>
                <button className="button button-ghost button-sm" type="button" onClick={() => { clearBrandLogo(); setMessage('Default logo restored.') }}>
                  Use default
                </button>
              </div>
              <input
                ref={fileInput}
                type="file"
                accept="image/*"
                hidden
                onChange={uploadLogo}
              />
            </div>
          </div>
        </section>

        <section className="card settings-card">
          <div className="card-header">
            <div>
              <h3>Google Sheets</h3>
              <p>Clients and services are read from your spreadsheet.</p>
            </div>
            <button className="button button-ghost button-sm" type="button" onClick={() => void sheets.refresh()}>
              <RefreshCw size={15} className={sheets.loading ? 'spin' : ''} /> Sync now
            </button>
          </div>
          <div className="config-list">
            <div>
              <span>Spreadsheet link</span>
              {sheetConfigured ? <strong className="ok"><CheckCircle2 size={15} /> Connected</strong> : <strong className="bad"><XCircle size={15} /> Missing</strong>}
            </div>
            <div><span>Form responses</span><strong>{sheets.responses.length}</strong></div>
            <div><span>Clients derived</span><strong>{sheets.clients.length}</strong></div>
            <div><span>Services derived</span><strong>{sheets.services.length}</strong></div>
            <div><span>Last checked</span><strong>{sheets.loadedAt ? dateLabel(sheets.loadedAt) : 'Never'}</strong></div>
          </div>
          {sheets.errors.responses && (
            <div className="alert alert-warning">{sheets.errors.responses}</div>
          )}
          {sheets.headers.length > 0 && (
            <div className="detected-headers">
              <span>Detected columns</span>
              <div>{sheets.headers.join(' · ')}</div>
            </div>
          )}
          <p className="settings-note">
            Add your link in <code>.env</code> as <code>VITE_GOOGLE_SHEET_URL</code>. One Google Form
            response sheet supplies clients, services and job requests. Set{' '}
            <code>VITE_GOOGLE_RESPONSES_RANGE</code> if your tab is not named{' '}
            <code>Form Responses 1</code>.
          </p>
        </section>

        <section className="card settings-card">
          <div className="card-header">
            <div>
              <h3>Single administrator</h3>
              <p>This workspace is locked to one account.</p>
            </div>
          </div>
          <div className="config-list">
            <div><span>Business</span><strong>{businessName}</strong></div>
            <div><span>Admin email</span><strong>{adminEmail}</strong></div>
            <div><span>Currency</span><strong>{currencyCode}</strong></div>
            <div>
              <span>Supabase</span>
              {supabaseConfigured ? <strong className="ok"><CheckCircle2 size={15} /> Configured</strong> : <strong className="bad"><XCircle size={15} /> Missing</strong>}
            </div>
          </div>
          <div className="security-note">
            <ShieldCheck size={18} />
            <p>Sign-ups are blocked in the app and by a database trigger. Only the admin email above can access the system.</p>
          </div>
          <button className="button button-secondary button-sm" type="button" onClick={() => void sendResetLink()} disabled={sending}>
            <KeyRound size={15} /> {sending ? 'Sending...' : 'Send password reset link'}
          </button>
          <p className="settings-note">
            After opening the reset email, use the <Link to="/reset-password" className="text-link">reset password page</Link> to choose a new password.
          </p>
        </section>
      </div>
    </div>
  )
}
