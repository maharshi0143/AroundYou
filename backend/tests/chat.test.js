import './setup.js'
import test, { before, after } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import request from 'supertest'
import { io as ioClient } from 'socket.io-client'
import { app } from '../src/app.js'
import { pool } from '../src/config/database.js'
import { outbox } from '../src/services/email.service.js'
import { createSocketServer } from '../src/realtime/socket.js'

const PREFIX = 'm5-chat'
const PASSWORD = 'password123'
const suffix = `${Date.now()}-${Math.floor(Math.random() * 10000)}`
const CITY = `M5 City ${suffix}`

let categoryId
let host
let member
let stranger
let pendingUser
let rateUser

let server
let baseUrl
let hostSocket
let memberSocket
let strangerSocket
let pendingSocket
let rateSocket

let mainActivity
let approvalActivity
let rateActivity

function lastEmailTo(address) {
  const matches = outbox.filter((message) => message.to === address)
  return matches[matches.length - 1]
}

async function createUser(label) {
  const email = `${PREFIX}-${label}-${suffix}@example.com`

  const registration = await request(app).post('/api/v1/auth/register').send({
    email,
    password: PASSWORD,
    full_name: `M5 ${label}`,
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

async function createActivity(overrides = {}) {
  const response = await request(app)
    .post('/api/v1/activities')
    .set('Authorization', `Bearer ${host.accessToken}`)
    .send({
      category_id: categoryId,
      title: `Chat test ${suffix}`,
      description: 'An activity used to test the group chat.',
      city: CITY,
      start_time: futureIso(2),
      max_participants: 6,
      joining_method: 'instant',
      location: {
        place_name: 'Test Cafe',
        address: '10 Test Road, Testville',
        latitude: 18.5204,
        longitude: 73.8567,
      },
      ...overrides,
    })
  assert.equal(response.status, 201, JSON.stringify(response.body))
  return response.body.data
}

async function join(activityId, user) {
  const response = await request(app)
    .post(`/api/v1/activities/${activityId}/join`)
    .set('Authorization', `Bearer ${user.accessToken}`)
  assert.equal(response.status, 201, JSON.stringify(response.body))
  return response.body.data
}

function connect(token) {
  return new Promise((resolve, reject) => {
    const socket = ioClient(baseUrl, {
      auth: { token },
      transports: ['websocket'],
      reconnection: false,
    })

    socket.once('connect', () => resolve(socket))
    socket.once('connect_error', (error) => reject(error))
  })
}

function emitAck(socket, event, payload) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`No answer for ${event}`)), 20000)
    socket.emit(event, payload, (result) => {
      clearTimeout(timer)
      resolve(result)
    })
  })
}

function waitFor(socket, event) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`No ${event} event received`)), 20000)
    socket.once(event, (payload) => {
      clearTimeout(timer)
      resolve(payload)
    })
  })
}

async function enterRoom(socket, activityId) {
  const result = await emitAck(socket, 'chat:join', { activity_id: activityId })
  assert.equal(result.ok, true, JSON.stringify(result))
}

before(async () => {
  const categories = await pool.query('select id from activity_categories order by name limit 1')
  categoryId = categories.rows[0].id

  host = await createUser('host')
  member = await createUser('member')
  stranger = await createUser('stranger')
  pendingUser = await createUser('pending')
  rateUser = await createUser('rate')

  mainActivity = await createActivity()
  await join(mainActivity.id, member)

  approvalActivity = await createActivity({ joining_method: 'host_approval' })
  await join(approvalActivity.id, pendingUser)

  rateActivity = await createActivity()
  await join(rateActivity.id, rateUser)

  server = createServer(app)
  createSocketServer(server)
  await new Promise((resolve) => server.listen(0, resolve))
  baseUrl = `http://127.0.0.1:${server.address().port}`

  hostSocket = await connect(host.accessToken)
  memberSocket = await connect(member.accessToken)
  strangerSocket = await connect(stranger.accessToken)
  pendingSocket = await connect(pendingUser.accessToken)
  rateSocket = await connect(rateUser.accessToken)
})

after(async () => {
  for (const socket of [hostSocket, memberSocket, strangerSocket, pendingSocket, rateSocket]) {
    socket?.disconnect()
  }

  if (server) {
    await new Promise((resolve) => server.close(resolve))
  }

  await pool.query(`delete from users where email like '${PREFIX}-%'`)
  await pool.end()
})

