import { pool } from '../config/database.js'

const PROFILE_FIELDS =
  'id, user_id, full_name, gender, city, bio, profile_image, created_at, updated_at'

// Columns a user is allowed to change through the profile endpoint.
const UPDATABLE_COLUMNS = ['full_name', 'gender', 'city', 'bio', 'profile_image']

export async function createProfile({ userId, fullName, gender, city }, client) {
  const db = client ?? pool
  const result = await db.query(
    `insert into user_profiles (user_id, full_name, gender, city)
     values ($1, $2, $3, $4)
     returning ${PROFILE_FIELDS}`,
    [userId, fullName, gender, city],
  )
  return result.rows[0]
}

export async function findProfileByUserId(userId, client) {
  const db = client ?? pool
  const result = await db.query(`select ${PROFILE_FIELDS} from user_profiles where user_id = $1`, [
    userId,
  ])
  return result.rows[0] ?? null
}

export async function updateProfile(userId, changes, client) {
  const db = client ?? pool

  // Only known columns can reach the SQL. Field names are not taken from
  // user input directly.
  const entries = Object.entries(changes).filter(([field]) => UPDATABLE_COLUMNS.includes(field))

  if (entries.length === 0) {
    return findProfileByUserId(userId, db)
  }

  const setClauses = entries.map(([field], index) => `${field} = $${index + 1}`)
  const values = entries.map(([, value]) => value)
  values.push(userId)

  await db.query(
    `update user_profiles
     set ${setClauses.join(', ')}, updated_at = now()
     where user_id = $${values.length}`,
    values,
  )

  return findProfileByUserId(userId, db)
}

export async function replaceInterests(userId, categoryIds, client) {
  const db = client ?? pool

  await db.query('delete from user_interests where user_id = $1', [userId])

  if (categoryIds.length > 0) {
    await db.query(
      `insert into user_interests (user_id, category_id)
       select $1, unnest($2::uuid[])`,
      [userId, categoryIds],
    )
  }
}

export async function findInterests(userId, client) {
  const db = client ?? pool
  const result = await db.query(
    `select c.id, c.name
     from user_interests ui
     join activity_categories c on c.id = ui.category_id
     where ui.user_id = $1
     order by c.name`,
    [userId],
  )
  return result.rows
}

// Returns the subset of the given ids that exist as categories.
export async function findExistingCategoryIds(categoryIds, client) {
  const db = client ?? pool
  const result = await db.query(
    'select id from activity_categories where id = any($1::uuid[])',
    [categoryIds],
  )
  return result.rows.map((row) => row.id)
}
