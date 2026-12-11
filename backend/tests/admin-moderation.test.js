import './setup.js'
import test, { before, after } from 'node:test'
import assert from 'node:assert/strict'
import request from 'supertest'
import { app } from '../src/app.js'
import { pool } from '../src/config/database.js'
import { outbox } from '../src/services/email.service.js'

const PREFIX = 'm8-admin'
const PASSWORD = 'password123'
const suffix = `${Date.now()}-${Math.floor(Math.random() * 10000)}`
const CITY = `M8 City ${suffix}`

let categoryId
let admin
let otherUser
let member
let host
let activity
let messageId

function lastEmailTo(address) {
  const matches = outbox.filter((message) => message.to === address)
  return matches[matches.length - 1]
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
  const token = message.text.match(/token=([a-f0-9]+)/)[1]
  const verification = await request(app).post('/api/v1/auth/verify-email').send({ token })
  assert.equal(verification.status, 200)

  const login = await request(app).post('/api/v1/auth/login').send({ email, password: PASSWORD })
  assert.equal(login.status, 200)

  return {
    id: login.body.data.user.id,
    email,
    accessToken: login.body.data.access_token,
  }
}

function futureIso(days) {
  return new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString()
}

async function createActivity(token) {
  const response = await request(app)
    .post('/api/v1/activities')
    .set('Authorization', `Bearer ${token}`)
    .send({
      category_id: categoryId,
      title: `Admin moderation test ${suffix}`,
      description: 'An activity used to test admin moderation.',
      city: CITY,
      start_time: futureIso(2),
      max_participants: 5,
      joining_method: 'instant',
      location: {
        place_name: 'Moderation Place',
        address: '22 Test Road, Testville',
        latitude: 18.5204,
        longitude: 73.8567,
      },
    })
  assert.equal(response.status, 201, JSON.stringify(response.body))
  return response.body.data
}

before(async () => {
  const categories = await pool.query('select id from activity_categories order by name limit 1')
  categoryId = categories.rows[0].id

  admin = await createUser('admin')
  otherUser = await createUser('other')
  member = await createUser('member')
  host = await createUser('host')

  await pool.query(
    `insert into user_roles (user_id, role) values ($1, 'admin') on conflict do nothing`,
    [admin.id],
  )

  activity = await createActivity(host.accessToken)

  const messageResult = await pool.query(
    `insert into activity_messages (activity_id, sender_id, message)
     values ($1, $2, $3)
     returning id`,
    [activity.id, host.id, 'A message used to test moderation'],
  )
  messageId = messageResult.rows[0].id
})

after(async () => {
  await pool.query(`delete from users where email like '${PREFIX}-%'`)
  await pool.end()
})

test('moderation routes need a logged in admin', async () => {
  const noAuth = await request(app)
    .patch(`/api/v1/admin/users/${member.id}/status`)
    .send({ status: 'suspended' })
  assert.equal(noAuth.status, 401)

  const notAdmin = await request(app)
    .patch(`/api/v1/admin/users/${member.id}/status`)
    .set('Authorization', `Bearer ${otherUser.accessToken}`)
    .send({ status: 'suspended' })
  assert.equal(notAdmin.status, 403)
  assert.equal(notAdmin.body.error.code, 'forbidden')
})

test('admin can suspend a user, revoke sessions, and write an audit log', async () => {
  const response = await request(app)
    .patch(`/api/v1/admin/users/${member.id}/status`)
    .set('Authorization', `Bearer ${admin.accessToken}`)
    .send({ status: 'suspended', reason: 'Harassing other users' })

  assert.equal(response.status, 200, JSON.stringify(response.body))
  assert.equal(response.body.data.user.account_status, 'suspended')

  const stored = await pool.query('select account_status from users where id = $1', [member.id])
  assert.equal(stored.rows[0].account_status, 'suspended')

  const blocked = await request(app)
    .get('/api/v1/users/me')
    .set('Authorization', `Bearer ${member.accessToken}`)
  assert.equal(blocked.status, 403)
  assert.equal(blocked.body.error.code, 'account_suspended')

  const login = await request(app)
    .post('/api/v1/auth/login')
    .send({ email: member.email, password: PASSWORD })
  assert.equal(login.status, 403)
  assert.equal(login.body.error.code, 'account_suspended')

  const audit = await pool.query(
    `select actor_id, action, target_type, target_id, metadata
       from audit_logs
      where target_id = $1 and action = 'user.suspended'
      order by created_at desc
      limit 1`,
    [member.id],
  )

  assert.equal(audit.rowCount, 1)
  assert.equal(audit.rows[0].actor_id, admin.id)
  assert.equal(audit.rows[0].target_type, 'user')
  assert.equal(audit.rows[0].metadata.reason, 'Harassing other users')
})

test('admin can restore a suspended user', async () => {
  const response = await request(app)
    .patch(`/api/v1/admin/users/${member.id}/status`)
    .set('Authorization', `Bearer ${admin.accessToken}`)
    .send({ status: 'active' })

  assert.equal(response.status, 200, JSON.stringify(response.body))
  assert.equal(response.body.data.user.account_status, 'active')

  const me = await request(app)
    .get('/api/v1/users/me')
    .set('Authorization', `Bearer ${member.accessToken}`)
  assert.equal(me.status, 200)

  const login = await request(app)
    .post('/api/v1/auth/login')
    .send({ email: member.email, password: PASSWORD })
  assert.equal(login.status, 200)

  const audit = await pool.query(
    `select actor_id, action, target_type, target_id
       from audit_logs
      where target_id = $1 and action = 'user.unsuspended'
      order by created_at desc
      limit 1`,
    [member.id],
  )

  assert.equal(audit.rowCount, 1)
  assert.equal(audit.rows[0].actor_id, admin.id)
  assert.equal(audit.rows[0].target_type, 'user')
})

