import { pool } from '../config/database.js'

const PARTICIPANT_FIELDS = `
  ap.user_id, ap.status, ap.joined_at,
  p.full_name, p.city, p.profile_image
`

// Reads the activity row and locks it until the transaction finishes. Every
// change to approved seats goes through this lock so two people cannot take
// the last seat at the same time.
export async function lockActivity(activityId, client) {
  const result = await client.query(
    `select id, host_id, status, start_time, max_participants
       from activities
      where id = $1
        for update`,
    [activityId],
  )
  return result.rows[0] ?? null
}

export async function countApproved(activityId, client) {
  const db = client ?? pool
  const result = await db.query(
    `select count(*)::int as count
       from activity_participants
      where activity_id = $1 and status = 'approved'`,
    [activityId],
  )
  return result.rows[0].count
}

export async function findParticipation(activityId, userId, client) {
  const db = client ?? pool
  const result = await db.query(
    `select id, status, joined_at
       from activity_participants
      where activity_id = $1 and user_id = $2`,
    [activityId, userId],
  )
  return result.rows[0] ?? null
}

// Joining again after leaving or being rejected reuses the same row, because
// the table allows one row per person per activity.
export async function saveParticipation(activityId, userId, status, client) {
  const db = client ?? pool
  const result = await db.query(
    `insert into activity_participants (activity_id, user_id, status)
     values ($1, $2, $3)
     on conflict (activity_id, user_id)
     do update set status = excluded.status, updated_at = now()
     returning user_id, status, joined_at`,
    [activityId, userId, status],
  )
  return result.rows[0]
}

export async function findApprovedParticipants(activityId, client) {
  const db = client ?? pool
  const result = await db.query(
    `select ${PARTICIPANT_FIELDS}
       from activity_participants ap
       join user_profiles p on p.user_id = ap.user_id
      where ap.activity_id = $1 and ap.status = 'approved'
      order by ap.joined_at asc`,
    [activityId],
  )
  return result.rows
}

export async function findPendingRequests(activityId, client) {
  const db = client ?? pool
  const result = await db.query(
    `select ${PARTICIPANT_FIELDS}
       from activity_participants ap
       join user_profiles p on p.user_id = ap.user_id
      where ap.activity_id = $1 and ap.status = 'pending'
      order by ap.joined_at asc`,
    [activityId],
  )
  return result.rows
}

// A block in either direction stops a person from joining the host's
// activity. This is the groundwork for the safety features in milestone 6.
export async function areUsersBlocked(firstUserId, secondUserId, client) {
  const db = client ?? pool
  const result = await db.query(
    `select 1
       from user_blocks
      where (blocker_id = $1 and blocked_id = $2)
         or (blocker_id = $2 and blocked_id = $1)
      limit 1`,
    [firstUserId, secondUserId],
  )
  return result.rowCount > 0
}
