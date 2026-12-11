import { pool } from '../config/database.js'

// The sender's name and photo are joined in once so every message response
// has the same shape.
const MESSAGE_SELECT = `
  select m.id, m.activity_id, m.sender_id, m.message, m.is_deleted, m.created_at,
         p.full_name as sender_name, p.profile_image as sender_image
    from activity_messages m
    join user_profiles p on p.user_id = m.sender_id
`

export async function createMessage({ activityId, senderId, message }, client) {
  const db = client ?? pool
  const result = await db.query(
    `insert into activity_messages (activity_id, sender_id, message)
     values ($1, $2, $3)
     returning id`,
    [activityId, senderId, message],
  )

  return findMessageById(result.rows[0].id, db)
}

export async function findMessageById(id, client) {
  const db = client ?? pool
  const result = await db.query(`${MESSAGE_SELECT} where m.id = $1`, [id])
  return result.rows[0] ?? null
}

// Newest messages come first. The cursor points at the oldest message the
// caller already has, so the next request returns the messages before it.
export async function listMessages({ activityId, cursor, limit }, client) {
  const db = client ?? pool
  const conditions = ['m.activity_id = $1']
  const values = [activityId]

  if (cursor) {
    values.push(cursor.createdAt)
    const createdIndex = values.length
    values.push(cursor.id)
    const idIndex = values.length
    conditions.push(
      `(m.created_at, m.id) < ($${createdIndex}::timestamptz, $${idIndex}::uuid)`,
    )
  }

  values.push(limit + 1)

  const result = await db.query(
    `${MESSAGE_SELECT}
      where ${conditions.join(' and ')}
      order by m.created_at desc, m.id desc
      limit $${values.length}`,
    values,
  )

  return result.rows
}

// Messages are never removed from the table. The text is hidden instead, so
// the conversation stays in order and moderators can still see that a message
// existed.
export async function softDeleteMessage(id, client) {
  const db = client ?? pool
  const result = await db.query(
    `update activity_messages
        set is_deleted = true, deleted_at = now()
      where id = $1 and is_deleted = false`,
    [id],
  )
  return result.rowCount > 0
}
