import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useForm, useWatch } from 'react-hook-form'
import { changeEmail, changePassword, deleteAccount, logoutAll } from '../api/auth.api.js'
import { useAuth } from '../app/auth.js'
import { useAuthStore } from '../stores/auth.store.js'
import { useJoinCacheStore } from '../stores/joinCache.store.js'
import { Button, Card, Input } from '../components/ui/primitives.jsx'

function errMsg(err, fallback) {
  if (err?.status === 429 || err?.code === 'rate_limited') return 'Too many attempts. Please wait a moment and try again.'
  if (err?.code === 'network_error') return 'Cannot reach the server. Make sure the backend is running, then try again.'
  if (err?.code === 'validation_error') return err?.message || 'Please check the form fields.'
  return err?.message || fallback
}

export function SettingsPage() {
  const nav = useNavigate()
  const { refreshMe, user } = useAuth()
  const clearSession = useAuthStore((s) => s.clearSession)
  const clearJoinCache = useJoinCacheStore((s) => s.clearForUser)
  const [pwMsg, setPwMsg] = useState(''); const [pwErr, setPwErr] = useState('')
  const [emailMsg, setEmailMsg] = useState(''); const [emailErr, setEmailErr] = useState('')
  const [dangerMsg, setDangerMsg] = useState(''); const [dangerErr, setDangerErr] = useState('')

  const pwForm = useForm({ mode: 'onSubmit', defaultValues: { current_password: '', new_password: '', confirm: '' } })
  const newPasswordValue = useWatch({ control: pwForm.control, name: 'new_password' })
  const emailForm = useForm({ mode: 'onSubmit', defaultValues: { new_email: '', password: '' } })
  const delForm = useForm({ mode: 'onSubmit', defaultValues: { password: '', confirm_delete: '' } })

  const onChangePassword = pwForm.handleSubmit(async (values) => {
    setPwErr(''); setPwMsg('')
    try {
      const res = await changePassword({ current_password: values.current_password, new_password: values.new_password })
      setPwMsg(res?.message || 'Password changed. Please log in again.')
      pwForm.reset()
      if (user?.id) clearJoinCache(user.id)
      clearSession()
      nav('/login', { replace: true })
    } catch (err) {
      const f = err?.fields || {}
      if (f.current_password) pwForm.setError('current_password', { type: 'server', message: f.current_password })
      if (f.new_password) pwForm.setError('new_password', { type: 'server', message: f.new_password })
      if (err?.code === 'invalid_credentials' || err?.code === 'invalid_password') pwForm.setError('current_password', { type: 'server', message: 'Current password is incorrect.' })
      setPwErr(errMsg(err, 'Could not change password.'))
    }
  })

  const onChangeEmail = emailForm.handleSubmit(async (values) => {
    setEmailErr(''); setEmailMsg('')
    try {
      const res = await changeEmail({ new_email: values.new_email.trim().toLowerCase(), password: values.password })
      setEmailMsg(res?.message || 'Email changed. Please verify your new email.')
      emailForm.reset()
      try { await refreshMe() } catch { /* ignore */ }
    } catch (err) {
      const f = err?.fields || {}
      if (f.new_email) emailForm.setError('new_email', { type: 'server', message: f.new_email })
      if (f.password) emailForm.setError('password', { type: 'server', message: f.password })
      if (err?.code === 'invalid_credentials' || err?.code === 'invalid_password') emailForm.setError('password', { type: 'server', message: 'Password is incorrect.' })
      if (err?.code === 'email_taken' || err?.code === 'email_in_use') emailForm.setError('new_email', { type: 'server', message: 'This email is already in use.' })
      setEmailErr(errMsg(err, 'Could not change email.'))
    }
  })

  async function onLogoutAll() {
    setDangerErr(''); setDangerMsg('')
    try {
      await logoutAll()
      if (user?.id) clearJoinCache(user.id)
      clearSession()
      nav('/login', { replace: true })
    } catch (err) {
      setDangerErr(errMsg(err, 'Could not log out all sessions.'))
    }
  }

  const onDelete = delForm.handleSubmit(async (values) => {
    setDangerErr(''); setDangerMsg('')
    const ok = window.confirm('Delete your account? This cannot be undone.')
    if (!ok) return
    try {
      await deleteAccount({ password: values.password })
      if (user?.id) clearJoinCache(user.id)
      clearSession()
      nav('/', { replace: true })
    } catch (err) {
      const f = err?.fields || {}
      if (f.password) delForm.setError('password', { type: 'server', message: f.password })
      if (err?.code === 'invalid_credentials' || err?.code === 'invalid_password') delForm.setError('password', { type: 'server', message: 'Password is incorrect.' })
      setDangerErr(errMsg(err, 'Could not delete account.'))
    }
  })

  return (
    <div style={{ padding: '32px 0 72px' }}>
      <div className="container-shell" style={{ maxWidth: 760, display: 'grid', gap: 18 }}>
        <div>
          <p className="eyebrow">Account</p>
          <h1 className="section-title" style={{ marginTop: 12 }}>Settings</h1>
          <p className="section-copy">Manage your password, email, and account security.</p>
        </div>

        <Card style={{ padding: 24 }}>
          <h2 style={{ marginTop: 0, fontFamily: 'var(--font-display)' }}>Change password</h2>
          <form onSubmit={onChangePassword} noValidate style={{ display: 'grid', gap: 14 }}>
            <Input label="Current password" type="password" autoComplete="current-password" error={pwForm.formState.errors.current_password?.message} {...pwForm.register('current_password', { required: 'Current password is required.' })} />
            <Input label="New password" type="password" autoComplete="new-password" hint="At least 8 characters." error={pwForm.formState.errors.new_password?.message} {...pwForm.register('new_password', { required: 'New password is required.', minLength: { value: 8, message: 'Password must be at least 8 characters.' }, maxLength: { value: 72, message: 'Password must be at most 72 characters.' } })} />
            <Input label="Confirm new password" type="password" autoComplete="new-password" error={pwForm.formState.errors.confirm?.message} {...pwForm.register('confirm', { required: 'Please confirm your new password.', validate: (v) => v === newPasswordValue || 'Passwords do not match.' })} />
            {pwErr && <p className="field-error" role="alert">{pwErr}</p>}
            {pwMsg && <p style={{ color: 'var(--color-secondary)', fontWeight: 600 }} role="status">{pwMsg}</p>}
            <div><Button type="submit" disabled={pwForm.formState.isSubmitting}>{pwForm.formState.isSubmitting ? 'Saving...' : 'Update password'}</Button></div>
          </form>
        </Card>

        <Card style={{ padding: 24 }}>
          <h2 style={{ marginTop: 0, fontFamily: 'var(--font-display)' }}>Change email</h2>
          <p style={{ color: 'var(--color-ink-muted)' }}>Current email: <strong style={{ color: 'var(--color-ink)' }}>{user?.email}</strong></p>
          <form onSubmit={onChangeEmail} noValidate style={{ display: 'grid', gap: 14 }}>
            <Input label="New email" type="email" autoComplete="email" error={emailForm.formState.errors.new_email?.message} {...emailForm.register('new_email', { required: 'New email is required.', pattern: { value: /^[^\s@]+@[^\s@]+\.[^\s@]+$/, message: 'Enter a valid email address.' } })} />
            <Input label="Current password" type="password" autoComplete="current-password" error={emailForm.formState.errors.password?.message} {...emailForm.register('password', { required: 'Password is required.' })} />
            {emailErr && <p className="field-error" role="alert">{emailErr}</p>}
            {emailMsg && <p style={{ color: 'var(--color-secondary)', fontWeight: 600 }} role="status">{emailMsg}</p>}
            <div><Button type="submit" variant="secondary" disabled={emailForm.formState.isSubmitting}>{emailForm.formState.isSubmitting ? 'Saving...' : 'Change email'}</Button></div>
          </form>
        </Card>

        <Card style={{ padding: 24, borderColor: 'rgba(180,35,24,.18)' }}>
          <h2 style={{ marginTop: 0, fontFamily: 'var(--font-display)' }}>Session & account</h2>
          <p style={{ color: 'var(--color-ink-muted)' }}>Log out everywhere or permanently delete your account.</p>
          {dangerErr && <p className="field-error" role="alert">{dangerErr}</p>}
          {dangerMsg && <p style={{ color: 'var(--color-secondary)', fontWeight: 600 }} role="status">{dangerMsg}</p>}
          <div style={{ marginTop: 12 }}>
            <Button variant="secondary" onClick={onLogoutAll}>Log out of all sessions</Button>
          </div>
          <hr style={{ border: 0, borderTop: '1px solid var(--color-border)', margin: '20px 0' }} />
          <form onSubmit={onDelete} noValidate style={{ display: 'grid', gap: 14 }}>
            <Input label="Password" type="password" autoComplete="current-password" error={delForm.formState.errors.password?.message} {...delForm.register('password', { required: 'Password is required.' })} />
            <Input label="Type DELETE to confirm" hint="This is permanent." error={delForm.formState.errors.confirm_delete?.message} {...delForm.register('confirm_delete', { required: 'Type DELETE to confirm.', validate: (v) => v === 'DELETE' || 'Type DELETE exactly.' })} />
            <div><Button type="submit" variant="secondary" disabled={delForm.formState.isSubmitting} style={{ borderColor: '#B42318', color: '#B42318' }}>{delForm.formState.isSubmitting ? 'Deleting...' : 'Delete account'}</Button></div>
          </form>
        </Card>
      </div>
    </div>
  )
}
