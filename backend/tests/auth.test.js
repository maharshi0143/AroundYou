import './setup.js'
import test, { after } from 'node:test'
import assert from 'node:assert/strict'
import request from 'supertest'
import { app } from '../src/app.js'
import { pool } from '../src/config/database.js'
import { outbox } from '../src/services/email.service.js'

const PREFIX = 'm2-auth'
const PASSWORD = 'password123'
const NEW_PASSWORD = 'newpassword456'

const suffix = `${Date.now()}-${Math.floor(Math.random() * 10000)}`
const email = `${PREFIX}-${suffix}@example.com`

function lastEmailTo(address) {
  const matches = outbox.filter((message) => message.to === address)
  return matches[matches.length - 1]
}

function tokenFromEmail(message) {
  const match = message.text.match(/token=([a-f0-9]+)/)
  assert.ok(match, 'email should contain a token link')
  return match[1]
}

function registerPayload(overrides = {}) {
  return {
    email,
    password: PASSWORD,
    full_name: 'Test Person',
    date_of_birth: '2000-01-01',
    gender: 'prefer_not_to_say',
    city: 'Pune',
    ...overrides,
  }
}

function refreshCookieFrom(response) {
  const cookies = response.headers['set-cookie'] || []
  const cookie = cookies.find((value) => value.startsWith('refresh_token='))
  assert.ok(cookie, 'response should set a refresh cookie')
  return cookie.split(';')[0]
}

let registeredUserId

after(async () => {
  await pool.query(`delete from users where email like '${PREFIX}-%'`)
  await pool.end()
})

test('register creates an unverified account and sends a verification email', async () => {
  const response = await request(app).post('/api/v1/auth/register').send(registerPayload())

  assert.equal(response.status, 201)
  assert.equal(response.body.success, true)
  assert.equal(response.body.data.user.email, email)
  assert.equal(response.body.data.user.email_verified, false)
  assert.equal(response.body.data.user.account_status, 'unverified')
  assert.equal(response.body.data.user.password_hash, undefined)

  registeredUserId = response.body.data.user.id

  const message = lastEmailTo(email)
  assert.ok(message, 'a verification email should be queued')
  assert.match(message.subject, /Verify/i)
})

test('register rejects an email that is already in use', async () => {
  const response = await request(app).post('/api/v1/auth/register').send(registerPayload())

  assert.equal(response.status, 409)
  assert.equal(response.body.error.code, 'email_in_use')
})

test('register rejects users under 18', async () => {
  const recentYear = new Date().getUTCFullYear() - 10

  const response = await request(app)
    .post('/api/v1/auth/register')
    .send(registerPayload({ email: `${PREFIX}-child-${suffix}@example.com`, date_of_birth: `${recentYear}-01-01` }))

  assert.equal(response.status, 400)
  assert.equal(response.body.error.code, 'age_restricted')
})

test('register rejects invalid input with field details', async () => {
  const response = await request(app)
    .post('/api/v1/auth/register')
    .send({ email: 'not-an-email', password: 'short' })

  assert.equal(response.status, 400)
  assert.equal(response.body.error.code, 'validation_error')
  assert.ok(Array.isArray(response.body.error.details))
  assert.ok(response.body.error.details.length > 0)
})

test('login rejects a wrong password', async () => {
  const response = await request(app)
    .post('/api/v1/auth/login')
    .send({ email, password: 'wrong-password' })

  assert.equal(response.status, 401)
  assert.equal(response.body.error.code, 'invalid_credentials')
})

test('login succeeds before email verification and sets a refresh cookie', async () => {
  const response = await request(app).post('/api/v1/auth/login').send({ email, password: PASSWORD })

  assert.equal(response.status, 200)
  assert.ok(response.body.data.access_token)
  assert.equal(response.body.data.user.email_verified, false)
  assert.equal(response.body.data.profile.city, 'Pune')
  refreshCookieFrom(response)
})

test('verify email activates the account and cannot be reused', async () => {
  const message = lastEmailTo(email)
  const token = tokenFromEmail(message)

  const first = await request(app).post('/api/v1/auth/verify-email').send({ token })
  assert.equal(first.status, 200)

  const second = await request(app).post('/api/v1/auth/verify-email').send({ token })
  assert.equal(second.status, 400)
  assert.equal(second.body.error.code, 'invalid_token')

  const login = await request(app).post('/api/v1/auth/login').send({ email, password: PASSWORD })
  assert.equal(login.status, 200)
  assert.equal(login.body.data.user.email_verified, true)
  assert.equal(login.body.data.user.account_status, 'active')
})

test('an invalid verification token is rejected', async () => {
  const response = await request(app)
    .post('/api/v1/auth/verify-email')
    .send({ token: 'a'.repeat(64) })

  assert.equal(response.status, 400)
  assert.equal(response.body.error.code, 'invalid_token')
})