test('the socket connection needs a valid login', async () => {
  await assert.rejects(() => connect('not-a-real-token'), /unauthorized/)

  await assert.rejects(() => {
    return new Promise((resolve, reject) => {
      const socket = ioClient(baseUrl, { transports: ['websocket'], reconnection: false })
      socket.once('connect', () => {
        socket.disconnect()
        resolve()
      })
      socket.once('connect_error', (error) => {
        socket.disconnect()
        reject(error)
      })
    })
  }, /unauthorized/)
})

test('reading the chat needs a login', async () => {
  const response = await request(app).get(`/api/v1/activities/${mainActivity.id}/messages`)

  assert.equal(response.status, 401)
  assert.equal(response.body.error.code, 'unauthorized')
})

test('only the host and approved members can read the chat', async () => {
  const asStranger = await request(app)
    .get(`/api/v1/activities/${mainActivity.id}/messages`)
    .set('Authorization', `Bearer ${stranger.accessToken}`)
  assert.equal(asStranger.status, 403)
  assert.equal(asStranger.body.error.code, 'chat_forbidden')

  const asPending = await request(app)
    .get(`/api/v1/activities/${approvalActivity.id}/messages`)
    .set('Authorization', `Bearer ${pendingUser.accessToken}`)
  assert.equal(asPending.status, 403)
  assert.equal(asPending.body.error.code, 'chat_forbidden')
})

test('the host and approved members can open the room', async () => {
  await enterRoom(hostSocket, mainActivity.id)
  await enterRoom(memberSocket, mainActivity.id)

  const asPending = await emitAck(pendingSocket, 'chat:join', {
    activity_id: approvalActivity.id,
  })
  assert.equal(asPending.ok, false)
  assert.equal(asPending.error.code, 'chat_forbidden')

  const asStranger = await emitAck(strangerSocket, 'chat:join', {
    activity_id: mainActivity.id,
  })
  assert.equal(asStranger.ok, false)
  assert.equal(asStranger.error.code, 'chat_forbidden')
})

test('a message is saved and shown to everyone in the room', async () => {
  const received = waitFor(hostSocket, 'message:new')

  const result = await emitAck(memberSocket, 'message:send', {
    activity_id: mainActivity.id,
    message: 'Hello everyone!',
  })

  assert.equal(result.ok, true, JSON.stringify(result))
  assert.equal(result.data.message, 'Hello everyone!')
  assert.equal(result.data.sender.id, member.id)
  assert.equal(result.data.is_deleted, false)

  const broadcast = await received
  assert.equal(broadcast.id, result.data.id)

  const history = await request(app)
    .get(`/api/v1/activities/${mainActivity.id}/messages`)
    .set('Authorization', `Bearer ${host.accessToken}`)
  assert.equal(history.status, 200)
  assert.equal(history.body.data.messages[0].id, result.data.id)
  assert.equal(history.body.data.messages[0].message, 'Hello everyone!')
})

test('messages must be between 1 and 1000 characters', async () => {
  const empty = await emitAck(memberSocket, 'message:send', {
    activity_id: mainActivity.id,
    message: '   ',
  })
  assert.equal(empty.ok, false)
  assert.equal(empty.error.code, 'validation_error')

  const tooLong = await emitAck(memberSocket, 'message:send', {
    activity_id: mainActivity.id,
    message: 'x'.repeat(1001),
  })
  assert.equal(tooLong.ok, false)
  assert.equal(tooLong.error.code, 'validation_error')
})

test('someone outside the activity cannot send a message', async () => {
  const result = await emitAck(strangerSocket, 'message:send', {
    activity_id: mainActivity.id,
    message: 'Let me in',
  })

  assert.equal(result.ok, false)
  assert.equal(result.error.code, 'chat_forbidden')
})

test('a pending request cannot send a message', async () => {
  const result = await emitAck(pendingSocket, 'message:send', {
    activity_id: approvalActivity.id,
    message: 'Did you see my request?',
  })

  assert.equal(result.ok, false)
  assert.equal(result.error.code, 'chat_forbidden')
})

