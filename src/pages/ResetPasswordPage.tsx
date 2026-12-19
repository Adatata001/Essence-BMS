import { useState } from 'react'
import type { FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ArrowLeft, KeyRound } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { businessName } from '../lib/supabase'
import { getBrandLogo } from '../lib/brand'
import { Loader } from '../components/Loader'

export function ResetPasswordPage() {
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const { user, loading, updatePassword } = useAuth()
  const navigate = useNavigate()

  if (loading) return <Loader fullPage label="Verifying reset link" />

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setError('')

    if (password !== confirmPassword) {
      setError('Passwords do not match.')
      return
    }

    setSubmitting(true)
    try {
      await updatePassword(password)
      navigate('/dashboard', { replace: true })
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Unable to update password.')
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
            <h1>Choose a new password</h1>
            <p>Use at least six characters for your new admin password.</p>
          </div>

          {!user ? (
            <div className="alert alert-warning">
              This reset link is invalid or expired.{' '}
              <Link to="/forgot-password" className="text-link">
                Request another
              </Link>
            </div>
          ) : (
            <form className="auth-form" onSubmit={(event) => void submit(event)}>
              <label className="field">
                <span>New password</span>
                <div className="input-with-icon">
                  <KeyRound size={17} />
                  <input
                    type="password"
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    autoComplete="new-password"
                    minLength={6}
                    required
                  />
                </div>
              </label>

              <label className="field">
                <span>Confirm password</span>
                <div className="input-with-icon">
                  <KeyRound size={17} />
                  <input
                    type="password"
                    value={confirmPassword}
                    onChange={(event) => setConfirmPassword(event.target.value)}
                    autoComplete="new-password"
                    minLength={6}
                    required
                  />
                </div>
              </label>

              {error && <div className="alert alert-error">{error}</div>}

              <button className="button button-primary button-full" type="submit" disabled={submitting}>
                {submitting ? 'Updating...' : 'Update password'}
              </button>
            </form>
          )}

          <Link to="/login" className="back-link">
            <ArrowLeft size={16} />
            Back to sign in
          </Link>
        </div>
      </div>
    </div>
  )
}