test('resend verification is blocked once the email is verified', async () => {
  const login = await request(app).post('/api/v1/auth/login').send({ email, password: PASSWORD })
  const accessToken = login.body.data.access_token

  const response = await request(app)
    .post('/api/v1/auth/resend-verification')
    .set('Authorization', `Bearer ${accessToken}`)

  assert.equal(response.status, 400)
  assert.equal(response.body.error.code, 'already_verified')
})

test('refresh rotates the token and rejects the old one', async () => {
  const login = await request(app).post('/api/v1/auth/login').send({ email, password: PASSWORD })
  const oldCookie = refreshCookieFrom(login)

  const first = await request(app).post('/api/v1/auth/refresh').set('Cookie', oldCookie)
  assert.equal(first.status, 200)
  assert.ok(first.body.data.access_token)
  refreshCookieFrom(first)

  const reuse = await request(app).post('/api/v1/auth/refresh').set('Cookie', oldCookie)
  assert.equal(reuse.status, 401)
  assert.equal(reuse.body.error.code, 'invalid_session')
})

test('refresh without a cookie is rejected', async () => {
  const response = await request(app).post('/api/v1/auth/refresh')

  assert.equal(response.status, 401)
  assert.equal(response.body.error.code, 'missing_session')
})

test('logout revokes the refresh session', async () => {
  const login = await request(app).post('/api/v1/auth/login').send({ email, password: PASSWORD })
  const cookie = refreshCookieFrom(login)

  const logout = await request(app).post('/api/v1/auth/logout').set('Cookie', cookie)
  assert.equal(logout.status, 200)

  const refresh = await request(app).post('/api/v1/auth/refresh').set('Cookie', cookie)
  assert.equal(refresh.status, 401)
})

test('logout-all revokes every session for the user', async () => {
  const firstLogin = await request(app).post('/api/v1/auth/login').send({ email, password: PASSWORD })
  const secondLogin = await request(app).post('/api/v1/auth/login').send({ email, password: PASSWORD })

  const response = await request(app)
    .post('/api/v1/auth/logout-all')
    .set('Authorization', `Bearer ${firstLogin.body.data.access_token}`)

  assert.equal(response.status, 200)

  const firstRefresh = await request(app)
    .post('/api/v1/auth/refresh')
    .set('Cookie', refreshCookieFrom(firstLogin))
  const secondRefresh = await request(app)
    .post('/api/v1/auth/refresh')
    .set('Cookie', refreshCookieFrom(secondLogin))

  assert.equal(firstRefresh.status, 401)
  assert.equal(secondRefresh.status, 401)
})

test('forgot and reset password changes the password and revokes sessions', async () => {
  const oldLogin = await request(app).post('/api/v1/auth/login').send({ email, password: PASSWORD })
  const oldCookie = refreshCookieFrom(oldLogin)

  const forgot = await request(app).post('/api/v1/auth/forgot-password').send({ email })
  assert.equal(forgot.status, 200)

  const message = lastEmailTo(email)
  assert.match(message.subject, /Reset/i)
  const token = tokenFromEmail(message)

  const reset = await request(app)
    .post('/api/v1/auth/reset-password')
    .send({ token, password: NEW_PASSWORD })
  assert.equal(reset.status, 200)

  const oldPasswordLogin = await request(app)
    .post('/api/v1/auth/login')
    .send({ email, password: PASSWORD })
  assert.equal(oldPasswordLogin.status, 401)

  const newPasswordLogin = await request(app)
    .post('/api/v1/auth/login')
    .send({ email, password: NEW_PASSWORD })
  assert.equal(newPasswordLogin.status, 200)

  const refreshWithOldSession = await request(app)
    .post('/api/v1/auth/refresh')
    .set('Cookie', oldCookie)
  assert.equal(refreshWithOldSession.status, 401)

  // The reset token also works only once.
  const reuseReset = await request(app)
    .post('/api/v1/auth/reset-password')
    .send({ token, password: 'anotherpassword789' })
  assert.equal(reuseReset.status, 400)
})

test('forgot password does not reveal whether an account exists', async () => {
  const response = await request(app)
    .post('/api/v1/auth/forgot-password')
    .send({ email: `${PREFIX}-missing-${suffix}@example.com` })

  assert.equal(response.status, 200)
  assert.match(response.body.data.message, /If an account exists/i)
})

test('protected routes require a valid access token', async () => {
  const missing = await request(app).get('/api/v1/users/me')
  assert.equal(missing.status, 401)

  const invalid = await request(app)
    .get('/api/v1/users/me')
    .set('Authorization', 'Bearer not-a-real-token')
  assert.equal(invalid.status, 401)

  const login = await request(app).post('/api/v1/auth/login').send({ email, password: NEW_PASSWORD })
  const valid = await request(app)
    .get('/api/v1/users/me')
    .set('Authorization', `Bearer ${login.body.data.access_token}`)

  assert.equal(valid.status, 200)
  assert.equal(valid.body.data.user.id, registeredUserId)
})
