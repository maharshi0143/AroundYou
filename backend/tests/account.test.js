import './setup.js'
import test, { after } from 'node:test'
import assert from 'node:assert/strict'
import request from 'supertest'
import { app } from '../src/app.js'
import { pool } from '../src/config/database.js'
import { outbox } from '../src/services/email.service.js'

const PREFIX = 'm8-account'
const PASSWORD = 'password123'
const NEW_PASSWORD = 'changedpass456'
const suffix = `${Date.now()}-${Math.floor(Math.random() * 10000)}`

function lastEmailTo(address) {
  const matches = outbox.filter((message) => message.to === address)
  return matches[matches.length - 1]
}

function tokenFromEmail(message) {
  const match = message.text.match(/token=([a-f0-9]+)/)
  assert.ok(match, 'email should contain a token link')
  return match[1]
}

function refreshCookieFrom(response) {
  const cookies = response.headers['set-cookie'] || []
  const cookie = cookies.find((value) => value.startsWith('refresh_token='))
  assert.ok(cookie, 'response should set a refresh cookie')
  return cookie.split(';')[0]
}

async function createUser(label) {
  const email = `${PREFIX}-${label}-${suffix}@example.com`

  const registration = await request(app).post('/api/v1/auth/register').send({
    email,
    password: PASSWORD,
    full_name: `M8 ${label}`,
    date_of_birth: '1997-05-06',
    gender: 'prefer_not_to_say',
    city: 'Pune',
  })
  assert.equal(registration.status, 201, JSON.stringify(registration.body))

  const message = lastEmailTo(email)
  const verification = await request(app)
    .post('/api/v1/auth/verify-email')
    .send({ token: tokenFromEmail(message) })
  assert.equal(verification.status, 200)

  const login = await request(app).post('/api/v1/auth/login').send({ email, password: PASSWORD })
  assert.equal(login.status, 200)

  return {
    id: login.body.data.user.id,
    email,
    accessToken: login.body.data.access_token,
    refreshCookie: refreshCookieFrom(login),
  }
}

let passwordUser
let emailUser
let deleteUser

after(async () => {
  await pool.query(`delete from users where email like '${PREFIX}-%'`)
  await pool.end()
})

test('account self-service routes need a login', async () => {
  const password = await request(app)
    .post('/api/v1/auth/change-password')
    .send({ current_password: PASSWORD, new_password: NEW_PASSWORD })
  assert.equal(password.status, 401)

  const email = await request(app)
    .post('/api/v1/auth/change-email')
    .send({ new_email: 'someone@example.com', password: PASSWORD })
  assert.equal(email.status, 401)

  const deleted = await request(app).delete('/api/v1/auth/account').send({ password: PASSWORD })
  assert.equal(deleted.status, 401)
})

test('change password rejects a wrong current password', async () => {
  passwordUser = await createUser('password')

  const response = await request(app)
    .post('/api/v1/auth/change-password')
    .set('Authorization', `Bearer ${passwordUser.accessToken}`)
    .send({ current_password: 'wrong-password', new_password: NEW_PASSWORD })

  assert.equal(response.status, 400)
  assert.equal(response.body.error.code, 'invalid_password')
})

test('change password rejects reusing the current password', async () => {
  const response = await request(app)
    .post('/api/v1/auth/change-password')
    .set('Authorization', `Bearer ${passwordUser.accessToken}`)
    .send({ current_password: PASSWORD, new_password: PASSWORD })

  assert.equal(response.status, 400)
  assert.equal(response.body.error.code, 'password_unchanged')
})

test('change password updates the password and revokes old sessions', async () => {
  const response = await request(app)
    .post('/api/v1/auth/change-password')
    .set('Authorization', `Bearer ${passwordUser.accessToken}`)
    .send({ current_password: PASSWORD, new_password: NEW_PASSWORD })

  assert.equal(response.status, 200, JSON.stringify(response.body))

  const oldSession = await request(app)
    .post('/api/v1/auth/refresh')
    .set('Cookie', passwordUser.refreshCookie)
  assert.equal(oldSession.status, 401)

  const oldPassword = await request(app)
    .post('/api/v1/auth/login')
    .send({ email: passwordUser.email, password: PASSWORD })
  assert.equal(oldPassword.status, 401)

  const newPassword = await request(app)
    .post('/api/v1/auth/login')
    .send({ email: passwordUser.email, password: NEW_PASSWORD })
  assert.equal(newPassword.status, 200)
})

