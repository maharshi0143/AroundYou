import 'dotenv/config'
import { pool } from '../config/database.js'

async function main() {
  const refresh = await pool.query(
    `delete from refresh_tokens
      where revoked_at is not null or expires_at < now()`,
  )

  const verify = await pool.query(
    `delete from email_verification_tokens
      where used_at is not null or expires_at < now()`,
  )

  const reset = await pool.query(
    `delete from password_reset_tokens
      where used_at is not null or expires_at < now()`,
  )

  console.log(`Removed ${refresh.rowCount} old refresh tokens`)
  console.log(`Removed ${verify.rowCount} old email verification tokens`)
  console.log(`Removed ${reset.rowCount} old password reset tokens`)
}

main()
  .catch((error) => {
    console.error('Cleanup failed:', error.message)
    process.exit(1)
  })
  .finally(async () => {
    await pool.end()
  })