test('an admin cannot change their own account status', async () => {
  const response = await request(app)
    .patch(`/api/v1/admin/users/${admin.id}/status`)
    .set('Authorization', `Bearer ${admin.accessToken}`)
    .send({ status: 'suspended' })

  assert.equal(response.status, 400)
  assert.equal(response.body.error.code, 'cannot_moderate_self')
})

test('user status changes validate the input and the user', async () => {
  const badStatus = await request(app)
    .patch(`/api/v1/admin/users/${member.id}/status`)
    .set('Authorization', `Bearer ${admin.accessToken}`)
    .send({ status: 'deleted' })
  assert.equal(badStatus.status, 400)
  assert.equal(badStatus.body.error.code, 'validation_error')

  const missing = await request(app)
    .patch('/api/v1/admin/users/00000000-0000-4000-8000-000000000000/status')
    .set('Authorization', `Bearer ${admin.accessToken}`)
    .send({ status: 'suspended' })
  assert.equal(missing.status, 404)
  assert.equal(missing.body.error.code, 'not_found')

  const badId = await request(app)
    .patch('/api/v1/admin/users/not-a-uuid/status')
    .set('Authorization', `Bearer ${admin.accessToken}`)
    .send({ status: 'suspended' })
  assert.equal(badId.status, 400)
  assert.equal(badId.body.error.code, 'validation_error')
})

test('admin can take down an activity and the action is audited once', async () => {
  const response = await request(app)
    .post(`/api/v1/admin/activities/${activity.id}/take-down`)
    .set('Authorization', `Bearer ${admin.accessToken}`)
    .send({ reason: 'Fake event' })

  assert.equal(response.status, 200, JSON.stringify(response.body))
  assert.equal(response.body.data.activity.status, 'cancelled')
  assert.equal(response.body.data.already_taken_down, false)

  const stored = await pool.query('select status from activities where id = $1', [activity.id])
  assert.equal(stored.rows[0].status, 'cancelled')

  const audit = await pool.query(
    `select actor_id, action, target_type, target_id, metadata
       from audit_logs
      where target_id = $1 and action = 'activity.taken_down'
      order by created_at desc
      limit 1`,
    [activity.id],
  )

  assert.equal(audit.rowCount, 1)
  assert.equal(audit.rows[0].actor_id, admin.id)
  assert.equal(audit.rows[0].target_type, 'activity')
  assert.equal(audit.rows[0].metadata.reason, 'Fake event')

  const again = await request(app)
    .post(`/api/v1/admin/activities/${activity.id}/take-down`)
    .set('Authorization', `Bearer ${admin.accessToken}`)
    .send({})
  assert.equal(again.status, 200)
  assert.equal(again.body.data.already_taken_down, true)

  const missing = await request(app)
    .post('/api/v1/admin/activities/00000000-0000-4000-8000-000000000000/take-down')
    .set('Authorization', `Bearer ${admin.accessToken}`)
    .send({})
  assert.equal(missing.status, 404)
  assert.equal(missing.body.error.code, 'not_found')

  const badId = await request(app)
    .post('/api/v1/admin/activities/not-a-uuid/take-down')
    .set('Authorization', `Bearer ${admin.accessToken}`)
    .send({})
  assert.equal(badId.status, 400)
  assert.equal(badId.body.error.code, 'validation_error')
})

test('admin can take down a message and the action is audited once', async () => {
  const response = await request(app)
    .post(`/api/v1/admin/messages/${messageId}/take-down`)
    .set('Authorization', `Bearer ${admin.accessToken}`)
    .send({ reason: 'Abusive message' })

  assert.equal(response.status, 200, JSON.stringify(response.body))
  assert.equal(response.body.data.message.is_deleted, true)
  assert.equal(response.body.data.already_taken_down, false)

  const stored = await pool.query('select is_deleted from activity_messages where id = $1', [
    messageId,
  ])
  assert.equal(stored.rows[0].is_deleted, true)

  const audit = await pool.query(
    `select actor_id, action, target_type, target_id
       from audit_logs
      where target_id = $1 and action = 'message.taken_down'
      order by created_at desc
      limit 1`,
    [messageId],
  )

  assert.equal(audit.rowCount, 1)
  assert.equal(audit.rows[0].actor_id, admin.id)
  assert.equal(audit.rows[0].target_type, 'activity_message')

  const again = await request(app)
    .post(`/api/v1/admin/messages/${messageId}/take-down`)
    .set('Authorization', `Bearer ${admin.accessToken}`)
    .send({})
  assert.equal(again.status, 200)
  assert.equal(again.body.data.already_taken_down, true)

  const missing = await request(app)
    .post('/api/v1/admin/messages/00000000-0000-4000-8000-000000000000/take-down')
    .set('Authorization', `Bearer ${admin.accessToken}`)
    .send({})
  assert.equal(missing.status, 404)
  assert.equal(missing.body.error.code, 'not_found')
})
