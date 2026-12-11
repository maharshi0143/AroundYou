import { pool } from '../config/database.js'

export async function findBlock(blockerId, blockedId, client) {
  const db = client ?? pool
  const result = await db.query(
    `select id, blocker_id, blocked_id, created_at
       from user_blocks
      where blocker_id = $1 and blocked_id = $2`,
    [blockerId, blockedId],
  )
  return result.rows[0] ?? null
}

export async function createBlock(blockerId, blockedId, client) {
  const db = client ?? pool
  const result = await db.query(
    `insert into user_blocks (blocker_id, blocked_id)
     values ($1, $2)
     on conflict (blocker_id, blocked_id) do nothing
     returning id, blocker_id, blocked_id, created_at`,
    [blockerId, blockedId],
  )

  if (result.rows[0]) {
    return { block: result.rows[0], created: true }
  }

  return { block: await findBlock(blockerId, blockedId, db), created: false }
}

export async function deleteBlock(blockerId, blockedId, client) {
  const db = client ?? pool
  const result = await db.query(
    'delete from user_blocks where blocker_id = $1 and blocked_id = $2',
    [blockerId, blockedId],
  )
  return result.rowCount > 0
}

export async function findReportById(id, client) {
  const db = client ?? pool
  const result = await db.query(
    `select id, reporter_id, reported_user_id, activity_id, message_id,
            report_category, description, status, created_at, updated_at
       from activity_reports
      where id = $1`,
    [id],
  )
  return result.rows[0] ?? null
}

export async function findRecentDuplicateReport(
  { reporterId, reportedUserId, activityId, messageId },
  client,
) {
  const db = client ?? pool
  const result = await db.query(
    `select id
       from activity_reports
      where reporter_id = $1
        and report_category is not null
        and ((reported_user_id = $2) or ($2 is null and reported_user_id is null))
        and ((activity_id = $3) or ($3 is null and activity_id is null))
        and ((message_id = $4) or ($4 is null and message_id is null))
        and created_at >= now() - interval '24 hours'
      limit 1`,
    [reporterId, reportedUserId ?? null, activityId ?? null, messageId ?? null],
  )

  return result.rows[0] ?? null
}

export async function createReport(input, client) {
  const db = client ?? pool
  const result = await db.query(
    `insert into activity_reports
       (reporter_id, reported_user_id, activity_id, message_id, report_category, description)
     values ($1, $2, $3, $4, $5, $6)
     returning id, reporter_id, reported_user_id, activity_id, message_id,
               report_category, description, status, created_at, updated_at`,
    [
      input.reporterId,
      input.reportedUserId ?? null,
      input.activityId ?? null,
      input.messageId ?? null,
      input.reportCategory,
      input.description ?? null,
    ],
  )

  return result.rows[0]
}

export async function listReports({ status, limit }, client) {
  const db = client ?? pool
  const conditions = []
  const values = []

  if (status) {
    values.push(status)
    conditions.push(`status = $${values.length}`)
  }

  values.push(limit)

  const where = conditions.length > 0 ? `where ${conditions.join(' and ')}` : ''

  const result = await db.query(
    `select id, reporter_id, reported_user_id, activity_id, message_id,
            report_category, description, status, created_at, updated_at
       from activity_reports
       ${where}
      order by created_at desc
      limit $${values.length}`,
    values,
  )

  return result.rows
}

export async function updateReportStatus(id, status, client) {
  const db = client ?? pool
  const result = await db.query(
    `update activity_reports
        set status = $1, updated_at = now()
      where id = $2
      returning id, reporter_id, reported_user_id, activity_id, message_id,
                report_category, description, status, created_at, updated_at`,
    [status, id],
  )

  return result.rows[0] ?? null
}

export async function userHasRole(userId, role, client) {
  const db = client ?? pool
  const result = await db.query(
    'select 1 from user_roles where user_id = $1 and role = $2 limit 1',
    [userId, role],
  )
  return result.rowCount > 0
}

export async function addUserRole(userId, role, client) {
  const db = client ?? pool
  await db.query(
    `insert into user_roles (user_id, role)
     values ($1, $2)
     on conflict (user_id, role) do nothing`,
    [userId, role],
  )
}

export async function createAuditLog(
  { actorId, action, targetType, targetId, metadata },
  client,
) {
  const db = client ?? pool
  const result = await db.query(
    `insert into audit_logs (actor_id, action, target_type, target_id, metadata)
     values ($1, $2, $3, $4, $5::jsonb)
     returning id, actor_id, action, target_type, target_id, metadata, created_at`,
    [actorId ?? null, action, targetType ?? null, targetId ?? null, metadata ? JSON.stringify(metadata) : null],
  )

  return result.rows[0]
}
