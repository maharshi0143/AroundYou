import './setup.js'
import { after, test } from 'node:test'
import assert from 'node:assert/strict'
import request from 'supertest'
import { app } from '../src/app.js'
import { pool } from '../src/config/database.js'

after(async () => {
  await pool.end()
})

test('health endpoint reports the database as up', async () => {
  const response = await request(app).get('/api/v1/health')

  assert.equal(response.status, 200)
  assert.deepEqual(response.body, {
    success: true,
    data: { status: 'ok', database: 'up' },
  })
})

test('tests run against the dedicated test database, not the development database', async () => {
  const result = await pool.query('select current_database() as database')
  const testDatabase = new URL(process.env.TEST_DATABASE_URL).pathname.replace(/^\//, '')
  const devDatabase = new URL(process.env.DATABASE_URL).pathname.replace(/^\//, '')

  assert.equal(result.rows[0].database, testDatabase)
  assert.notEqual(result.rows[0].database, devDatabase)
})

test('the initial migration created every Phase 1 table', async () => {
  const result = await pool.query(
    'select table_name from information_schema.tables where table_schema = current_schema()',
  )
  const existing = new Set(result.rows.map((row) => row.table_name))

  const expectedTables = [
    'users',
    'user_profiles',
    'user_roles',
    'refresh_tokens',
    'email_verification_tokens',
    'password_reset_tokens',
    'activity_categories',
    'user_interests',
    'activities',
    'activity_locations',
    'activity_participants',
    'activity_messages',
    'activity_reports',
    'user_blocks',
    'audit_logs',
  ]

  for (const table of expectedTables) {
    assert.ok(existing.has(table), `missing table: ${table}`)
  }
})