test('a message can be deleted by its sender and by the host', async () => {
  const own = await emitAck(memberSocket, 'message:send', {
    activity_id: mainActivity.id,
    message: 'This one will be removed',
  })
  assert.equal(own.ok, true)

  const deleted = await request(app)
    .delete(`/api/v1/activities/${mainActivity.id}/messages/${own.data.id}`)
    .set('Authorization', `Bearer ${member.accessToken}`)
  assert.equal(deleted.status, 200)

  const history = await request(app)
    .get(`/api/v1/activities/${mainActivity.id}/messages`)
    .set('Authorization', `Bearer ${member.accessToken}`)
  const removed = history.body.data.messages.find((message) => message.id === own.data.id)
  assert.equal(removed.is_deleted, true)
  assert.equal(removed.message, null)

  const again = await request(app)
    .delete(`/api/v1/activities/${mainActivity.id}/messages/${own.data.id}`)
    .set('Authorization', `Bearer ${member.accessToken}`)
  assert.equal(again.status, 404)
  assert.equal(again.body.error.code, 'message_not_found')

  const fromHost = await emitAck(hostSocket, 'message:send', {
    activity_id: mainActivity.id,
    message: 'Host message',
  })
  assert.equal(fromHost.ok, true)

  const memberTries = await request(app)
    .delete(`/api/v1/activities/${mainActivity.id}/messages/${fromHost.data.id}`)
    .set('Authorization', `Bearer ${member.accessToken}`)
  assert.equal(memberTries.status, 403)
  assert.equal(memberTries.body.error.code, 'cannot_delete_message')

  const hostDeletes = await request(app)
    .delete(`/api/v1/activities/${mainActivity.id}/messages/${fromHost.data.id}`)
    .set('Authorization', `Bearer ${host.accessToken}`)
  assert.equal(hostDeletes.status, 200)
})

test('someone outside the activity cannot delete a message', async () => {
  const sent = await emitAck(memberSocket, 'message:send', {
    activity_id: mainActivity.id,
    message: 'Private note',
  })
  assert.equal(sent.ok, true)

  const response = await request(app)
    .delete(`/api/v1/activities/${mainActivity.id}/messages/${sent.data.id}`)
    .set('Authorization', `Bearer ${stranger.accessToken}`)

  assert.equal(response.status, 403)
  assert.equal(response.body.error.code, 'chat_forbidden')
})

test('messages are capped at ten every ten seconds', async () => {
  // Send them together so the whole burst lands inside one ten second window.
  const results = await Promise.all(
    Array.from({ length: 11 }, (_, index) =>
      emitAck(rateSocket, 'message:send', {
        activity_id: rateActivity.id,
        message: `Message ${index + 1}`,
      }),
    ),
  )

  const accepted = results.filter((result) => result.ok).length
  const limited = results.filter(
    (result) => !result.ok && result.error.code === 'rate_limited',
  ).length

  assert.equal(accepted, 10)
  assert.equal(limited, 1)
})

test('history pages backwards with a cursor', async () => {
  const paged = await createActivity({ title: `Paged chat ${suffix}` })

  // Insert messages straight into the table so the order is predictable.
  for (let index = 5; index >= 1; index -= 1) {
    await pool.query(
      `insert into activity_messages (activity_id, sender_id, message, created_at)
       values ($1, $2, $3, now() - ($4 || ' minutes')::interval)`,
      [paged.id, host.id, `Message ${index}`, index],
    )
  }

  const first = await request(app)
    .get(`/api/v1/activities/${paged.id}/messages?limit=2`)
    .set('Authorization', `Bearer ${host.accessToken}`)
  assert.equal(first.status, 200)
  assert.deepEqual(
    first.body.data.messages.map((message) => message.message),
    ['Message 1', 'Message 2'],
  )
  assert.ok(first.body.data.next_cursor)

  const second = await request(app)
    .get(`/api/v1/activities/${paged.id}/messages?limit=2&cursor=${first.body.data.next_cursor}`)
    .set('Authorization', `Bearer ${host.accessToken}`)
  assert.deepEqual(
    second.body.data.messages.map((message) => message.message),
    ['Message 3', 'Message 4'],
  )

  const third = await request(app)
    .get(`/api/v1/activities/${paged.id}/messages?limit=2&cursor=${second.body.data.next_cursor}`)
    .set('Authorization', `Bearer ${host.accessToken}`)
  assert.deepEqual(
    third.body.data.messages.map((message) => message.message),
    ['Message 5'],
  )
  assert.equal(third.body.data.next_cursor, null)
})

