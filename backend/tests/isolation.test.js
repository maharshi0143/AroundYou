import './setup.js'
import { after, test } from 'node:test'
import assert from 'node:assert/strict'
import { buildPool, pool } from '../src/config/database.js'

// Proves the test suite cannot read or write development data.
const devPool = buildPool({ connectionString: process.env.DATABASE_URL, max: 1 })

after(async () => {
  await devPool.end()
  await pool.end()
})

test('tests are connected to a database other than the development database', async () => {
  const testDb = await pool.query('select current_database() as database')
  const devDb = await devPool.query('select current_database() as database')

  assert.notEqual(testDb.rows[0].database, devDb.rows[0].database)
})

test('rows written by tests are invisible to the development database', async () => {
  const email = `isolation-${Date.now()}-${Math.random().toString(16).slice(2)}@example.com`

  await pool.query(
    'insert into users (email, password_hash, date_of_birth) values ($1, $2, $3)',
    [email, 'not-a-real-hash', '2000-01-01'],
  )

  const inTest = await pool.query('select 1 from users where email = $1', [email])
  assert.equal(inTest.rowCount, 1, 'test row was not written to the test database')

  const inDev = await devPool.query('select 1 from users where email = $1', [email])
  assert.equal(inDev.rowCount, 0, 'test row leaked into the development database')
})
