import bcrypt from 'bcrypt'
import jwt from 'jsonwebtoken'
import { config } from '../config/environment.js'
import { withTransaction } from '../config/database.js'
import { AppError } from '../utils/AppError.js'
import { isAtLeast18 } from '../utils/age.js'
import { createToken, hashToken } from '../utils/tokens.js'
import { sendVerificationEmail, sendPasswordResetEmail } from './email.service.js'
import * as users from '../repositories/user.repository.js'
import * as profiles from '../repositories/profile.repository.js'
import * as authTokens from '../repositories/authToken.repository.js'
import * as sessions from '../repositories/session.repository.js'

const VERIFICATION_TOKEN_MINUTES = 30
const RESET_TOKEN_MINUTES = 60

export function toUserResponse(user) {
  return {
    id: user.id,
    email: user.email,
    email_verified: user.email_verified,
    account_status: user.account_status,
    created_at: user.created_at,
  }
}

function signAccessToken(user) {
  return jwt.sign({ sub: user.id }, config.jwtAccessSecret, {
    expiresIn: `${config.accessTokenMinutes}m`,
  })
}

function minutesFromNow(minutes) {
  return new Date(Date.now() + minutes * 60 * 1000)
}

function refreshTokenExpiry() {
  return new Date(Date.now() + config.refreshTokenDays * 24 * 60 * 60 * 1000)
}

function invalidCredentials() {
  return new AppError(401, 'invalid_credentials', 'Email or password is incorrect.')
}

async function createAndSendVerificationToken(user, { strict = false } = {}) {
  const { token, tokenHash } = createToken()

  await withTransaction(async (client) => {
    await authTokens.deleteUnusedEmailVerificationTokens(user.id, client)
    await authTokens.createEmailVerificationToken(
      {
        userId: user.id,
        tokenHash,
        expiresAt: minutesFromNow(VERIFICATION_TOKEN_MINUTES),
      },
      client,
    )
  })

  try {
    await sendVerificationEmail({ to: user.email, token })
    return { sent: true }
  } catch (error) {
    console.error('Could not send verification email:', error.message)
    if (strict) {
      throw new AppError(
        503,
        'email_delivery_failed',
        'We could not send the verification email right now. Please try again in a moment.',
      )
    }
    return { sent: false }
  }
}

export async function register(input) {
  const existingUser = await users.findUserByEmail(input.email)
  if (existingUser) {
    throw new AppError(409, 'email_in_use', 'An account with this email already exists.')
  }

  if (!isAtLeast18(input.date_of_birth)) {
    throw new AppError(400, 'age_restricted', 'You must be at least 18 years old to create an account.')
  }

  const passwordHash = await bcrypt.hash(input.password, config.bcryptRounds)

  const user = await withTransaction(async (client) => {
    try {
      const createdUser = await users.createUser(
        { email: input.email, passwordHash, dateOfBirth: input.date_of_birth },
        client,
      )

      await profiles.createProfile(
        {
          userId: createdUser.id,
          fullName: input.full_name,
          gender: input.gender,
          city: input.city,
        },
        client,
      )

      return createdUser
    } catch (error) {
      // Another request may register the same email between the check above
      // and this insert. The unique index is the final safeguard.
      if (error.code === '23505') {
        throw new AppError(409, 'email_in_use', 'An account with this email already exists.')
      }
      throw error
    }
  })

  await createAndSendVerificationToken(user)

  return {
    user: toUserResponse(user),
    message: 'Account created. Please check your email to verify your address.',
  }
}

export async function verifyEmail(token) {
  const record = await authTokens.findEmailVerificationToken(hashToken(token))

  if (!record || record.used_at || new Date(record.expires_at) < new Date()) {
    throw new AppError(
      400,
      'invalid_token',
      'This verification link is invalid or has expired. Request a new one.',
    )
  }

  await withTransaction(async (client) => {
    await authTokens.markEmailVerificationTokenUsed(record.id, client)
    await users.markEmailVerified(record.user_id, client)
  })

  return { message: 'Your email address has been verified.' }
}

export async function resendVerification(currentUser) {
  if (currentUser.email_verified) {
    throw new AppError(400, 'already_verified', 'Your email address is already verified.')
  }

  await createAndSendVerificationToken(currentUser, { strict: true })

  return { message: 'Verification email sent. Please check your inbox.' }
}

export async function login({ email, password }) {
  const user = await users.findUserByEmail(email)

  if (!user) {
    throw invalidCredentials()
  }

  const passwordMatches = await bcrypt.compare(password, user.password_hash)
  if (!passwordMatches) {
    throw invalidCredentials()
  }

  if (user.account_status === 'suspended') {
    throw new AppError(403, 'account_suspended', 'This account has been suspended.')
  }

  if (user.account_status === 'deleted') {
    throw invalidCredentials()
  }

  const { token: refreshToken, tokenHash } = createToken()
  await sessions.createSession({
    userId: user.id,
    tokenHash,
    expiresAt: refreshTokenExpiry(),
  })

  const profile = await profiles.findProfileByUserId(user.id)

  return {
    user: toUserResponse(user),
    profile,
    accessToken: signAccessToken(user),
    refreshToken,
  }
}