test('a completed activity chat becomes read-only', async () => {
  const closed = await createActivity({ title: `Completed chat ${suffix}` })
  await join(closed.id, member)
  await enterRoom(memberSocket, closed.id)

  const completed = await request(app)
    .post(`/api/v1/activities/${closed.id}/complete`)
    .set('Authorization', `Bearer ${host.accessToken}`)
  assert.equal(completed.status, 200)

  const send = await emitAck(memberSocket, 'message:send', {
    activity_id: closed.id,
    message: 'Are we still here?',
  })
  assert.equal(send.ok, false)
  assert.equal(send.error.code, 'chat_closed')

  const rejoin = await emitAck(memberSocket, 'chat:join', { activity_id: closed.id })
  assert.equal(rejoin.ok, true)

  const sendAgain = await emitAck(memberSocket, 'message:send', {
    activity_id: closed.id,
    message: 'Still here?',
  })
  assert.equal(sendAgain.ok, false)
  assert.equal(sendAgain.error.code, 'chat_closed')

  const history = await request(app)
    .get(`/api/v1/activities/${closed.id}/messages`)
    .set('Authorization', `Bearer ${member.accessToken}`)
  assert.equal(history.status, 200)
})

test('a cancelled activity chat becomes read-only', async () => {
  const cancelled = await createActivity({ title: `Cancelled chat ${suffix}` })
  await join(cancelled.id, member)
  await enterRoom(memberSocket, cancelled.id)

  const cancelledResponse = await request(app)
    .post(`/api/v1/activities/${cancelled.id}/cancel`)
    .set('Authorization', `Bearer ${host.accessToken}`)
  assert.equal(cancelledResponse.status, 200)

  await enterRoom(memberSocket, cancelled.id)

  const send = await emitAck(memberSocket, 'message:send', {
    activity_id: cancelled.id,
    message: 'Too late?',
  })
  assert.equal(send.ok, false)
  assert.equal(send.error.code, 'chat_closed')

  const history = await request(app)
    .get(`/api/v1/activities/${cancelled.id}/messages`)
    .set('Authorization', `Bearer ${member.accessToken}`)
  assert.equal(history.status, 200)
})

test('removing a participant throws them out of the chat right away', async () => {
  const room = await createActivity({ title: `Removal chat ${suffix}` })
  await join(room.id, member)
  await enterRoom(memberSocket, room.id)

  const evicted = waitFor(memberSocket, 'chat:evicted')

  const removed = await request(app)
    .delete(`/api/v1/activities/${room.id}/participants/${member.id}`)
    .set('Authorization', `Bearer ${host.accessToken}`)
  assert.equal(removed.status, 200)

  const event = await evicted
  assert.equal(event.activity_id, room.id)
  assert.equal(event.reason, 'removed')

  const send = await emitAck(memberSocket, 'message:send', {
    activity_id: room.id,
    message: 'Can you still hear me?',
  })
  assert.equal(send.ok, false)
  assert.equal(send.error.code, 'chat_forbidden')

  const history = await request(app)
    .get(`/api/v1/activities/${room.id}/messages`)
    .set('Authorization', `Bearer ${member.accessToken}`)
  assert.equal(history.status, 403)
})

test('leaving an activity also closes the chat for that person', async () => {
  const room = await createActivity({ title: `Leave chat ${suffix}` })
  await join(room.id, member)
  await enterRoom(memberSocket, room.id)

  const evicted = waitFor(memberSocket, 'chat:evicted')

  const left = await request(app)
    .post(`/api/v1/activities/${room.id}/leave`)
    .set('Authorization', `Bearer ${member.accessToken}`)
  assert.equal(left.status, 200)

  const event = await evicted
  assert.equal(event.reason, 'left')

  const send = await emitAck(memberSocket, 'message:send', {
    activity_id: room.id,
    message: 'Bye',
  })
  assert.equal(send.ok, false)
  assert.equal(send.error.code, 'chat_forbidden')
})

test('invalid ids give clear errors', async () => {
  const badActivity = await request(app)
    .get('/api/v1/activities/not-a-uuid/messages')
    .set('Authorization', `Bearer ${host.accessToken}`)
  assert.equal(badActivity.status, 400)
  assert.equal(badActivity.body.error.code, 'validation_error')

  const unknown = await request(app)
    .get('/api/v1/activities/00000000-0000-4000-8000-000000000000/messages')
    .set('Authorization', `Bearer ${host.accessToken}`)
  assert.equal(unknown.status, 404)
  assert.equal(unknown.body.error.code, 'not_found')

  const badMessage = await request(app)
    .delete(`/api/v1/activities/${mainActivity.id}/messages/not-a-uuid`)
    .set('Authorization', `Bearer ${host.accessToken}`)
  assert.equal(badMessage.status, 400)
  assert.equal(badMessage.body.error.code, 'validation_error')

  const socket = await emitAck(memberSocket, 'chat:join', { activity_id: 'nope' })
  assert.equal(socket.ok, false)
  assert.equal(socket.error.code, 'validation_error')
})
