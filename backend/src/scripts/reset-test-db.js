import 'dotenv/config'
import pg from 'pg'

// Recreates the dedicated test database from scratch so `npm test` starts on a
// clean slate. tests/setup.js runs the migrations afterwards.

const SAFE_DATABASE_NAME = /^[a-z][a-z0-9_]*$/

function databaseName(url) {
  return decodeURIComponent(new URL(url).pathname.replace(/^\//, ''))
}

function adminUrl(url) {
  const parsed = new URL(url)
  parsed.pathname = '/postgres'
  return parsed.toString()
}

const testUrl = process.env.TEST_DATABASE_URL
const devUrl = process.env.DATABASE_URL

if (!testUrl) {
  console.error(
    'TEST_DATABASE_URL is required. Point it at a dedicated test database ' +
      '(never the development database).',
  )
  process.exit(1)
}

const testDatabase = databaseName(testUrl)

if (!SAFE_DATABASE_NAME.test(testDatabase) || !testDatabase.endsWith('_test')) {
  console.error(`Refusing to reset unsafe database name: ${testDatabase}`)
  process.exit(1)
}

if (devUrl && databaseName(devUrl) === testDatabase) {
  console.error('TEST_DATABASE_URL must not point at the development database')
  process.exit(1)
}

const pool = new pg.Pool({
  connectionString: adminUrl(testUrl),
  max: 1,
  ...(testUrl.includes('sslmode=') ? {} : { ssl: { rejectUnauthorized: false } }),
})

try {
  // Drop any connections left over from an interrupted run, otherwise the
  // database cannot be dropped.
  try {
    await pool.query(
      `select pg_terminate_backend(pid) from pg_stat_activity
       where datname = $1 and pid <> pg_backend_pid()`,
      [testDatabase],
    )
  } catch (error) {
    // On hosted Postgres (e.g. Neon) the role may lack permission to terminate
    // some backends; continue and let DROP fail with a clear error if needed.
    console.warn('Warning: could not terminate existing test DB sessions:', error.message)
  }

  await pool.query(`DROP DATABASE IF EXISTS "${testDatabase}" WITH (FORCE)`)
  await pool.query(`CREATE DATABASE "${testDatabase}"`)
  console.log(`Reset test database "${testDatabase}".`)
} catch (error) {
  // Fallback for Postgres versions that do not support DROP ... WITH (FORCE).
  if (String(error.message || '').includes('syntax error')) {
    try {
      await pool.query(`DROP DATABASE IF EXISTS "${testDatabase}"`)
      await pool.query(`CREATE DATABASE "${testDatabase}"`)
      console.log(`Reset test database "${testDatabase}".`)
    } catch (inner) {
      console.error('Could not reset the test database:', inner.message)
      process.exitCode = 1
    }
  } else {
    console.error('Could not reset the test database:', error.message)
    process.exitCode = 1
  }
} finally {
  await pool.end()
}
