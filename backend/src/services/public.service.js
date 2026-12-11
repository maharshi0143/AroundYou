import { pool } from '../config/database.js'

const SUPPORTED_CITIES = ['Bengaluru', 'Hyderabad', 'Vijayawada', 'Mumbai', 'Chennai']

export async function getPublicStats() {
  const [activities, members] = await Promise.all([
    pool.query(
      `select count(*)::int as count
         from activities
        where status = 'published'
          and start_time >= now()`,
    ),
    pool.query(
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
