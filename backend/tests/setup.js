import 'dotenv/config'

// Tests run against a dedicated test database, so development data is never
// touched. The schema is migrated on first use; later processes see it as
// up to date.
process.env.NODE_ENV = 'test'
process.env.CORS_ORIGIN ||= 'http://localhost:5173'

const { pool } = await import('../src/config/database.js')
const { runMigrations } = await import('../src/migrations/migrate.js')

// Safe to run in every test process: an advisory lock and the
// schema_migrations table make repeated calls no-ops.
await runMigrations(pool, { quiet: true })