test('change email checks the password and the new address', async () => {
  emailUser = await createUser('email')

  const wrongPassword = await request(app)
    .post('/api/v1/auth/change-email')
    .set('Authorization', `Bearer ${emailUser.accessToken}`)
    .send({ new_email: `${PREFIX}-new-${suffix}@example.com`, password: 'wrong-password' })
  assert.equal(wrongPassword.status, 400)
  assert.equal(wrongPassword.body.error.code, 'invalid_password')

  const badAddress = await request(app)
    .post('/api/v1/auth/change-email')
    .set('Authorization', `Bearer ${emailUser.accessToken}`)
    .send({ new_email: 'not-an-email', password: PASSWORD })
  assert.equal(badAddress.status, 400)
  assert.equal(badAddress.body.error.code, 'validation_error')

  const sameAddress = await request(app)
    .post('/api/v1/auth/change-email')
    .set('Authorization', `Bearer ${emailUser.accessToken}`)
    .send({ new_email: emailUser.email, password: PASSWORD })
  assert.equal(sameAddress.status, 400)
  assert.equal(sameAddress.body.error.code, 'email_unchanged')

  const taken = await request(app)
    .post('/api/v1/auth/change-email')
    .set('Authorization', `Bearer ${emailUser.accessToken}`)
    .send({ new_email: passwordUser.email, password: PASSWORD })
  assert.equal(taken.status, 409)
  assert.equal(taken.body.error.code, 'email_in_use')
})

test('change email switches the address, requires verification, and revokes sessions', async () => {
  const newEmail = `${PREFIX}-changed-${suffix}@example.com`

  const response = await request(app)
    .post('/api/v1/auth/change-email')
    .set('Authorization', `Bearer ${emailUser.accessToken}`)
    .send({ new_email: newEmail, password: PASSWORD })

  assert.equal(response.status, 200, JSON.stringify(response.body))
  assert.equal(response.body.data.email_verified, false)

  const stored = await pool.query(
    'select email, email_verified, account_status from users where id = $1',
    [emailUser.id],
  )
  assert.equal(stored.rows[0].email, newEmail)
  assert.equal(stored.rows[0].email_verified, false)
  assert.equal(stored.rows[0].account_status, 'unverified')

  const message = lastEmailTo(newEmail)
  assert.ok(message, 'a verification email should go to the new address')

  const oldSession = await request(app)
    .post('/api/v1/auth/refresh')
    .set('Cookie', emailUser.refreshCookie)
  assert.equal(oldSession.status, 401)

  const verification = await request(app)
    .post('/api/v1/auth/verify-email')
    .send({ token: tokenFromEmail(message) })
  assert.equal(verification.status, 200)

  const oldEmailLogin = await request(app)
    .post('/api/v1/auth/login')
    .send({ email: emailUser.email, password: PASSWORD })
  assert.equal(oldEmailLogin.status, 401)

  const newEmailLogin = await request(app)
    .post('/api/v1/auth/login')
    .send({ email: newEmail, password: PASSWORD })
  assert.equal(newEmailLogin.status, 200)
  assert.equal(newEmailLogin.body.data.user.account_status, 'active')
})

test('delete account requires the password first', async () => {
  deleteUser = await createUser('delete')

  const wrong = await request(app)
    .delete('/api/v1/auth/account')
    .set('Authorization', `Bearer ${deleteUser.accessToken}`)
    .send({ password: 'wrong-password' })
  assert.equal(wrong.status, 400)
  assert.equal(wrong.body.error.code, 'invalid_password')
})

test('delete account marks it deleted and blocks every session', async () => {
  const response = await request(app)
    .delete('/api/v1/auth/account')
    .set('Authorization', `Bearer ${deleteUser.accessToken}`)
    .send({ password: PASSWORD })

  assert.equal(response.status, 200, JSON.stringify(response.body))

  const stored = await pool.query('select account_status from users where id = $1', [deleteUser.id])
  assert.equal(stored.rows[0].account_status, 'deleted')

  const me = await request(app)
    .get('/api/v1/users/me')
    .set('Authorization', `Bearer ${deleteUser.accessToken}`)
  assert.equal(me.status, 401)

  const login = await request(app)
    .post('/api/v1/auth/login')
    .send({ email: deleteUser.email, password: PASSWORD })
  assert.equal(login.status, 401)
  assert.equal(login.body.error.code, 'invalid_credentials')

  const oldSession = await request(app)
    .post('/api/v1/auth/refresh')
    .set('Cookie', deleteUser.refreshCookie)
  assert.equal(oldSession.status, 401)
})
