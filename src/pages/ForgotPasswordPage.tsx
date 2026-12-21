import { useState } from 'react'
import type { FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { ArrowLeft, MailCheck } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { businessName } from '../lib/supabase'
import { getBrandLogo } from '../lib/brand'

export function ForgotPasswordPage() {
  const [email, setEmail] = useState('')
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const { requestPasswordReset } = useAuth()

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setError('')
    setMessage('')
    setSubmitting(true)
    try {
      await requestPasswordReset(email)
      setMessage('Password reset link sent. Check the inbox for your admin account.')
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Unable to send reset link.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="auth-page auth-page-single">
      <div className="auth-form-side">
        <div className="auth-form-wrap">
          <img className="auth-logo" src={getBrandLogo()} alt="Essence Cleaning Services logo" />
          <div className="auth-heading">
            <p className="eyebrow">{businessName}</p>
            <h1>Reset password</h1>
            <p>We will send a secure reset link to the sole administrator email.</p>
          </div>

          <form className="auth-form" onSubmit={(event) => void submit(event)}>
            <label className="field">
              <span>Admin email</span>
              <input
                type="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                placeholder="Enter your admin email"
                autoComplete="email"
                required
              />
            </label>

            {message && (
              <div className="alert alert-success">
                <MailCheck size={17} />
                {message}
              </div>
            )}
            {error && <div className="alert alert-error">{error}</div>}

            <button className="button button-primary button-full" type="submit" disabled={submitting}>
              {submitting ? 'Sending link...' : 'Send reset link'}
            </button>
          </form>

          <Link to="/" className="back-link">
            <ArrowLeft size={16} />
            Back to sign in
          </Link>
        </div>
      </div>
    </div>
  )
}
