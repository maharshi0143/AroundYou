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
    ...(needsSsl ? { ssl: { rejectUnauthorized: false } } : {}),
  })
}

export const pool = buildPool()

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
