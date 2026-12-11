import 'dotenv/config'
import pg from 'pg'

const { Client } = pg
const apply = process.argv.includes('--apply')
const confirm = process.argv.includes('--confirm') && process.argv.includes('CLEAN_FAKE_ACTIVITIES')
const connectionString = process.env.DATABASE_URL

if (!connectionString) {
  console.error('DATABASE_URL is required')
  process.exit(1)
}

const client = new Client({ connectionString, ssl: connectionString.includes('sslmode=require') ? undefined : { rejectUnauthorized: false } })
await client.connect()

try {
  const { rows } = await client.query(`
    select a.id, a.title, a.description, a.city, a.status, a.created_at, a.activity_image,
           u.email as host_email, p.full_name as host_name
      from activities a
      join users u on u.id = a.host_id
      join user_profiles p on p.user_id = a.host_id
     where (
       u.email ilike '%e2e%' or u.email ilike '%test%' or u.email ilike '%demo%' or u.email ilike '%example%'
       or p.full_name ilike '%e2e%' or p.full_name ilike '%demo%' or p.full_name ilike '%test user%'
       or a.title ilike '%e2e %' or a.title ilike 'test %' or a.title ilike '%demo%'
       or a.description ilike '%lorem ipsum%'
     )
     order by a.created_at desc
  `)

  console.log(`Found ${rows.length} candidate fake/demo activities`)
  for (const row of rows) console.log(JSON.stringify(row))

  if (!apply) {
    console.log('Dry run only. Re-run with --apply --confirm CLEAN_FAKE_ACTIVITIES to delete these rows.')
    process.exit(0)
  }
  if (!confirm) {
    console.error('Refusing to apply without --confirm CLEAN_FAKE_ACTIVITIES')
    process.exit(2)
  }

  const ids = rows.map((r) => r.id)
  if (ids.length === 0) {
    console.log('Nothing to delete.')
    process.exit(0)
  }

  await client.query('begin')
  const delMessages = await client.query('delete from activity_messages where activity_id = any($1::uuid[])', [ids])
  const delParticipants = await client.query('delete from activity_participants where activity_id = any($1::uuid[])', [ids])
  const delLocations = await client.query('delete from activity_locations where activity_id = any($1::uuid[])', [ids])
  const delReports = await client.query(`delete from activity_reports where activity_id = any($1::uuid[])`, [ids])
  const delActivities = await client.query('delete from activities where id = any($1::uuid[])', [ids])
  await client.query('commit')

  console.log(JSON.stringify({
    deleted: {
      messages: delMessages.rowCount,
      participants: delParticipants.rowCount,
      locations: delLocations.rowCount,
      reports: delReports.rowCount,
      activities: delActivities.rowCount,
    },
  }))
} catch (err) {
  await client.query('rollback').catch(() => {})
  console.error(err)
  process.exit(1)
} finally {
  await client.end()
}
