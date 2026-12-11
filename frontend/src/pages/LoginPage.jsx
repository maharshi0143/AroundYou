import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../app/auth.js'
import { Button, Card, Input } from '../components/ui/primitives.jsx'

const getLoginErrorMessage = (err) => {
  if (err?.code === 'invalid_credentials' || err?.status === 401) return 'Incorrect email or password.'
  if (err?.code === 'account_suspended') return 'This account is suspended. Please contact support.'
  if (err?.code === 'account_deleted') return 'This account is no longer active.'
  if (err?.status === 429 || err?.code === 'rate_limited') return 'Too many attempts. Please wait a moment and try again.'
  if (err?.code === 'network_error') return 'Cannot reach the server. Make sure the backend is running, then try again.'
  if (err?.code === 'validation_error') return err.message || 'Please check your email and password.'
  return err?.message || 'Could not log in. Please try again.'
}

export function LoginPage() {
  const { login } = useAuth()
  const nav = useNavigate()
  const loc = useLocation()
  const from = loc.state?.from?.pathname || '/discover'
  const [storedNotice] = useState(() => {
    try {
      const msg = sessionStorage.getItem('ay_auth_notice') || ''
      if (msg) sessionStorage.removeItem('ay_auth_notice')
      return msg
    } catch { return '' }
  })
  const infoMessage = loc.state?.message || storedNotice || ''
  const infoTone = loc.state?.tone || (storedNotice ? 'error' : 'success')
  const [serverError, setServerError] = useState('')
  const { register, handleSubmit, setError, formState: { errors, isSubmitting } } = useForm({
    mode: 'onSubmit',
    defaultValues: { email: loc.state?.registeredEmail || loc.state?.email || '', password: '' },
  })

  const onSubmit = async (values) => {
    setServerError('')
    try {
      const me = await login({ email: values.email.trim().toLowerCase(), password: values.password })
      if (me?.user?.email_verified === false) {
        nav('/verify-email', { replace: true, state: { email: me.user.email || values.email.trim().toLowerCase(), message: 'Please verify your email address. We can resend the verification link if you did not receive it.' } })
        return
      }
      nav(from, { replace: true })
    } catch (err) {
      const fields = err?.fields || {}
      if (fields.email) setError('email', { type: 'server', message: fields.email })
      if (fields.password) setError('password', { type: 'server', message: fields.password })
      setServerError(getLoginErrorMessage(err))
    }
  }

  return (
    <div className="auth-page">
      <div className="auth-shell auth-shell-sm">
        <p className="eyebrow">Welcome back</p>
        <h1 className="auth-title">Log in</h1>
        <p className="auth-sub">Pick up where you left off.</p>
        <Card className="auth-card">
          {infoMessage && <p className={`notice ${infoTone === 'error' ? 'notice-error' : 'notice-success'}`} role="status">{infoMessage}</p>}
          <form onSubmit={handleSubmit(onSubmit)} noValidate className="form-stack">
            <Input label="Email" type="email" autoComplete="email" error={errors.email?.message} {...register('email', { required: 'Email is required.', pattern: { value: /^[^\s@]+@[^\s@]+\.[^\s@]+$/, message: 'Enter a valid email address.' } })} />
            <Input label="Password" type="password" autoComplete="current-password" error={errors.password?.message} {...register('password', { required: 'Password is required.' })} />
            {serverError && <p className="field-error" role="alert">{serverError}</p>}
            <Button type="submit" disabled={isSubmitting} style={{ width: '100%' }}>{isSubmitting ? 'Logging in...' : 'Log in'}</Button>
          </form>
          <div className="auth-links">
            <Link to="/forgot-password" className="link-muted">Forgot password?</Link>
            <span className="auth-alt-inline">New here? <Link to="/register" className="link-primary">Create account</Link></span>
          </div>
        </Card>
      </div>
    </div>
  )
}
