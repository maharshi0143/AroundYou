import { useState, useCallback } from 'react'
import { Link } from 'react-router-dom'
import { useForm } from 'react-hook-form'
import { forgotPassword } from '../api/auth.api.js'
import { Button, Card, Input } from '../components/ui/primitives.jsx'
import { TurnstileField } from '../components/ui/TurnstileField.jsx'
import { env } from '../config/env.js'

const getErr = (err) => {
  if (err?.code === 'turnstile_failed' || err?.code === 'turnstile_required') return 'Please complete the security check and try again.'
  if (err?.status === 429 || err?.code === 'rate_limited') return 'Too many attempts. Please wait a moment and try again.'
  if (err?.code === 'network_error') return 'Cannot reach the server. Make sure the backend is running, then try again.'
  if (err?.code === 'validation_error') return err?.message || 'Please enter a valid email address.'
  return err?.message || 'Could not send reset link. Please try again.'
}

export function ForgotPasswordPage() {
  const [serverError, setServerError] = useState('')
  const [sentTo, setSentTo] = useState('')
  const [turnstileToken, setTurnstileToken] = useState('')
  const [turnstileResetKey, setTurnstileResetKey] = useState(0)
  const { register, handleSubmit, setError, formState: { errors, isSubmitting } } = useForm({ mode: 'onSubmit' })

  const onToken = useCallback((t) => { setTurnstileToken(t); setServerError('') }, [])

  const onSubmit = async (values) => {
    setServerError('')
    if (env.turnstileSiteKey && !turnstileToken) { setServerError('Please complete the security check and try again.'); return }
    try {
      const email = values.email.trim().toLowerCase()
      await forgotPassword({ email, ...(turnstileToken ? { turnstile_token: turnstileToken } : {}) })
      setSentTo(email)
    } catch (err) {
      const fields = err?.fields || {}
      if (fields.email) setError('email', { type: 'server', message: fields.email })
      setServerError(getErr(err))
      setTurnstileResetKey((k) => k + 1)
      setTurnstileToken('')
    }
  }

  return (
    <div className="auth-page">
      <div className="auth-shell auth-shell-sm">
        <p className="eyebrow">Password reset</p>
        <h1 className="auth-title">Forgot your password?</h1>
        <p className="auth-sub">Enter your email and we&apos;ll send a reset link if an account exists.</p>
        <Card className="auth-card">
          {sentTo ? (
            <div role="status" style={{ display: 'grid', gap: 12 }}>
              <p className="notice notice-success">If an account exists for <strong>{sentTo}</strong>, a reset link has been sent.</p>
              <p style={{ margin: 0, color: 'var(--color-ink-muted)', lineHeight: 1.7 }}>Check your inbox and spam folder. The link expires in 30 minutes.</p>
              <div style={{ display: 'flex', gap: 12, marginTop: 6, flexWrap: 'wrap' }}>
                <Link to="/login" className="btn btn-primary">Back to login</Link>
                <button type="button" className="btn btn-secondary" onClick={() => { setSentTo(''); setTurnstileToken(''); setTurnstileResetKey((k) => k + 1) }}>Use a different email</button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSubmit(onSubmit)} noValidate className="form-stack">
              <Input label="Email" type="email" autoComplete="email" error={errors.email?.message} {...register('email', { required: 'Email is required.', pattern: { value: /^[^\s@]+@[^\s@]+\.[^\s@]+$/, message: 'Enter a valid email address.' } })} />
              <TurnstileField onToken={onToken} resetKey={turnstileResetKey} />
              {serverError && <p className="field-error" role="alert">{serverError}</p>}
              <Button type="submit" disabled={isSubmitting} style={{ width: '100%' }}>{isSubmitting ? 'Sending...' : 'Send reset link'}</Button>
            </form>
          )}
          <p className="auth-alt"><Link to="/login" className="link-primary">Back to login</Link></p>
        </Card>
      </div>
    </div>
  )
}
