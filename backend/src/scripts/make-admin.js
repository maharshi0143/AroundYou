import 'dotenv/config'
import { pool } from '../config/database.js'

const email = process.argv[2]?.trim().toLowerCase()

if (!email) {
  console.error('Usage: npm run admin:make -- user@example.com')
  process.exit(1)
}

async function main() {
  const user = await pool.query('select id, email from users where email = $1', [email])

  if (user.rowCount === 0) {
    console.error(`No user found for ${email}`)
    process.exit(1)
  }

  const userId = user.rows[0].id

  await pool.query(
    `insert into user_roles (user_id, role)
     values ($1, 'admin')
     on conflict (user_id, role) do nothing`,
    [userId],
  )

  console.log(`Admin role granted to ${email} (${userId})`)
}

main()
  .catch((error) => {
    console.error('Could not grant admin role:', error.message)
    process.exit(1)
  })
  .finally(async () => {
    await pool.end()
  })
