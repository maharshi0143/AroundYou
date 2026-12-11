import './setup.js'
import test, { before, after } from 'node:test'
import assert from 'node:assert/strict'
import request from 'supertest'
import { app } from '../src/app.js'
import { config } from '../src/config/environment.js'
import { pool } from '../src/config/database.js'

const originalFetch = global.fetch
const originalTurnstile = { ...config.turnstile }

function setTurnstile({ enabled = true, secretKey = 'test-secret' } = {}) {
  config.turnstile.enabled = enabled
  config.turnstile.secretKey = secretKey
  config.turnstile.verifyUrl = 'https://turnstile.test/verify'
}

before(() => {
  setTurnstile()
})

after(async () => {
  global.fetch = originalFetch
  Object.assign(config.turnstile, originalTurnstile)
  await pool.end()
})

test('register requires a turnstile token when turnstile is enabled', async () => {
  global.fetch = async () => {
    throw new Error('fetch should not be called when token is missing')
  }

  const response = await request(app).post('/api/v1/auth/register').send({
    email: 'turnstile-missing@example.com',
    password: 'password123',
    full_name: 'Test User',
    date_of_birth: '2000-01-01',
    gender: 'male',
    city: 'Pune',
  })

  assert.equal(response.status, 400)
  assert.equal(response.body.error.code, 'turnstile_required')
})

test('register rejects when turnstile verification fails', async () => {
  global.fetch = async () => ({
    ok: true,
    json: async () => ({ success: false, 'error-codes': ['invalid-input-response'] }),
  })

  const response = await request(app).post('/api/v1/auth/register').send({
    turnstile_token: 'bad-token',
    email: 'turnstile-fail@example.com',
    password: 'password123',
    full_name: 'Test User',
    date_of_birth: '2000-01-01',
    gender: 'male',
    city: 'Pune',
  })

  assert.equal(response.status, 400)
  assert.equal(response.body.error.code, 'turnstile_failed')
})

test('register accepts request when turnstile verification passes', async () => {
  const calls = []
  global.fetch = async (url, options) => {
    calls.push({ url, options })
    return {
      ok: true,
      json: async () => ({ success: true }),
    }
  }

  const email = `turnstile-pass-${Date.now()}@example.com`
  const response = await request(app).post('/api/v1/auth/register').send({
    turnstile_token: 'good-token',
    email,
    password: 'password123',
    full_name: 'Turnstile Pass',
    date_of_birth: '2000-01-01',
    gender: 'female',
    city: 'Pune',
  })

  assert.equal(response.status, 201, JSON.stringify(response.body))
  assert.equal(calls.length, 1)
  assert.equal(calls[0].url, 'https://turnstile.test/verify')
  assert.match(String(calls[0].options.body), /secret=test-secret/)
  assert.match(String(calls[0].options.body), /response=good-token/)

  await pool.query('delete from users where email = $1', [email])
})

test('register returns 503 when the turnstile service cannot be reached', async () => {
  global.fetch = async () => {
    throw new Error('connect ECONNREFUSED 127.0.0.1:443')
  }

  const response = await request(app).post('/api/v1/auth/register').send({
    turnstile_token: 'any-token',
    email: 'turnstile-network@example.com',
    password: 'password123',
    full_name: 'Test User',
    date_of_birth: '2000-01-01',
    gender: 'male',
    city: 'Pune',
  })

  assert.equal(response.status, 503, JSON.stringify(response.body))
  assert.equal(response.body.error.code, 'turnstile_unavailable')
})

test('forgot-password also uses turnstile when enabled', async () => {
  global.fetch = async () => ({
    ok: true,
    json: async () => ({ success: false }),
  })

  const response = await request(app).post('/api/v1/auth/forgot-password').send({
    email: 'nobody@example.com',
    turnstile_token: 'bad-token',
  })

  assert.equal(response.status, 400)
  assert.equal(response.body.error.code, 'turnstile_failed')
})
