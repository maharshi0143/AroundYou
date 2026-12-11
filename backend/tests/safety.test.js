import './setup.js'
import test, { before, after } from 'node:test'
import assert from 'node:assert/strict'
import request from 'supertest'
import { app } from '../src/app.js'
import { pool } from '../src/config/database.js'
import { outbox } from '../src/services/email.service.js'

const PREFIX = 'm6-safety'
const PASSWORD = 'password123'
const suffix = `${Date.now()}-${Math.floor(Math.random() * 10000)}`
const CITY = `M6 City ${suffix}`

let categoryId
let reporter
let otherUser
let host
let admin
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
    full_name: `M6 ${label}`,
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

async function createActivity(token, overrides = {}) {
  const response = await request(app)
    .post('/api/v1/activities')
    .set('Authorization', `Bearer ${token}`)
    .send({
      category_id: categoryId,
      title: `Safety test ${suffix}`,
      description: 'An activity used to test reports and moderation.',
      city: CITY,
      start_time: futureIso(2),
      max_participants: 5,
      joining_method: 'instant',
      location: {
        place_name: 'Safe Place',
        address: '11 Test Road, Testville',
        latitude: 18.5204,
        longitude: 73.8567,
      },
      ...overrides,
    })
  assert.equal(response.status, 201, JSON.stringify(response.body))
  return response.body.data
}

before(async () => {
  const categories = await pool.query('select id from activity_categories order by name limit 1')
  categoryId = categories.rows[0].id

  reporter = await createUser('reporter')
  otherUser = await createUser('other')
  host = await createUser('host')
  admin = await createUser('admin')

  await pool.query(
    `insert into user_roles (user_id, role) values ($1, 'admin') on conflict do nothing`,
    [admin.id],
  )

  activity = await createActivity(host.accessToken)

  // Add a real message so we can report it.
  const messageResult = await pool.query(
    `insert into activity_messages (activity_id, sender_id, message)
     values ($1, $2, $3)
     returning id`,
    [activity.id, host.id, 'A message to report'],
  )
  messageId = messageResult.rows[0].id
})

after(async () => {
  await pool.query(`delete from users where email like '${PREFIX}-%'`)
  await pool.end()
})

test('reporting needs a login', async () => {
  const response = await request(app).post('/api/v1/reports').send({
    reported_user_id: otherUser.id,
    report_category: 'spam',
  })

  assert.equal(response.status, 401)
  assert.equal(response.body.error.code, 'unauthorized')
})

test('a report must choose exactly one target', async () => {
  const none = await request(app)
    .post('/api/v1/reports')
    .set('Authorization', `Bearer ${reporter.accessToken}`)
    .send({ report_category: 'spam' })
  assert.equal(none.status, 400)
  assert.equal(none.body.error.code, 'validation_error')

  const many = await request(app)
    .post('/api/v1/reports')
    .set('Authorization', `Bearer ${reporter.accessToken}`)
    .send({
      reported_user_id: otherUser.id,
      activity_id: activity.id,
      report_category: 'spam',
    })
  assert.equal(many.status, 400)
  assert.equal(many.body.error.code, 'validation_error')
})

test('a user can report another user', async () => {
  const response = await request(app)
    .post('/api/v1/reports')
    .set('Authorization', `Bearer ${reporter.accessToken}`)
    .send({
      reported_user_id: otherUser.id,
      report_category: 'harassment',
      description: 'Sent rude messages.',
    })

  assert.equal(response.status, 201, JSON.stringify(response.body))
  assert.equal(response.body.data.report.reported_user_id, otherUser.id)
  assert.equal(response.body.data.report.status, 'open')
  assert.equal(response.body.data.report.reporter_id, undefined)
})

test('duplicate report for the same target within 24 hours is rejected', async () => {
  const response = await request(app)
    .post('/api/v1/reports')
    .set('Authorization', `Bearer ${reporter.accessToken}`)
    .send({
      reported_user_id: otherUser.id,
      report_category: 'harassment',
    })

  assert.equal(response.status, 409)
  assert.equal(response.body.error.code, 'duplicate_report')
})

test('a user can report an activity and a message', async () => {
  const activityReport = await request(app)
    .post('/api/v1/reports')
    .set('Authorization', `Bearer ${reporter.accessToken}`)
    .send({
      activity_id: activity.id,
      report_category: 'fake_activity',
    })
  assert.equal(activityReport.status, 201)
  assert.equal(activityReport.body.data.report.activity_id, activity.id)

  const messageReport = await request(app)
    .post('/api/v1/reports')
    .set('Authorization', `Bearer ${reporter.accessToken}`)
    .send({
      message_id: messageId,
      report_category: 'inappropriate_content',
    })
  assert.equal(messageReport.status, 201)
  assert.equal(messageReport.body.data.report.message_id, messageId)
})

test('report target must exist and cannot be yourself', async () => {
  const missingUser = await request(app)
    .post('/api/v1/reports')
    .set('Authorization', `Bearer ${reporter.accessToken}`)
    .send({
      reported_user_id: '00000000-0000-4000-8000-000000000000',
      report_category: 'spam',
    })
  assert.equal(missingUser.status, 404)

  const self = await request(app)
    .post('/api/v1/reports')
    .set('Authorization', `Bearer ${reporter.accessToken}`)
    .send({
      reported_user_id: reporter.id,
      report_category: 'spam',
    })
  assert.equal(self.status, 400)
  assert.equal(self.body.error.code, 'invalid_report')

  const missingActivity = await request(app)
    .post('/api/v1/reports')
    .set('Authorization', `Bearer ${reporter.accessToken}`)
    .send({
      activity_id: '00000000-0000-4000-8000-000000000000',
      report_category: 'fake_activity',
    })
  assert.equal(missingActivity.status, 404)

  const missingMessage = await request(app)
    .post('/api/v1/reports')
    .set('Authorization', `Bearer ${reporter.accessToken}`)
    .send({
      message_id: '00000000-0000-4000-8000-000000000000',
      report_category: 'spam',
    })
  assert.equal(missingMessage.status, 404)
})

