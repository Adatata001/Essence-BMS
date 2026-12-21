import { useEffect, useRef, useState } from 'react'
import type { ChangeEvent } from 'react'
import { CheckCircle2, KeyRound, ShieldCheck, Upload, XCircle } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { adminEmail, businessName, currencyCode, supabaseConfigured } from '../lib/supabase'
import { applyFavicon, clearBrandLogo, getBrandLogo, saveBrandLogo } from '../lib/brand'
import { PageHeader } from '../components/PageHeader'

export function SettingsPage() {
  const { requestPasswordReset } = useAuth()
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
        context.drawImage(image, (image.width - side) / 2, (image.height - side) / 2, side, side, 0, 0, 256, 256)
        saveBrandLogo(canvas.toDataURL('image/png'))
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
      <PageHeader title="Settings" description="Branding, security, and sync setup." />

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
              <input ref={fileInput} type="file" accept="image/*" hidden onChange={uploadLogo} />
            </div>
          </div>
        </section>

        <section className="card settings-card">
          <div className="card-header">
            <div>
              <h3>Automatic Google Form sync</h3>
              <p>Sheet updates are imported server-side at 6:00 PM every day.</p>
            </div>
          </div>
          <div className="config-list">
            <div><span>Schedule</span><strong>Daily 6:00 PM (Africa/Lagos)</strong></div>
            <div><span>Method</span><strong>GitHub Actions + Supabase service key</strong></div>
            <div><span>Manual status updates</span><strong>Done by you in Jobs</strong></div>
          </div>
          <p className="settings-note">
            Add these repository secrets in GitHub: <code>SUPABASE_URL</code>, <code>SUPABASE_SERVICE_ROLE_KEY</code>,
            <code>GOOGLE_SHEET_URL</code>, and optionally <code>GOOGLE_SERVICE_ACCOUNT_JSON</code>, <code>GOOGLE_API_KEY</code>, <code>GOOGLE_RESPONSES_RANGE</code>,
            <code>GOOGLE_RESPONSES_GID</code>. Never put service keys in <code>VITE_</code> variables.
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
            <p>Only the admin email can sign in. The database enforces the same rule and blocks extra accounts. Sheet sync runs with server secrets, not browser keys.</p>
          </div>
          <button className="button button-secondary button-sm" type="button" onClick={() => void sendResetLink()} disabled={sending}>
            <KeyRound size={15} /> {sending ? 'Sending...' : 'Send password reset link'}
          </button>
        </section>
      </div>
    </div>
  )
}
