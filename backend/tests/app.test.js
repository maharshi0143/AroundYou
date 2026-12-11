import './setup.js'
import { after, test } from 'node:test'
import assert from 'node:assert/strict'
import request from 'supertest'
import { app } from '../src/app.js'
import { pool } from '../src/config/database.js'

after(async () => {
  await pool.end()
})

test('unknown route returns a 404 in the standard error shape', async () => {
  const response = await request(app).get('/api/v1/does-not-exist')

  assert.equal(response.status, 404)
  assert.equal(response.body.success, false)
  assert.equal(response.body.error.code, 'not_found')
})

test('invalid JSON body returns a 400', async () => {
  const response = await request(app)
    .post('/api/v1/health')
    .set('Content-Type', 'application/json')
    .send('{ not json')

  assert.equal(response.status, 400)
  assert.equal(response.body.success, false)
  assert.equal(response.body.error.code, 'invalid_json')
})
