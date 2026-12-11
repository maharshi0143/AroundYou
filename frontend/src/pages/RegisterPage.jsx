import { useState, useCallback } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '../app/auth.js'
import { Button, Input, Select, Card } from '../components/ui/primitives.jsx'
import { TurnstileField } from '../components/ui/TurnstileField.jsx'
import { CITIES, GENDERS, env } from '../config/env.js'

const initial = { full_name: '', email: '', password: '', date_of_birth: '', gender: 'prefer_not_to_say', city: 'Bengaluru' }

function validate(form, turnstileToken) {
  const errors = {}
  if (!form.full_name.trim()) errors.full_name = 'Full name is required.'
  else if (form.full_name.trim().length < 2) errors.full_name = 'Full name is too short.'
  if (!form.email.trim()) errors.email = 'Email is required.'
  else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email)) errors.email = 'Enter a valid email address.'
  if (!form.password) errors.password = 'Password is required.'
  else if (form.password.length < 8) errors.password = 'Password must be at least 8 characters.'
  else if (form.password.length > 72) errors.password = 'Password must be at most 72 characters.'
  if (!form.date_of_birth) errors.date_of_birth = 'Date of birth is required.'
  else {
    const dob = new Date(`${form.date_of_birth}T00:00:00Z`)
    if (Number.isNaN(dob.getTime())) errors.date_of_birth = 'Enter a real date of birth.'
    else {
      const now = new Date()
      let age = now.getUTCFullYear() - dob.getUTCFullYear()
      const m = now.getUTCMonth() - dob.getUTCMonth()
      if (m < 0 || (m === 0 && now.getUTCDate() < dob.getUTCDate())) age -= 1
      if (age < 18) errors.date_of_birth = 'You must be at least 18 years old.'
    }
  }
  if (!form.city) errors.city = 'City is required.'
  if (!form.gender) errors.gender = 'Gender is required.'
  if (env.turnstileSiteKey && !turnstileToken) errors.turnstile = 'Please complete the security check.'
  return errors
}

function getRegisterErrorMessage(err) {
  if (err?.code === 'email_already_registered') return 'An account with this email already exists. Try logging in.'
  if (err?.code === 'validation_error') return err.message || 'Please fix the highlighted fields.'
  if (err?.code === 'turnstile_failed' || err?.code === 'captcha_failed') return 'Verification check failed. Please try again.'
  if (err?.status === 429 || err?.code === 'rate_limited') return 'Too many attempts. Please wait a moment and try again.'
  if (err?.code === 'network_error') return 'Cannot reach the server. Make sure the backend is running, then try again.'
  return err?.message || 'Could not create account. Please try again.'
}

export function RegisterPage() {
  const { register } = useAuth()
  const navigate = useNavigate()
  const [form, setForm] = useState(initial)
  const [turnstileToken, setTurnstileToken] = useState('')
  const [turnstileResetKey, setTurnstileResetKey] = useState(0)
  const [error, setError] = useState('')
  const [fieldErrors, setFieldErrors] = useState({})
  const [loading, setLoading] = useState(false)

  const onToken = useCallback((t) => { setTurnstileToken(t); setFieldErrors((fe) => ({ ...fe, turnstile: '' })) }, [])
  function set(name, value) { setForm((f) => ({ ...f, [name]: value })); setFieldErrors((fe) => ({ ...fe, [name]: '' })) }

  async function onSubmit(e) {
    e.preventDefault()
    setError('')
    const nextErrors = validate(form, turnstileToken)
    if (Object.keys(nextErrors).length > 0) { setFieldErrors(nextErrors); setError(nextErrors.turnstile || 'Please fix the highlighted fields.'); return }
    setLoading(true)
    try {
      const payload = { ...form, full_name: form.full_name.trim(), email: form.email.trim().toLowerCase(), ...(turnstileToken ? { turnstile_token: turnstileToken } : {}) }
      const res = await register(payload)
      navigate('/verify-email', { replace: true, state: { email: payload.email, justRegistered: true, message: res?.message || 'Account created. Check your email to verify your address.' } })
    } catch (err) {
      setFieldErrors({ ...(err.fields || {}) })
      setError(getRegisterErrorMessage(err))
      setTurnstileResetKey((k) => k + 1)
      setTurnstileToken('')
    } finally { setLoading(false) }
  }

  return (
    <div className="auth-page">
      <div className="auth-shell">
        <p className="eyebrow">Join Around You</p>
        <h1 className="auth-title">Create your account</h1>
        <p className="auth-sub">One account to discover real plans, join activities, and host your own.</p>
        <Card className="auth-card">
          <form onSubmit={onSubmit} noValidate className="form-stack">
            <div className="form-grid-2">
              <Input label="Full name" name="full_name" value={form.full_name} onChange={(e) => set('full_name', e.target.value)} error={fieldErrors.full_name} required />
              <Input label="Email" name="email" type="email" autoComplete="email" value={form.email} onChange={(e) => set('email', e.target.value)} error={fieldErrors.email} required />
            </div>
            <div className="form-grid-2">
              <Input label="Password" name="password" type="password" autoComplete="new-password" value={form.password} onChange={(e) => set('password', e.target.value)} error={fieldErrors.password} hint="At least 8 characters." required />
              <Input label="Date of birth" name="date_of_birth" type="date" value={form.date_of_birth} onChange={(e) => set('date_of_birth', e.target.value)} error={fieldErrors.date_of_birth} required />
            </div>
            <div className="form-grid-2">
              <Select label="Gender" name="gender" value={form.gender} onChange={(e) => set('gender', e.target.value)} options={GENDERS} error={fieldErrors.gender} />
              <Select label="City" name="city" value={form.city} onChange={(e) => set('city', e.target.value)} options={CITIES.map((c) => ({ value: c, label: c }))} error={fieldErrors.city} />
            </div>
            <TurnstileField onToken={onToken} resetKey={turnstileResetKey} />
            {fieldErrors.turnstile && <p className="field-error" role="alert">{fieldErrors.turnstile}</p>}
            {error && <p className="field-error" role="alert">{error}</p>}
            <Button type="submit" disabled={loading} style={{ width: '100%' }}>{loading ? 'Creating account...' : 'Create account'}</Button>
          </form>
          <p className="auth-alt">Already have an account? <Link to="/login" className="link-primary">Log in</Link></p>
        </Card>
      </div>
    </div>
  )
}

