import { useEffect, useState } from 'react'
import { Link, useLocation, useSearchParams } from 'react-router-dom'
import { resendVerification, verifyEmail } from '../api/auth.api.js'
import { useAuth } from '../app/auth.js'
import { Button, Card } from '../components/ui/primitives.jsx'

export function VerifyEmailPage() {
  const [params] = useSearchParams()
  const location = useLocation()
  const token = params.get('token')
  const email = location.state?.email || ''
  const justRegistered = Boolean(location.state?.justRegistered)
  const { isAuthenticated, refreshMe } = useAuth()
  const initialMessage = location.state?.message || (justRegistered ? `We sent a verification link to ${email || 'your email address'}.` : 'Open the verification link from your email to confirm your account.')
  const [status, setStatus] = useState(token ? 'loading' : (justRegistered ? 'check_email' : 'idle'))
  const [message, setMessage] = useState(token ? '' : initialMessage)
  const [resendMsg, setResendMsg] = useState('')
  const [resendErr, setResendErr] = useState('')
  const [resending, setResending] = useState(false)

  useEffect(() => {
    let mounted = true
    async function run() {
      if (!token) {
        if (!justRegistered && isAuthenticated) {
          try {
            const me = await refreshMe()
            if (!mounted) return
            if (me?.user?.email_verified) {
              setStatus('success')
              setMessage('Your email address is already verified.')
            } else {
              setStatus('idle')
              setMessage('Your email is not verified yet. Resend the verification link below.')
            }
          } catch { /* ignore */ }
        }
        return
      }
      try {
        const res = await verifyEmail(token)
        if (!mounted) return
        setStatus('success')
        setMessage(res?.message || 'Email verified. You can log in now.')
        if (isAuthenticated) { try { await refreshMe() } catch { /* ignore */ } }
      } catch (err) {
        if (!mounted) return
        setStatus('error')
        const friendly = err?.status === 400 || err?.code === 'invalid_token'
          ? (err?.message || 'This verification link is invalid or has expired.')
          : (err?.code === 'network_error' ? 'Cannot reach the server. Make sure the backend is running, then try again.' : (err?.message || 'Could not verify email.'))
        setMessage(friendly)
      }
    }
    run()
    return () => { mounted = false }
  }, [token, isAuthenticated, refreshMe, justRegistered])

  async function handleResend() {
    setResendErr(''); setResendMsg(''); setResending(true)
    try { const res = await resendVerification(); setResendMsg(res?.message || 'Verification email sent.') }
    catch (err) { setResendErr(err?.code === 'network_error' ? 'Cannot reach the server. Please try again.' : (err?.message || 'Could not resend verification email.')) }
    finally { setResending(false) }
  }

  const title = status === 'success' ? "You're verified" : status === 'error' ? 'Verification problem' : justRegistered ? 'Check your email' : 'Verify your email'
  return (
    <div className="auth-page">
      <div className="auth-shell auth-shell-sm">
        <p className="eyebrow">Email verification</p>
        <h1 className="auth-title">{title}</h1>
        <Card className="auth-card">
          {status === 'loading' && <p style={{ margin: 0, color: 'var(--color-ink-muted)' }}>Verifying your email…</p>}
          {status !== 'loading' && <p className={status === 'error' ? 'field-error' : status === 'success' ? 'notice notice-success' : 'notice notice-info'} role={status === 'error' ? 'alert' : 'status'}>{message}</p>}
          {justRegistered && !token && (
            <div style={{ display: 'grid', gap: 10, marginTop: 14 }}>
              <p style={{ margin: 0, color: 'var(--color-ink-muted)', lineHeight: 1.7 }}>Open the link in your inbox to activate your account. If you don&apos;t see it, check spam.</p>
              {email && <p style={{ margin: 0, fontWeight: 700 }}>{email}</p>}
            </div>
          )}
          <div style={{ display: 'flex', gap: 12, marginTop: 18, flexWrap: 'wrap' }}>
            {status === 'success' ? (
              <Link to="/login" state={{ email, message: 'Email verified. Please log in.', tone: 'success' }} className="btn btn-primary">Continue to login</Link>
            ) : (
              <Link to="/login" className="btn btn-secondary">Go to login</Link>
            )}
            {isAuthenticated && <Button variant="secondary" onClick={handleResend} disabled={resending}>{resending ? 'Sending...' : 'Resend verification email'}</Button>}
            {!isAuthenticated && !token && <Link to="/register" className="btn btn-ghost">Create a different account</Link>}
          </div>
          {resendMsg && <p className="notice notice-success" style={{ marginTop: 14 }} role="status">{resendMsg}</p>}
          {resendErr && <p className="field-error" style={{ marginTop: 14 }} role="alert">{resendErr}</p>}
          {!isAuthenticated && token && status === 'error' && <p style={{ marginTop: 14, color: 'var(--color-ink-muted)', fontSize: '.92rem' }}>If your link expired, log in and request a new verification email from your account.</p>}
        </Card>
      </div>
    </div>
  )
}
