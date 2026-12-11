import './setup.js'
import test, { before, after } from 'node:test'
import assert from 'node:assert/strict'
import request from 'supertest'
import { app } from '../src/app.js'
import { pool } from '../src/config/database.js'
import { outbox } from '../src/services/email.service.js'

const PREFIX = 'm4-join'
const PASSWORD = 'password123'
const suffix = `${Date.now()}-${Math.floor(Math.random() * 10000)}`

const CITY = `M4 City ${suffix}`

let categoryId
let host
let seeker
let secondSeeker
let bystander

function lastEmailTo(address) {
  const matches = outbox.filter((message) => message.to === address)
  return matches[matches.length - 1]
}

async function createUser(label, { verify = true } = {}) {
  const email = `${PREFIX}-${label}-${suffix}@example.com`

  const registration = await request(app).post('/api/v1/auth/register').send({
    email,
    password: PASSWORD,
    full_name: `M4 ${label}`,
    date_of_birth: '1997-05-06',
    gender: 'prefer_not_to_say',
    city: 'Pune',
  })
  assert.equal(registration.status, 201, JSON.stringify(registration.body))

  if (verify) {
    const message = lastEmailTo(email)
    const token = message.text.match(/token=([a-f0-9]+)/)[1]
    const verification = await request(app).post('/api/v1/auth/verify-email').send({ token })
    assert.equal(verification.status, 200)
  }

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

function activityPayload(overrides = {}) {
  return {
    category_id: categoryId,
    title: `Join test ${suffix}`,
    description: 'An activity used to test joining and approvals.',
    city: CITY,
    start_time: futureIso(2),
    max_participants: 4,
    joining_method: 'instant',
    location: {
      place_name: 'Test Cafe',
      address: '10 Test Road, Testville',
      latitude: 18.5204,
      longitude: 73.8567,
    },
    ...overrides,
  }
}

async function createActivity(overrides = {}) {
  const response = await request(app)
    .post('/api/v1/activities')
    .set('Authorization', `Bearer ${host.accessToken}`)
    .send(activityPayload(overrides))
  assert.equal(response.status, 201, JSON.stringify(response.body))
  return response.body.data
}

function join(activityId, token) {
  return request(app)
    .post(`/api/v1/activities/${activityId}/join`)
    .set('Authorization', `Bearer ${token}`)
}

function leave(activityId, token) {
  return request(app)
    .post(`/api/v1/activities/${activityId}/leave`)
    .set('Authorization', `Bearer ${token}`)
}

function approve(activityId, userId, token = host.accessToken) {
  return request(app)
    .post(`/api/v1/activities/${activityId}/requests/${userId}/approve`)
    .set('Authorization', `Bearer ${token}`)
}

function reject(activityId, userId, token = host.accessToken) {
  return request(app)
    .post(`/api/v1/activities/${activityId}/requests/${userId}/reject`)
    .set('Authorization', `Bearer ${token}`)
}

before(async () => {
  const categories = await pool.query('select id from activity_categories order by name limit 1')
  categoryId = categories.rows[0].id

  host = await createUser('host')
  seeker = await createUser('seeker')
  secondSeeker = await createUser('second-seeker')
  bystander = await createUser('bystander', { verify: false })
})

after(async () => {
  await pool.query(`delete from users where email like '${PREFIX}-%'`)
  await pool.end()
})

test('joining requires a login', async () => {
  const activity = await createActivity()
  const response = await request(app).post(`/api/v1/activities/${activity.id}/join`)

  assert.equal(response.status, 401)
  assert.equal(response.body.error.code, 'unauthorized')
})

test('joining requires a verified email', async () => {
  const activity = await createActivity()
  const response = await join(activity.id, bystander.accessToken)

  assert.equal(response.status, 403)
  assert.equal(response.body.error.code, 'email_not_verified')
})

test('the host cannot join their own activity', async () => {
  const activity = await createActivity()
  const response = await join(activity.id, host.accessToken)

  assert.equal(response.status, 400)
  assert.equal(response.body.error.code, 'host_cannot_join')
})

test('an instant activity approves the first person right away', async () => {
  const activity = await createActivity()

  const response = await join(activity.id, seeker.accessToken)

  assert.equal(response.status, 201, JSON.stringify(response.body))
  assert.equal(response.body.data.status, 'approved')
  assert.equal(response.body.data.approved_count, 1)
  assert.equal(response.body.data.seats_left, activity.max_participants - 1)

  const detail = await request(app).get(`/api/v1/activities/${activity.id}`)
  assert.equal(detail.body.data.approved_count, 1)
})

test('the same person cannot join twice', async () => {
  const activity = await createActivity()

  const first = await join(activity.id, seeker.accessToken)
  assert.equal(first.status, 201)

  const second = await join(activity.id, seeker.accessToken)
  assert.equal(second.status, 409)
  assert.equal(second.body.error.code, 'already_joined')
})

test('a full instant activity rejects new people', async () => {
  const activity = await createActivity({ max_participants: 1 })

  const first = await join(activity.id, seeker.accessToken)
  assert.equal(first.status, 201)

  const second = await join(activity.id, secondSeeker.accessToken)
  assert.equal(second.status, 409)
  assert.equal(second.body.error.code, 'activity_full')
})

test('a closed or started activity cannot be joined', async () => {
  const draft = await createActivity({ status: 'draft' })
  const draftJoin = await join(draft.id, seeker.accessToken)
  assert.equal(draftJoin.status, 400)
  assert.equal(draftJoin.body.error.code, 'activity_not_open')

  const cancelled = await createActivity()
  await request(app)
    .post(`/api/v1/activities/${cancelled.id}/cancel`)
    .set('Authorization', `Bearer ${host.accessToken}`)

  const cancelledJoin = await join(cancelled.id, seeker.accessToken)
  assert.equal(cancelledJoin.status, 400)
  assert.equal(cancelledJoin.body.error.code, 'activity_not_open')

  const started = await pool.query(
    `insert into activities
       (host_id, category_id, title, description, city, start_time,
        max_participants, joining_method, status)
     values ($1, $2, 'Started meetup', 'This activity already started.', $3,
             now() - interval '1 hour', 4, 'instant', 'published')
     returning id`,
    [host.id, categoryId, CITY],
  )

  const startedJoin = await join(started.rows[0].id, seeker.accessToken)
  assert.equal(startedJoin.status, 400)
  assert.equal(startedJoin.body.error.code, 'activity_started')
})

test('a host approval activity keeps the person pending until approved', async () => {
  const activity = await createActivity({ joining_method: 'host_approval' })

  const pending = await join(activity.id, seeker.accessToken)
  assert.equal(pending.status, 201)
  assert.equal(pending.body.data.status, 'pending')
  assert.equal(pending.body.data.approved_count, 0)
  assert.equal(pending.body.data.seats_left, activity.max_participants)

  const detail = await request(app).get(`/api/v1/activities/${activity.id}`)
  assert.equal(detail.body.data.approved_count, 0)

  const requests = await request(app)
    .get(`/api/v1/activities/${activity.id}/requests`)
    .set('Authorization', `Bearer ${host.accessToken}`)
  assert.equal(requests.status, 200)
  assert.equal(requests.body.data.requests.length, 1)
  assert.equal(requests.body.data.requests[0].user.id, seeker.id)
  assert.equal(requests.body.data.requests[0].status, 'pending')

  const approved = await approve(activity.id, seeker.id)
  assert.equal(approved.status, 200)
  assert.equal(approved.body.data.status, 'approved')
  assert.equal(approved.body.data.approved_count, 1)

  const again = await approve(activity.id, seeker.id)
  assert.equal(again.status, 400)
  assert.equal(again.body.error.code, 'request_not_pending')
})

test('only the host can approve or reject requests', async () => {
  const activity = await createActivity({ joining_method: 'host_approval' })
  await join(activity.id, seeker.accessToken)

  const otherApprove = await approve(activity.id, seeker.id, secondSeeker.accessToken)
  assert.equal(otherApprove.status, 403)
  assert.equal(otherApprove.body.error.code, 'not_activity_host')

  const otherReject = await reject(activity.id, seeker.id, secondSeeker.accessToken)
  assert.equal(otherReject.status, 403)

  const otherRequests = await request(app)
    .get(`/api/v1/activities/${activity.id}/requests`)
    .set('Authorization', `Bearer ${secondSeeker.accessToken}`)
  assert.equal(otherRequests.status, 403)
})

test('the host can reject a request', async () => {
  const activity = await createActivity({ joining_method: 'host_approval' })
  await join(activity.id, seeker.accessToken)

  const rejected = await reject(activity.id, seeker.id)
  assert.equal(rejected.status, 200)
  assert.equal(rejected.body.data.status, 'rejected')

  const list = await request(app)
    .get(`/api/v1/activities/${activity.id}/requests`)
    .set('Authorization', `Bearer ${host.accessToken}`)
  assert.equal(list.body.data.requests.length, 0)

  const cannotLeave = await leave(activity.id, seeker.accessToken)
  assert.equal(cannotLeave.status, 400)
  assert.equal(cannotLeave.body.error.code, 'not_joined')

  // A rejected person can ask again.
  const retry = await join(activity.id, seeker.accessToken)
  assert.equal(retry.status, 201)
  assert.equal(retry.body.data.status, 'pending')
})

test('approving when the activity is full is rejected and the request stays pending', async () => {
  const activity = await createActivity({ joining_method: 'host_approval', max_participants: 1 })

  await join(activity.id, seeker.accessToken)
  await join(activity.id, secondSeeker.accessToken)

  const first = await approve(activity.id, seeker.id)
  assert.equal(first.status, 200)
  assert.equal(first.body.data.approved_count, 1)

  const second = await approve(activity.id, secondSeeker.id)
  assert.equal(second.status, 409)
  assert.equal(second.body.error.code, 'activity_full')

  const requests = await request(app)
    .get(`/api/v1/activities/${activity.id}/requests`)
    .set('Authorization', `Bearer ${host.accessToken}`)
  assert.equal(requests.body.data.requests.length, 1)
  assert.equal(requests.body.data.requests[0].user.id, secondSeeker.id)
})

test('a participant can leave and the seat becomes free again', async () => {
  const activity = await createActivity({ max_participants: 1 })
  await join(activity.id, seeker.accessToken)

  const left = await leave(activity.id, seeker.accessToken)
  assert.equal(left.status, 200)
  assert.equal(left.body.data.status, 'cancelled')
  assert.equal(left.body.data.approved_count, 0)
  assert.equal(left.body.data.seats_left, 1)

  const leftAgain = await leave(activity.id, seeker.accessToken)
  assert.equal(leftAgain.status, 400)
  assert.equal(leftAgain.body.error.code, 'not_joined')

  const taken = await join(activity.id, secondSeeker.accessToken)
  assert.equal(taken.status, 201)

  const rejoin = await join(activity.id, seeker.accessToken)
  assert.equal(rejoin.status, 409)
  assert.equal(rejoin.body.error.code, 'activity_full')
})

test('a participant who left can join again when a seat is free', async () => {
  const activity = await createActivity()
  await join(activity.id, seeker.accessToken)
  await leave(activity.id, seeker.accessToken)

  const rejoin = await join(activity.id, seeker.accessToken)
  assert.equal(rejoin.status, 201)
  assert.equal(rejoin.body.data.status, 'approved')
  assert.equal(rejoin.body.data.approved_count, 1)
})

test('the host cannot leave their own activity', async () => {
  const activity = await createActivity()
  const response = await leave(activity.id, host.accessToken)

  assert.equal(response.status, 400)
  assert.equal(response.body.error.code, 'host_cannot_leave')
})

test('the participant list is private to the host and approved members', async () => {
  const activity = await createActivity({ joining_method: 'host_approval' })
  await join(activity.id, seeker.accessToken)

  const asHostBefore = await request(app)
    .get(`/api/v1/activities/${activity.id}/participants`)
    .set('Authorization', `Bearer ${host.accessToken}`)
  assert.equal(asHostBefore.status, 200)
  assert.equal(asHostBefore.body.data.participants.length, 0)

  const asPending = await request(app)
    .get(`/api/v1/activities/${activity.id}/participants`)
    .set('Authorization', `Bearer ${seeker.accessToken}`)
  assert.equal(asPending.status, 403)
  assert.equal(asPending.body.error.code, 'participants_forbidden')

  await approve(activity.id, seeker.id)

  const asApproved = await request(app)
    .get(`/api/v1/activities/${activity.id}/participants`)
    .set('Authorization', `Bearer ${seeker.accessToken}`)
  assert.equal(asApproved.status, 200)
  assert.equal(asApproved.body.data.participants.length, 1)
  assert.equal(asApproved.body.data.participants[0].user.id, seeker.id)
  assert.equal(asApproved.body.data.participants[0].user.full_name, seeker.full_name ?? 'M4 seeker')

  const asStranger = await request(app)
    .get(`/api/v1/activities/${activity.id}/participants`)
    .set('Authorization', `Bearer ${secondSeeker.accessToken}`)
  assert.equal(asStranger.status, 403)
})

test('the host can remove an approved participant and access is revoked', async () => {
  const activity = await createActivity()
  await join(activity.id, seeker.accessToken)

  const removed = await request(app)
    .delete(`/api/v1/activities/${activity.id}/participants/${seeker.id}`)
    .set('Authorization', `Bearer ${host.accessToken}`)
  assert.equal(removed.status, 200)
  assert.equal(removed.body.data.status, 'removed')
  assert.equal(removed.body.data.approved_count, 0)

  const location = await request(app)
    .get(`/api/v1/activities/${activity.id}/location`)
    .set('Authorization', `Bearer ${seeker.accessToken}`)
  assert.equal(location.status, 403)

  const notApproved = await request(app)
    .delete(`/api/v1/activities/${activity.id}/participants/${seeker.id}`)
    .set('Authorization', `Bearer ${host.accessToken}`)
  assert.equal(notApproved.status, 400)
  assert.equal(notApproved.body.error.code, 'not_approved')
})

test('a blocked person cannot join', async () => {
  const activity = await createActivity()

  await pool.query('insert into user_blocks (blocker_id, blocked_id) values ($1, $2)', [
    host.id,
    seeker.id,
  ])

  const response = await join(activity.id, seeker.accessToken)
  assert.equal(response.status, 403)
  assert.equal(response.body.error.code, 'blocked')
})

test('unknown activities and invalid ids give clear errors', async () => {
  const unknown = await join('00000000-0000-4000-8000-000000000000', seeker.accessToken)
  assert.equal(unknown.status, 404)
  assert.equal(unknown.body.error.code, 'not_found')

  const invalid = await join('not-a-uuid', seeker.accessToken)
  assert.equal(invalid.status, 400)
  assert.equal(invalid.body.error.code, 'validation_error')

  const activity = await createActivity()
  const missingRequest = await approve(activity.id, '00000000-0000-4000-8000-000000000000')
  assert.equal(missingRequest.status, 404)
  assert.equal(missingRequest.body.error.code, 'request_not_found')
})
