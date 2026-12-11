import { config } from '../config/environment.js'
import { AppError } from '../utils/AppError.js'

function getTurnstileToken(req) {
  return (
    req.body?.turnstile_token ||
    req.headers['cf-turnstile-response'] ||
    req.headers['x-turnstile-token'] ||
    ''
  )
}

export async function verifyTurnstile(req, res, next) {
  if (!config.turnstile.enabled) {
    return next()
  }

  const token = String(getTurnstileToken(req)).trim()

  if (!token) {
    return next(
      new AppError(400, 'turnstile_required', 'Please complete the security check and try again.'),
    )
  }

  try {
    const body = new URLSearchParams()
    body.set('secret', config.turnstile.secretKey)
    body.set('response', token)

    if (req.ip) {
      body.set('remoteip', req.ip)
    }

    const response = await fetch(config.turnstile.verifyUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body,
    })

    if (!response.ok) {
      return next(new AppError(503, 'turnstile_unavailable', 'Security check is not available right now. Please try again.'))
    }

    const result = await response.json()

    if (!result.success) {
      return next(new AppError(400, 'turnstile_failed', 'Security check failed. Please try again.'))
    }

    next()
  } catch {
    // Network errors, timeouts, and unreadable responses all mean the
    // verification service could not confirm the token. Treat that as
    // temporarily unavailable (503), not a server bug (500).
    next(
      new AppError(
        503,
        'turnstile_unavailable',
        'Security check is not available right now. Please try again.',
      ),
    )
  }
}
