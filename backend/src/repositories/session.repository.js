import { pool } from '../config/database.js'

export async function createSession({ userId, tokenHash, expiresAt }, client) {
  const db = client ?? pool
  await db.query(
    `insert into refresh_tokens (user_id, token_hash, expires_at)
     values ($1, $2, $3)`,
    [userId, tokenHash, expiresAt],
  )
}

export async function findSessionByTokenHash(tokenHash, client) {
  const db = client ?? pool
  const result = await db.query(
    `select id, user_id, expires_at, revoked_at
     from refresh_tokens
     where token_hash = $1`,
    [tokenHash],
  )
  return result.rows[0] ?? null
}

export async function revokeSession(id, client) {
  const db = client ?? pool
  const result = await db.query(
    'update refresh_tokens set revoked_at = now() where id = $1 and revoked_at is null',
    [id],
  )
  // Returns how many sessions were actually revoked (0 or 1), so callers can
  // detect a token that was already used.
  return result.rowCount
}

// Used on logout and on security events such as a password reset.
export async function revokeAllSessions(userId, client) {
  const db = client ?? pool
  await db.query(
    'update refresh_tokens set revoked_at = now() where user_id = $1 and revoked_at is null',
    [userId],
  )
}
