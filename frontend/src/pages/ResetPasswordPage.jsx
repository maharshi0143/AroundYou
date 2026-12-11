import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useForm, useWatch } from 'react-hook-form'
import { resetPassword } from '../api/auth.api.js'
import { Button, Card, Input } from '../components/ui/primitives.jsx'

const getErr = (err) => {
  if (err?.code === 'invalid_token' || err?.status === 400) return err?.message || 'This reset link is invalid or has expired.'
  if (err?.status === 429 || err?.code === 'rate_limited') return 'Too many attempts. Please wait a moment and try again.'
  if (err?.code === 'network_error') return 'Cannot reach the server. Make sure the backend is running, then try again.'
  if (err?.code === 'validation_error') return err?.message || 'Please check your password.'
  return err?.message || 'Could not reset password. Please try again.'
}

export function ResetPasswordPage() {
  const [params] = useSearchParams()
  const token = params.get('token') || ''
  const [serverError, setServerError] = useState('')
  const [done, setDone] = useState(false)
  const { register, handleSubmit, setError, control, formState: { errors, isSubmitting } } = useForm({ mode: 'onSubmit', defaultValues: { password: '', confirmPassword: '' } })
  const passwordValue = useWatch({ control, name: 'password', defaultValue: '' })

  const onSubmit = async (values) => {
    setServerError('')
    if (!token) { setServerError('Missing reset token. Please use the full link from your email.'); return }
    try {
      await resetPassword({ token, password: values.password })
      setDone(true)
    } catch (err) {
      const fields = err?.fields || {}
      if (fields.password) setError('password', { type: 'server', message: fields.password })
      if (fields.token) setServerError(fields.token)
      else setServerError(getErr(err))
    }
  }

  return (
    <div className="auth-page">
      <div className="auth-shell auth-shell-sm">
        <p className="eyebrow">Password reset</p>
        <h1 className="auth-title">Set a new password</h1>
        <p className="auth-sub">Choose a strong password you haven&apos;t used before.</p>
        <Card className="auth-card">
          {!token && <p className="field-error" role="alert">Missing reset token. Please open the full link from your email.</p>}
          {done ? (
            <div role="status" style={{ display: 'grid', gap: 10 }}>
              <p className="notice notice-success">Password reset successfully.</p>
              <p style={{ margin: 0, color: 'var(--color-ink-muted)' }}>You can now log in with your new password.</p>
              <Link to="/login" state={{ message: 'Password reset. Please log in with your new password.', tone: 'success' }} className="btn btn-primary" style={{ width: 'fit-content' }}>Go to login</Link>
            </div>
          ) : (
            <form onSubmit={handleSubmit(onSubmit)} noValidate className="form-stack">
              <Input label="New password" type="password" autoComplete="new-password" hint="At least 8 characters." error={errors.password?.message} {...register('password', { required: 'Password is required.', minLength: { value: 8, message: 'Password must be at least 8 characters.' }, maxLength: { value: 72, message: 'Password must be at most 72 characters.' } })} />
              <Input label="Confirm new password" type="password" autoComplete="new-password" error={errors.confirmPassword?.message} {...register('confirmPassword', { required: 'Please confirm your password.', validate: (v) => v === passwordValue || 'Passwords do not match.' })} />
              {serverError && <p className="field-error" role="alert">{serverError}</p>}
              <Button type="submit" disabled={isSubmitting || !token} style={{ width: '100%' }}>{isSubmitting ? 'Resetting...' : 'Reset password'}</Button>
            </form>
          )}
          <p className="auth-alt"><Link to="/login" className="link-primary">Back to login</Link></p>
        </Card>
      </div>
    </div>
  )
}
