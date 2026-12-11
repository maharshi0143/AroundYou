import { pool } from '../config/database.js'

export async function createEmailVerificationToken({ userId, tokenHash, expiresAt }, client) {
  const db = client ?? pool
  await db.query(
    `insert into email_verification_tokens (user_id, token_hash, expires_at)
     values ($1, $2, $3)`,
    [userId, tokenHash, expiresAt],
  )
}

// Older verification links stop working when a new one is requested.
export async function deleteUnusedEmailVerificationTokens(userId, client) {
  const db = client ?? pool
  await db.query(
    'delete from email_verification_tokens where user_id = $1 and used_at is null',
    [userId],
  )
}

export async function findEmailVerificationToken(tokenHash, client) {
  const db = client ?? pool
  const result = await db.query(
    `select id, user_id, expires_at, used_at
     from email_verification_tokens
     where token_hash = $1`,
    [tokenHash],
  )
  return result.rows[0] ?? null
}

export async function markEmailVerificationTokenUsed(id, client) {
  const db = client ?? pool
  await db.query('update email_verification_tokens set used_at = now() where id = $1', [id])
}

export async function createPasswordResetToken({ userId, tokenHash, expiresAt }, client) {
  const db = client ?? pool
  await db.query(
    `insert into password_reset_tokens (user_id, token_hash, expires_at)
     values ($1, $2, $3)`,
    [userId, tokenHash, expiresAt],
  )
}

export async function deleteUnusedPasswordResetTokens(userId, client) {
  const db = client ?? pool
  await db.query('delete from password_reset_tokens where user_id = $1 and used_at is null', [userId])
}

export async function findPasswordResetToken(tokenHash, client) {
  const db = client ?? pool
  const result = await db.query(
    `select id, user_id, expires_at, used_at
     from password_reset_tokens
     where token_hash = $1`,
    [tokenHash],
  )
  return result.rows[0] ?? null
}

export async function markPasswordResetTokenUsed(id, client) {
  const db = client ?? pool
  await db.query('update password_reset_tokens set used_at = now() where id = $1', [id])
}
