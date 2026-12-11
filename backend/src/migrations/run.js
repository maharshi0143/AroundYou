import { pool } from '../config/database.js'
import { migrationStatus, runMigrations } from './migrate.js'

const command = process.argv[2]

try {
  if (command === 'status') {
    await migrationStatus(pool)
  } else {
    await runMigrations(pool)
  }
} catch (error) {
  console.error('Migration failed:', error.message)
  process.exitCode = 1
} finally {
  await pool.end()
}
