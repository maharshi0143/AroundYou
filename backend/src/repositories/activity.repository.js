import { pool } from '../config/database.js'

// One shared select keeps the list, detail and "my activities" responses
// identical. The approved count is read live from the participants table.
const ACTIVITY_SELECT = `
  select a.id, a.host_id, a.category_id, a.title, a.description, a.activity_image,
         a.city, a.start_time, a.end_time, a.timezone, a.max_participants,
         a.joining_method, a.status, a.created_at, a.updated_at,
         c.name as category_name,
         p.full_name as host_name, p.city as host_city, p.profile_image as host_image,
         (select count(*)::int
            from activity_participants ap
           where ap.activity_id = a.id and ap.status = 'approved') as approved_count
    from activities a
    join activity_categories c on c.id = a.category_id
    join user_profiles p on p.user_id = a.host_id
`

// Columns the host is allowed to change through the update endpoint.
const UPDATABLE_COLUMNS = [
  'category_id',
  'title',
  'description',
  'activity_image',
  'city',
  'start_time',
  'end_time',
  'timezone',
  'max_participants',
  'joining_method',
  'status',
]

export async function createActivity(
  {
    hostId,
    categoryId,
    title,
    description,
    activityImage,
    city,
    startTime,
    endTime,
    timezone,
    maxParticipants,
    joiningMethod,
    status,
  },
  client,
) {
  const db = client ?? pool
  const result = await db.query(
    `insert into activities
       (host_id, category_id, title, description, activity_image, city,
        start_time, end_time, timezone, max_participants, joining_method, status)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
     returning id`,
    [
      hostId,
      categoryId,
      title,
      description,
      activityImage ?? null,
      city,
      startTime,
      endTime ?? null,
      timezone,
      maxParticipants,
      joiningMethod,
      status,
    ],
  )

  return findActivityById(result.rows[0].id, db)
}

export async function findActivityById(id, client) {
  const db = client ?? pool
  const result = await db.query(`${ACTIVITY_SELECT} where a.id = $1`, [id])
  return result.rows[0] ?? null
}

export async function findActivitiesByHost(hostId, client) {
  const db = client ?? pool
  const result = await db.query(
    `${ACTIVITY_SELECT} where a.host_id = $1 order by a.start_time desc`,
    [hostId],
  )
  return result.rows
}

// Discovery only returns published activities that have not started. The
// caller adds its filters, then appends one extra row to detect a next page.
export async function findActivities(
  { city, categoryId, date, search, availableOnly, cursor, limit },
  client,
) {
  const db = client ?? pool
  const conditions = ["a.status = 'published'", 'a.start_time >= now()']
  const values = []

  if (city) {
    values.push(city)
    conditions.push(`lower(a.city) = lower($${values.length})`)
  }

  if (categoryId) {
    values.push(categoryId)
    conditions.push(`a.category_id = $${values.length}`)
  }

  if (date) {
    values.push(date)
    conditions.push(`(a.start_time at time zone a.timezone)::date = $${values.length}::date`)
  }

  if (search) {
    values.push(`%${search}%`)
    conditions.push(`(a.title ilike $${values.length} or a.description ilike $${values.length})`)
  }

  if (availableOnly) {
    conditions.push(
      `(select count(*) from activity_participants ap
         where ap.activity_id = a.id and ap.status = 'approved') < a.max_participants`,
    )
  }

  if (cursor) {
    values.push(cursor.startTime)
    const startIndex = values.length
    values.push(cursor.id)
    const idIndex = values.length
    conditions.push(`(a.start_time, a.id) > ($${startIndex}::timestamptz, $${idIndex}::uuid)`)
  }

  values.push(limit + 1)

  const result = await db.query(
    `${ACTIVITY_SELECT}
      where ${conditions.join(' and ')}
      order by a.start_time asc, a.id asc
      limit $${values.length}`,
    values,
  )

  return result.rows
}

export async function updateActivity(id, changes, client) {
  const db = client ?? pool
  const entries = Object.entries(changes).filter(([field]) => UPDATABLE_COLUMNS.includes(field))

  if (entries.length === 0) {
    return findActivityById(id, db)
  }

  const setClauses = entries.map(([field], index) => `${field} = $${index + 1}`)
  const values = entries.map(([, value]) => value)
  values.push(id)

  await db.query(
    `update activities
        set ${setClauses.join(', ')}, updated_at = now()
      where id = $${values.length}`,
    values,
  )

  return findActivityById(id, db)
}

export async function setActivityStatus(id, status, client) {
  const db = client ?? pool
  await db.query('update activities set status = $1, updated_at = now() where id = $2', [
    status,
    id,
  ])
  return findActivityById(id, db)
}

export async function createLocation(
  { activityId, placeName, address, latitude, longitude, locationInstructions },
  client,
) {
  const db = client ?? pool
  await db.query(
    `insert into activity_locations
       (activity_id, place_name, address, latitude, longitude, location_instructions)
     values ($1, $2, $3, $4, $5, $6)`,
    [activityId, placeName, address, latitude, longitude, locationInstructions ?? null],
  )
}

export async function updateLocation(
  activityId,
  { placeName, address, latitude, longitude, locationInstructions },
  client,
) {
  const db = client ?? pool
  await db.query(
    `update activity_locations
        set place_name = $1, address = $2, latitude = $3, longitude = $4,
            location_instructions = $5, updated_at = now()
      where activity_id = $6`,
    [placeName, address, latitude, longitude, locationInstructions ?? null, activityId],
  )
}

export async function findLocationByActivityId(activityId, client) {
  const db = client ?? pool
  const result = await db.query(
    `select place_name, address, latitude, longitude, location_instructions
       from activity_locations
      where activity_id = $1`,
    [activityId],
  )
  return result.rows[0] ?? null
}

export async function findParticipantStatus(activityId, userId, client) {
  const db = client ?? pool
  const result = await db.query(
    `select status from activity_participants where activity_id = $1 and user_id = $2`,
    [activityId, userId],
  )
  return result.rows[0]?.status ?? null
}

export async function deleteActivity(id, client) {
  const db = client ?? pool
  const result = await db.query('delete from activities where id = $1 returning id', [id])
  return result.rows[0] ?? null
}
