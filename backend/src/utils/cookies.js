import { config } from '../config/environment.js'

export const REFRESH_COOKIE = 'refresh_token'

// The refresh cookie is only sent to auth routes. In production we default to
// SameSite=None so the cookie works when frontend and backend are on different
// domains (e.g. Vercel + Render). SameSite=None requires Secure.
const SAME_SITE = config.isProduction ? 'none' : 'lax'

function cookieOptions() {
  return {
    httpOnly: true,
    secure: config.isProduction,
    sameSite: SAME_SITE,
    path: '/api/v1/auth',
  }
}

export function setRefreshCookie(res, token) {
  res.cookie(REFRESH_COOKIE, token, {
    ...cookieOptions(),
    maxAge: config.refreshTokenDays * 24 * 60 * 60 * 1000,
  })
}

export function clearRefreshCookie(res) {
  res.clearCookie(REFRESH_COOKIE, cookieOptions())
}
