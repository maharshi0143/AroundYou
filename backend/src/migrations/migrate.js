import { readdir, readFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

// SQL files in this folder are applied in filename order.
const migrationsDir = path.dirname(fileURLToPath(import.meta.url))

// A transaction-scoped advisory lock serialises migrations when several
// processes start at once (for example the files of a test run). It is scoped
// to the transaction, so it also works behind a transaction-mode pooler.
const LOCK_KEY = 913001

async function listSqlFiles() {
  const files = await readdir(migrationsDir)
  return files.filter((file) => file.endsWith('.sql')).sort()
}

/**
 * Applies every pending migration in one transaction. Safe to call from
 * several processes at once, and a failure leaves the database unchanged.
 *
 * @param {import('pg').Pool} pool
 * @param {{ quiet?: boolean }} options
 * @returns {Promise<{ applied: number }>}
 */
export async function runMigrations(pool, { quiet = false } = {}) {
  const client = await pool.connect()

  try {
    await client.query('BEGIN')
    await client.query('SELECT pg_advisory_xact_lock($1)', [LOCK_KEY])

    await client.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        name TEXT PRIMARY KEY,
        applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
      )
    `)

    const result = await client.query('SELECT name FROM schema_migrations ORDER BY name')
    const applied = new Set(result.rows.map((row) => row.name))
    const files = await listSqlFiles()
    const pending = files.filter((file) => !applied.has(file))

    for (const file of pending) {
      const sql = await readFile(path.join(migrationsDir, file), 'utf8')
      await client.query(sql)
      await client.query('INSERT INTO schema_migrations (name) VALUES ($1)', [file])

      if (!quiet) console.log(`Applied ${file}`)
    }

    await client.query('COMMIT')

    if (!quiet) {
      console.log(
        pending.length === 0
          ? 'Database is up to date. Nothing to apply.'
          : `Done. Applied ${pending.length} migration(s).`,
      )
    }

    return { applied: pending.length }
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {})
    throw error
  } finally {
    client.release()
  }
}

/**
 * Prints which migrations are applied and which are still pending.
 *
 * @param {import('pg').Pool} pool
 */
export async function migrationStatus(pool) {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      name TEXT PRIMARY KEY,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
    )
  `)

  const appliedResult = await pool.query('SELECT name FROM schema_migrations ORDER BY name')
  const applied = new Set(appliedResult.rows.map((row) => row.name))

  for (const file of await listSqlFiles()) {
    console.log(`${applied.has(file) ? 'applied' : 'pending'}  ${file}`)
  }
}
