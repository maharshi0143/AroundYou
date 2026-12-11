import { pool } from '../config/database.js'

const USER_FIELDS =
  'id, email, password_hash, email_verified, date_of_birth, account_status, created_at, updated_at'

export async function findUserByEmail(email) {
  const result = await pool.query(`select ${USER_FIELDS} from users where email = $1`, [email])
  return result.rows[0] ?? null
}

export async function findUserById(id, client) {
  const db = client ?? pool
  const result = await db.query(`select ${USER_FIELDS} from users where id = $1`, [id])
  return result.rows[0] ?? null
}

export async function createUser({ email, passwordHash, dateOfBirth }, client) {
  const db = client ?? pool
  const result = await db.query(
    `insert into users (email, password_hash, date_of_birth)
     values ($1, $2, $3)
     returning id, email, email_verified, date_of_birth, account_status, created_at`,
    [email, passwordHash, dateOfBirth],
  )
  return result.rows[0]
}

export async function markEmailVerified(userId, client) {
  const db = client ?? pool
  await db.query(
    `update users
     set email_verified = true,
         account_status = case when account_status = 'unverified' then 'active' else account_status end,
         updated_at = now()
     where id = $1`,
    [userId],
  )
}

export async function updatePasswordHash(userId, passwordHash, client) {
  const db = client ?? pool
  await db.query(
    'update users set password_hash = $1, updated_at = now() where id = $2',
    [passwordHash, userId],
  )
}

export async function setAccountStatus(userId, accountStatus, client) {
  const db = client ?? pool
  const result = await db.query(
    `update users
        set account_status = $1, updated_at = now()
      where id = $2
      returning id, email, email_verified, account_status, created_at`,
    [accountStatus, userId],
  )
  return result.rows[0] ?? null
}

export async function updateEmail(userId, email, client) {
  const db = client ?? pool
  const result = await db.query(
    `update users
        set email = $1,
            email_verified = false,
            account_status = case
              when account_status = 'active' then 'unverified'
              else account_status
            end,
            updated_at = now()
      where id = $2
      returning id, email, email_verified, account_status, created_at`,
    [email, userId],
  )
  return result.rows[0] ?? null
}