test('invalid report category is rejected', async () => {
  const response = await request(app)
    .post('/api/v1/reports')
    .set('Authorization', `Bearer ${reporter.accessToken}`)
    .send({
      reported_user_id: host.id,
      report_category: 'bad_reason',
    })

  assert.equal(response.status, 400)
  assert.equal(response.body.error.code, 'validation_error')
})

test('admin report list is protected', async () => {
  const noAuth = await request(app).get('/api/v1/admin/reports')
  assert.equal(noAuth.status, 401)

  const notAdmin = await request(app)
    .get('/api/v1/admin/reports')
    .set('Authorization', `Bearer ${reporter.accessToken}`)
  assert.equal(notAdmin.status, 403)
  assert.equal(notAdmin.body.error.code, 'forbidden')
})

test('admin can list and filter reports', async () => {
  const all = await request(app)
    .get('/api/v1/admin/reports')
    .set('Authorization', `Bearer ${admin.accessToken}`)
  assert.equal(all.status, 200)
  assert.ok(Array.isArray(all.body.data.reports))
  assert.ok(all.body.data.reports.length >= 3)
  assert.equal(all.body.data.reports[0].reporter_id, undefined)

  const openOnly = await request(app)
    .get('/api/v1/admin/reports?status=open')
    .set('Authorization', `Bearer ${admin.accessToken}`)
  assert.equal(openOnly.status, 200)
  assert.ok(openOnly.body.data.reports.every((report) => report.status === 'open'))
})

test('admin can update a report status and an audit log is written', async () => {
  const list = await request(app)
    .get('/api/v1/admin/reports?status=open')
    .set('Authorization', `Bearer ${admin.accessToken}`)
  const reportId = list.body.data.reports[0].id

  const updated = await request(app)
    .patch(`/api/v1/admin/reports/${reportId}`)
    .set('Authorization', `Bearer ${admin.accessToken}`)
    .send({ status: 'reviewing' })

  assert.equal(updated.status, 200, JSON.stringify(updated.body))
  assert.equal(updated.body.data.report.id, reportId)
  assert.equal(updated.body.data.report.status, 'reviewing')

  const audit = await pool.query(
    `select actor_id, action, target_type, target_id, metadata
       from audit_logs
      where target_id = $1 and action = 'report.status_changed'
      order by created_at desc
      limit 1`,
    [reportId],
  )

  assert.equal(audit.rowCount, 1)
  assert.equal(audit.rows[0].actor_id, admin.id)
  assert.equal(audit.rows[0].target_type, 'activity_report')
  assert.equal(audit.rows[0].metadata.to_status, 'reviewing')
})

test('admin report status update validates input and missing reports', async () => {
  const badStatus = await request(app)
    .patch('/api/v1/admin/reports/00000000-0000-4000-8000-000000000000')
    .set('Authorization', `Bearer ${admin.accessToken}`)
    .send({ status: 'bad' })
  assert.equal(badStatus.status, 400)

  const missing = await request(app)
    .patch('/api/v1/admin/reports/00000000-0000-4000-8000-000000000000')
    .set('Authorization', `Bearer ${admin.accessToken}`)
    .send({ status: 'resolved' })
  assert.equal(missing.status, 404)
  assert.equal(missing.body.error.code, 'not_found')
})

test('users can block and unblock another user', async () => {
  const block = await request(app)
    .post(`/api/v1/users/${host.id}/block`)
    .set('Authorization', `Bearer ${reporter.accessToken}`)
  assert.equal(block.status, 201, JSON.stringify(block.body))
  assert.equal(block.body.data.blocked, true)

  const blockAgain = await request(app)
    .post(`/api/v1/users/${host.id}/block`)
    .set('Authorization', `Bearer ${reporter.accessToken}`)
  assert.equal(blockAgain.status, 201)
  assert.equal(blockAgain.body.data.already_blocked, true)

  const unblock = await request(app)
    .delete(`/api/v1/users/${host.id}/block`)
    .set('Authorization', `Bearer ${reporter.accessToken}`)
  assert.equal(unblock.status, 200)
  assert.equal(unblock.body.data.blocked, false)

  const unblockMissing = await request(app)
    .delete(`/api/v1/users/${host.id}/block`)
    .set('Authorization', `Bearer ${reporter.accessToken}`)
  assert.equal(unblockMissing.status, 404)
})

test('block validation catches bad cases', async () => {
  const self = await request(app)
    .post(`/api/v1/users/${reporter.id}/block`)
    .set('Authorization', `Bearer ${reporter.accessToken}`)
  assert.equal(self.status, 400)
  assert.equal(self.body.error.code, 'invalid_block')

  const missing = await request(app)
    .post('/api/v1/users/00000000-0000-4000-8000-000000000000/block')
    .set('Authorization', `Bearer ${reporter.accessToken}`)
  assert.equal(missing.status, 404)

  const badId = await request(app)
    .post('/api/v1/users/not-a-uuid/block')
    .set('Authorization', `Bearer ${reporter.accessToken}`)
  assert.equal(badId.status, 400)
  assert.equal(badId.body.error.code, 'validation_error')
})
