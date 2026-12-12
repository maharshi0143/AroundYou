import pg from 'pg'
import { config } from './environment.js'

const { Pool } = pg

/**
 * Builds a pg Pool.
 *
 * @param {{ connectionString?: string, max?: number }} options
 */
export function buildPool({ connectionString = config.databaseUrl, max = 5 } = {}) {
  // Neon connection strings include sslmode=require, so pg handles SSL from the
  // URL. If a URL without sslmode is used (for example a local database), we do
  // not force SSL.
  const needsSsl = !connectionString.includes('sslmode=')

  return new Pool({
    connectionString,
    max,
    // Hosted Postgres (Render/Neon) can drop idle sockets; keepalive and
    // bounded timeouts make stale connections fail fast and recover cleanly.
    keepAlive: true,
    keepAliveInitialDelayMillis: 10_000,
    connectionTimeoutMillis: 10_000,
    idleTimeoutMillis: 30_000,
    ...(needsSsl ? { ssl: { rejectUnauthorized: false } } : {}),
  })
}

export const pool = buildPool()

pool.on('error', (err) => {
  // An idle client in the pool can be terminated by the DB/network after idle
  // periods. Log it; the next query will acquire a fresh connection.
  console.error('[db] unexpected idle client error', err.message)
})

// Checks that the database can be reached. Used by the health endpoint.
export async function checkDatabase() {
  await pool.query('SELECT 1')
}

// Runs `work` inside a transaction using one client and returns its result.
export async function withTransaction(work) {
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    const result = await work(client)
    await client.query('COMMIT')
    return result
  } catch (error) {
    await client.query('ROLLBACK')
    throw error
  } finally {
    client.release()
  }
}
