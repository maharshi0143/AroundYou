import { pool } from '../config/database.js'

const CATEGORY_FIELDS = 'id, name, description'

export async function findAllCategories(client) {
  const db = client ?? pool
  const result = await db.query(
    `select ${CATEGORY_FIELDS} from activity_categories order by name`,
  )
  return result.rows
}

export async function findCategoryById(id, client) {
  const db = client ?? pool
  const result = await db.query(
    `select ${CATEGORY_FIELDS} from activity_categories where id = $1`,
    [id],
  )
  return result.rows[0] ?? null
}
