import { useState } from 'react'
import type { FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ArrowRight, Eye, EyeOff, LockKeyhole, Mail } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { adminEmail, businessName, supabaseConfigured } from '../lib/supabase'
import { getBrandLogo } from '../lib/brand'

export function LoginPage() {
  const [email, setEmail] = useState(adminEmail)
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const { signIn, notice } = useAuth()
  const navigate = useNavigate()

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setError('')
    setSubmitting(true)
    try {
      await signIn(email, password)
      navigate('/dashboard', { replace: true })
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Unable to sign in.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="auth-page">
      <div className="auth-form-side">
        <div className="auth-form-wrap">
          <div className="auth-brand-float">
            <span className="auth-brand-ring" />
            <img className="auth-logo" src={getBrandLogo()} alt="Essence Cleaning Services logo" />
          </div>
          <div className="auth-heading">
            <p className="eyebrow">{businessName}</p>
            <h1>Welcome back</h1>
            <p>Sign in to manage clients, jobs, staff and profit in one place.</p>
          </div>

          {(notice || !supabaseConfigured) && (
            <div className="alert alert-warning">
              {notice || 'Supabase is not configured. Add your credentials to .env.'}
            </div>
          )}

          <form className="auth-form" onSubmit={(event) => void submit(event)}>
            <label className="field">
              <span>Email address</span>
              <div className="input-with-icon">
                <Mail size={17} />
                <input
                  type="email"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  placeholder={adminEmail}
                  autoComplete="username"
                  required
                />
              </div>
            </label>

            <label className="field">
              <span>Password</span>
              <div className="input-with-icon">
                <LockKeyhole size={17} />
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  placeholder="Enter your password"
                  autoComplete="current-password"
                  minLength={6}
                  required
                />
                <button
                  className="password-toggle"
                  type="button"
                  onClick={() => setShowPassword((visible) => !visible)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
                </button>
              </div>
            </label>

            <div className="auth-form-row auth-form-row-end">
              <Link to="/forgot-password" className="text-link">
                Forgot password?
              </Link>
            </div>

            {error && <div className="alert alert-error">{error}</div>}

            <button className="button button-primary button-full" type="submit" disabled={submitting}>
              {submitting ? 'Signing in...' : 'Sign in'}
              {!submitting && <ArrowRight size={18} />}
            </button>
          </form>

          <p className="auth-footnote">
            Private workspace. Only the configured administrator can sign in.
          </p>
        </div>
      </div>

      <div className="auth-visual" aria-hidden="true">
        <div className="auth-visual-overlay" />
        <div className="auth-visual-copy">
          <p className="eyebrow">Spotless operations</p>
          <h2>Every clean, every client, every naira accounted for.</h2>
          <p>
            Track recurring customers, field staff payments, transport costs and real profit
            from one calm dashboard.
          </p>
          <p className="auth-photo-credit">
            Photo by{' '}
            <a href="https://www.pexels.com/photo/a-person-cleaning-the-wooden-table-6195125/" target="_blank" rel="noreferrer">
              Tima Miroshnichenko
            </a>{' '}
            on Pexels
          </p>
        </div>
      </div>
    </div>
  )
}