// Rotates the refresh token: the old session is revoked and a new one is
// created in the same transaction.
export async function refresh(refreshToken) {
  if (!refreshToken) {
    throw new AppError(401, 'missing_session', 'Please log in again.')
  }

  const session = await sessions.findSessionByTokenHash(hashToken(refreshToken))

  if (!session || session.revoked_at || new Date(session.expires_at) < new Date()) {
    throw new AppError(401, 'invalid_session', 'Your session has expired. Please log in again.')
  }

  const user = await users.findUserById(session.user_id)

  if (!user) {
    throw new AppError(401, 'invalid_session', 'Your session has expired. Please log in again.')
  }

  if (user.account_status === 'suspended') {
    await sessions.revokeAllSessions(user.id)
    throw new AppError(403, 'account_suspended', 'This account has been suspended.')
  }

  if (user.account_status === 'deleted') {
    throw new AppError(401, 'invalid_session', 'Your session has expired. Please log in again.')
  }

  const { token: newRefreshToken, tokenHash: newTokenHash } = createToken()

  await withTransaction(async (client) => {
    // Only one request can revoke an unused session. If another request
    // already rotated this token, this one fails instead of creating a second
    // valid session from the same token.
    const revoked = await sessions.revokeSession(session.id, client)

    if (revoked === 0) {
      throw new AppError(401, 'invalid_session', 'Your session has expired. Please log in again.')
    }

    await sessions.createSession(
      { userId: user.id, tokenHash: newTokenHash, expiresAt: refreshTokenExpiry() },
      client,
    )
  })

  return {
    user: toUserResponse(user),
    accessToken: signAccessToken(user),
    refreshToken: newRefreshToken,
  }
}

export async function logout(refreshToken) {
  if (refreshToken) {
    const session = await sessions.findSessionByTokenHash(hashToken(refreshToken))
    if (session) {
      await sessions.revokeSession(session.id)
    }
  }

  return { message: 'You have been logged out.' }
}

export async function logoutAll(userId) {
  await sessions.revokeAllSessions(userId)
  return { message: 'You have been logged out on all devices.' }
}

export async function forgotPassword(email) {
  const user = await users.findUserByEmail(email)

  // The response is always the same so it cannot be used to discover which
  // emails have accounts.
  if (user && user.account_status !== 'deleted') {
    const { token, tokenHash } = createToken()

    await withTransaction(async (client) => {
      await authTokens.deleteUnusedPasswordResetTokens(user.id, client)
      await authTokens.createPasswordResetToken(
        { userId: user.id, tokenHash, expiresAt: minutesFromNow(RESET_TOKEN_MINUTES) },
        client,
      )
    })

    try {
      await sendPasswordResetEmail({ to: user.email, token })
    } catch (error) {
      console.error('Could not send password reset email:', error.message)
    }
  }

  return {
    message: 'If an account exists for that email, a reset link has been sent.',
  }
}

// Account self-service: the logged in user changes their own password.
// Every other session is signed out because the old password may be known
// to someone else.
export async function changePassword(userId, { current_password, new_password }) {
  const user = await users.findUserById(userId)

  const passwordMatches = await bcrypt.compare(current_password, user.password_hash)
  if (!passwordMatches) {
    throw new AppError(400, 'invalid_password', 'Your current password is incorrect.')
  }

  const samePassword = await bcrypt.compare(new_password, user.password_hash)
  if (samePassword) {
    throw new AppError(400, 'password_unchanged', 'Your new password must be different.')
  }

  const passwordHash = await bcrypt.hash(new_password, config.bcryptRounds)

  await withTransaction(async (client) => {
    await users.updatePasswordHash(userId, passwordHash, client)
    await sessions.revokeAllSessions(userId, client)
  })

  return { message: 'Your password has been changed. Please log in again.' }
}

// Account self-service: the logged in user changes their own email address.
// The new address starts unverified and must be confirmed before the account
// is active again.
export async function changeEmail(userId, { new_email, password }) {
  const user = await users.findUserById(userId)

  const passwordMatches = await bcrypt.compare(password, user.password_hash)
  if (!passwordMatches) {
    throw new AppError(400, 'invalid_password', 'Your password is incorrect.')
  }

  if (new_email === user.email) {
    throw new AppError(400, 'email_unchanged', 'This is already your email address.')
  }

  const existingUser = await users.findUserByEmail(new_email)
  if (existingUser) {
    throw new AppError(409, 'email_in_use', 'An account with this email already exists.')
  }

  let updated

  try {
    updated = await withTransaction(async (client) => {
      const changedUser = await users.updateEmail(userId, new_email, client)
      await sessions.revokeAllSessions(userId, client)
      return changedUser
    })
  } catch (error) {
    // Another request may claim the email between the check above and this
    // update. The unique index is the final safeguard.
    if (error.code === '23505') {
      throw new AppError(409, 'email_in_use', 'An account with this email already exists.')
    }
    throw error
  }

  await createAndSendVerificationToken(updated)

  return {
    ...toUserResponse(updated),
    message: 'Email address changed. Please check your new inbox to verify it.',
  }
}

// Account self-service: the logged in user deletes their own account.
export async function deleteAccount(userId, { password }) {
  const user = await users.findUserById(userId)

  const passwordMatches = await bcrypt.compare(password, user.password_hash)
  if (!passwordMatches) {
    throw new AppError(400, 'invalid_password', 'Your password is incorrect.')
  }

  await withTransaction(async (client) => {
    await users.setAccountStatus(userId, 'deleted', client)
    await sessions.revokeAllSessions(userId, client)
  })

  return { message: 'Your account has been deleted.' }
}

export async function resetPassword({ token, password }) {
  const record = await authTokens.findPasswordResetToken(hashToken(token))

  if (!record || record.used_at || new Date(record.expires_at) < new Date()) {
    throw new AppError(400, 'invalid_token', 'This reset link is invalid or has expired.')
  }

  const passwordHash = await bcrypt.hash(password, config.bcryptRounds)

  await withTransaction(async (client) => {
    await authTokens.markPasswordResetTokenUsed(record.id, client)
    await users.updatePasswordHash(record.user_id, passwordHash, client)
    await sessions.revokeAllSessions(record.user_id, client)
  })

  return { message: 'Your password has been reset. Please log in with your new password.' }
}
