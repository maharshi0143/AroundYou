import { AppError } from '../utils/AppError.js'
import { config } from '../config/environment.js'
import jwt from 'jsonwebtoken'
import { findUserById } from '../repositories/user.repository.js'

// Checks the Bearer access token, then loads the user from the database so
// every request uses the current account status and permissions.
export async function authenticate(req, res, next) {
  const header = req.headers.authorization || ''
  const [scheme, token] = header.split(' ')

  if (scheme !== 'Bearer' || !token) {
    throw new AppError(401, 'unauthorized', 'Please log in to continue.')
  }

  let payload

  try {
    payload = jwt.verify(token, config.jwtAccessSecret)
  } catch {
    throw new AppError(401, 'invalid_token', 'Your session has expired. Please log in again.')
  }

  const user = await findUserById(payload.sub)

  if (!user || user.account_status === 'deleted') {
    throw new AppError(401, 'unauthorized', 'Please log in to continue.')
  }

  if (user.account_status === 'suspended') {
    throw new AppError(403, 'account_suspended', 'This account has been suspended.')
  }

  req.user = user
  next()
}

// Like authenticate, but public routes keep working for guests. An expired
// or invalid token is simply treated as "not logged in".
export async function optionalAuthenticate(req, res, next) {
  const header = req.headers.authorization || ''
  const [scheme, token] = header.split(' ')

  if (scheme !== 'Bearer' || !token) {
    return next()
  }

  try {
    const payload = jwt.verify(token, config.jwtAccessSecret)
    const user = await findUserById(payload.sub)

    if (user && user.account_status !== 'deleted' && user.account_status !== 'suspended') {
      req.user = user
    }
  } catch {
    // Guests can still read public pages.
  }

  next()
}

export function requireVerifiedEmail(req, res, next) {
  if (!req.user.email_verified) {
    throw new AppError(
      403,
      'email_not_verified',
      'Please verify your email address before continuing.',
    )
  }

  next()
}
