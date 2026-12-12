import { pool } from '../config/database.js'

const SUPPORTED_CITIES = ['Bengaluru', 'Hyderabad', 'Vijayawada', 'Mumbai', 'Chennai']

function isTransientDbError(error) {
  const code = error?.code || ''
  const message = String(error?.message || '').toLowerCase()
  return (
    code === 'ECONNRESET' ||
    code === 'ETIMEDOUT' ||
    code === 'EPIPE' ||
    code === '57P01' || // admin_shutdown
    code === '57P03' || // cannot_connect_now
    message.includes('connection terminated unexpectedly') ||
    message.includes('connection terminated') ||
    message.includes('terminating connection')
  )
}

async function queryWithRetry(text, retries = 1) {
  let lastError
  for (let attempt = 0; attempt <= retries; attempt += 1) {
    try {
      return await pool.query(text)
    } catch (error) {
      lastError = error
      if (attempt >= retries || !isTransientDbError(error)) throw error
    }
  }
  throw lastError
}

export async function getPublicStats() {
  const [activities, members] = await Promise.all([
    queryWithRetry(
      `select count(*)::int as count
         from activities
        where status = 'published'
          and start_time >= now()`,
    ),
    queryWithRetry(
      `select count(*)::int as count
         from users
        where account_status in ('active', 'unverified')`,
    ),
  ])

  return {
    active_activities: activities.rows[0]?.count ?? 0,
    members: members.rows[0]?.count ?? 0,
    cities: SUPPORTED_CITIES.length,
    supported_cities: SUPPORTED_CITIES,
    generated_at: new Date().toISOString(),
  }
}
