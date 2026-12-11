import './setup.js'
import test, { before, after } from 'node:test'
import assert from 'node:assert/strict'
import request from 'supertest'
import { app } from '../src/app.js'
import { pool } from '../src/config/database.js'
import { outbox } from '../src/services/email.service.js'

const PREFIX = 'm3-activities'
const PASSWORD = 'password123'
const suffix = `${Date.now()}-${Math.floor(Math.random() * 10000)}`

const HOST_CITY = `M3 Host City ${suffix}`
const CURSOR_CITY = `M3 Cursor City ${suffix}`
const PAST_CITY = `M3 Past City ${suffix}`

let categoryId
let host
let other
let unverified

function lastEmailTo(address) {
  const matches = outbox.filter((message) => message.to === address)
  return matches[matches.length - 1]
}

async function createUser(label, { verify = true } = {}) {
  const email = `${PREFIX}-${label}-${suffix}@example.com`

  const registration = await request(app).post('/api/v1/auth/register').send({
    email,
    password: PASSWORD,
    full_name: `M3 ${label}`,
    date_of_birth: '1998-03-04',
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

function futureIso(days, extraMinutes = 0) {
  return new Date(Date.now() + days * 24 * 60 * 60 * 1000 + extraMinutes * 60 * 1000).toISOString()
}

function activityPayload(overrides = {}) {
  return {
    category_id: categoryId,
    title: `Coffee walk ${suffix}`,
    description: 'A relaxed coffee walk for people who live nearby.',
    city: HOST_CITY,
    start_time: futureIso(2),
    max_participants: 4,
    joining_method: 'instant',
    location: {
      place_name: 'Corner Cafe',
      address: '12 Main Road, Testville',
      latitude: 18.5204,
      longitude: 73.8567,
      location_instructions: 'Ask for the table by the window.',
    },
    ...overrides,
  }
}

function createActivity(overrides = {}, token = host.accessToken) {
  return request(app)
    .post('/api/v1/activities')
    .set('Authorization', `Bearer ${token}`)
    .send(activityPayload(overrides))
}

function dateInTimeZone(iso, timeZone) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date(iso))
  const get = (type) => parts.find((part) => part.type === type).value
  return `${get('year')}-${get('month')}-${get('day')}`
}

before(async () => {
  const categories = await pool.query('select id from activity_categories order by name limit 1')
  assert.ok(categories.rows.length > 0, 'categories should be seeded')
  categoryId = categories.rows[0].id

  host = await createUser('host')
  other = await createUser('other')
  unverified = await createUser('unverified', { verify: false })
})

after(async () => {
  await pool.query(`delete from users where email like '${PREFIX}-%'`)
  await pool.end()
})

test('categories are public and seeded', async () => {
  const response = await request(app).get('/api/v1/categories')

  assert.equal(response.status, 200)
  assert.ok(Array.isArray(response.body.data.categories))
  assert.ok(response.body.data.categories.length >= 10)
  assert.ok(response.body.data.categories.some((category) => category.id === categoryId))
})

test('creating an activity requires a login', async () => {
  const response = await request(app).post('/api/v1/activities').send(activityPayload())

  assert.equal(response.status, 401)
  assert.equal(response.body.error.code, 'unauthorized')
})

test('creating an activity requires a verified email', async () => {
  const response = await createActivity({}, unverified.accessToken)

  assert.equal(response.status, 403)
  assert.equal(response.body.error.code, 'email_not_verified')
})

test('invalid activity details are rejected with clear messages', async () => {
  const badCategory = await createActivity({
    category_id: '00000000-0000-4000-8000-000000000000',
  })
  assert.equal(badCategory.status, 400)
  assert.equal(badCategory.body.error.code, 'invalid_category')

  const pastStart = await createActivity({
    start_time: new Date(Date.now() - 60 * 60 * 1000).toISOString(),
  })
  assert.equal(pastStart.status, 400)
  assert.equal(pastStart.body.error.code, 'start_time_in_past')

  const endBeforeStart = await createActivity({
    start_time: futureIso(2),
    end_time: futureIso(1),
  })
  assert.equal(endBeforeStart.status, 400)
  assert.equal(endBeforeStart.body.error.code, 'validation_error')

  const badCoordinates = await createActivity({
    location: {
      place_name: 'Nowhere',
      address: 'Somewhere on the map',
      latitude: 200,
      longitude: 73.85,
    },
  })
  assert.equal(badCoordinates.status, 400)
  assert.equal(badCoordinates.body.error.code, 'validation_error')

  const missingLocation = await createActivity({ location: undefined })
  assert.equal(missingLocation.status, 400)
  assert.equal(missingLocation.body.error.code, 'validation_error')
})

test('a verified host can publish an activity', async () => {
  const response = await createActivity()

  assert.equal(response.status, 201, JSON.stringify(response.body))

  const activity = response.body.data
  assert.equal(activity.status, 'published')
  assert.equal(activity.host.id, host.id)
  assert.equal(activity.category.id, categoryId)
  assert.equal(activity.approved_count, 0)
  assert.equal(activity.seats_left, activity.max_participants)
  assert.equal(activity.timezone, 'Asia/Kolkata')

  // The exact address is not part of the public activity response.
  assert.equal(activity.address, undefined)
  assert.equal(activity.place_name, undefined)
  assert.equal(activity.location_instructions, undefined)
  assert.equal(activity.coarse_location.latitude, 18.52)
  assert.equal(activity.coarse_location.longitude, 73.86)
})

test('drafts are visible to the host but hidden from guests', async () => {
  const response = await createActivity({ status: 'draft' })
  assert.equal(response.status, 201)
  assert.equal(response.body.data.status, 'draft')

  const draftId = response.body.data.id

  const asGuest = await request(app).get(`/api/v1/activities/${draftId}`)
  assert.equal(asGuest.status, 404)
  assert.equal(asGuest.body.error.code, 'not_found')

  const asHost = await request(app)
    .get(`/api/v1/activities/${draftId}`)
    .set('Authorization', `Bearer ${host.accessToken}`)
  assert.equal(asHost.status, 200)
  assert.equal(asHost.body.data.status, 'draft')
})

test('discovery returns only published activities in the chosen city', async () => {
  const response = await request(app).get('/api/v1/activities').query({ city: HOST_CITY })

  assert.equal(response.status, 200)
  assert.ok(Array.isArray(response.body.data.activities))
  assert.ok(response.body.data.activities.length > 0)

  for (const activity of response.body.data.activities) {
    assert.equal(activity.status, 'published')
    assert.equal(activity.city, HOST_CITY)
    assert.ok(activity.host.full_name)
    assert.ok(activity.category.name)
  }
})

test('discovery supports category, search, date and availability filters', async () => {
  const published = await createActivity({
    title: `Filter coffee ${suffix}`,
    start_time: futureIso(3),
  })
  assert.equal(published.status, 201)
  const activity = published.body.data

  const byCategory = await request(app)
    .get('/api/v1/activities')
    .query({ city: HOST_CITY, category_id: categoryId })
  assert.ok(byCategory.body.data.activities.some((item) => item.id === activity.id))

  const bySearch = await request(app)
    .get('/api/v1/activities')
    .query({ city: HOST_CITY, search: suffix })
  assert.ok(bySearch.body.data.activities.some((item) => item.id === activity.id))

  const onTheDay = dateInTimeZone(activity.start_time, 'Asia/Kolkata')
  const byDate = await request(app)
    .get('/api/v1/activities')
    .query({ city: HOST_CITY, date: onTheDay })
  assert.ok(byDate.body.data.activities.some((item) => item.id === activity.id))

  const wrongDate = await request(app)
    .get('/api/v1/activities')
    .query({ city: HOST_CITY, date: '2000-01-01' })
  assert.equal(wrongDate.body.data.activities.length, 0)

  const full = await createActivity({ title: `Full meetup ${suffix}`, max_participants: 1 })
  assert.equal(full.status, 201)

  await pool.query(
    `insert into activity_participants (activity_id, user_id, status)
     values ($1, $2, 'approved')`,
    [full.body.data.id, other.id],
  )

  const available = await request(app)
    .get('/api/v1/activities')
    .query({ city: HOST_CITY, available_only: 'true' })
  assert.ok(!available.body.data.activities.some((item) => item.id === full.body.data.id))

  const all = await request(app)
    .get('/api/v1/activities')
    .query({ city: HOST_CITY, search: suffix })
  const fullItem = all.body.data.activities.find((item) => item.id === full.body.data.id)
  assert.ok(fullItem)
  assert.equal(fullItem.approved_count, 1)
  assert.equal(fullItem.seats_left, 0)
})

test('discovery uses a stable cursor for the next page', async () => {
  for (let index = 0; index < 3; index += 1) {
    const response = await createActivity({
      title: `Cursor meetup ${index} ${suffix}`,
      city: CURSOR_CITY,
      start_time: futureIso(4, index * 30),
    })
    assert.equal(response.status, 201)
  }

  const first = await request(app)
    .get('/api/v1/activities')
    .query({ city: CURSOR_CITY, limit: 2 })

  assert.equal(first.status, 200)
  assert.equal(first.body.data.activities.length, 2)
  assert.ok(first.body.data.next_cursor)

  const firstTimes = first.body.data.activities.map((item) => new Date(item.start_time).getTime())
  assert.ok(firstTimes[0] <= firstTimes[1])

  const second = await request(app)
    .get('/api/v1/activities')
    .query({ city: CURSOR_CITY, limit: 2, cursor: first.body.data.next_cursor })

  assert.equal(second.status, 200)
  assert.equal(second.body.data.activities.length, 1)
  assert.equal(second.body.data.next_cursor, null)

  const badCursor = await request(app)
    .get('/api/v1/activities')
    .query({ city: CURSOR_CITY, cursor: 'not-a-real-cursor' })
  assert.equal(badCursor.status, 400)
  assert.equal(badCursor.body.error.code, 'invalid_cursor')

  const bigLimit = await request(app).get('/api/v1/activities').query({ limit: 51 })
  assert.equal(bigLimit.status, 400)
  assert.equal(bigLimit.body.error.code, 'validation_error')
})

test('a public activity detail shows a coarse area and hides the exact place', async () => {
  const created = await createActivity()
  const id = created.body.data.id

  const response = await request(app).get(`/api/v1/activities/${id}`)

  assert.equal(response.status, 200)
  assert.equal(response.body.data.id, id)
  assert.ok(response.body.data.coarse_location)
  assert.equal(response.body.data.address, undefined)
  assert.equal(response.body.data.place_name, undefined)

  const unknown = await request(app).get(
    '/api/v1/activities/00000000-0000-4000-8000-000000000000',
  )
  assert.equal(unknown.status, 404)

  const invalid = await request(app).get('/api/v1/activities/not-a-uuid')
  assert.equal(invalid.status, 400)
  assert.equal(invalid.body.error.code, 'validation_error')
})

test('only the host can update an activity before it starts', async () => {
  const created = await createActivity()
  const id = created.body.data.id

  const notHost = await request(app)
    .patch(`/api/v1/activities/${id}`)
    .set('Authorization', `Bearer ${other.accessToken}`)
    .send({ title: 'Changed by someone else' })
  assert.equal(notHost.status, 403)
  assert.equal(notHost.body.error.code, 'not_activity_host')

  const empty = await request(app)
    .patch(`/api/v1/activities/${id}`)
    .set('Authorization', `Bearer ${host.accessToken}`)
    .send({})
  assert.equal(empty.status, 400)
  assert.equal(empty.body.error.code, 'validation_error')

  const updated = await request(app)
    .patch(`/api/v1/activities/${id}`)
    .set('Authorization', `Bearer ${host.accessToken}`)
    .send({ title: 'Updated coffee walk' })
  assert.equal(updated.status, 200)
  assert.equal(updated.body.data.title, 'Updated coffee walk')

  const pastActivity = await pool.query(
    `insert into activities
       (host_id, category_id, title, description, city, start_time,
        max_participants, joining_method, status)
     values ($1, $2, 'Past meetup', 'This activity has already started.', $3,
             now() - interval '2 hours', 4, 'instant', 'published')
     returning id`,
    [host.id, categoryId, PAST_CITY],
  )

  const afterStart = await request(app)
    .patch(`/api/v1/activities/${pastActivity.rows[0].id}`)
    .set('Authorization', `Bearer ${host.accessToken}`)
    .send({ title: 'Too late to change' })
  assert.equal(afterStart.status, 400)
  assert.equal(afterStart.body.error.code, 'activity_started')
})

test('a draft can be published by its host', async () => {
  const created = await createActivity({ status: 'draft' })
  const id = created.body.data.id

  const published = await request(app)
    .patch(`/api/v1/activities/${id}`)
    .set('Authorization', `Bearer ${host.accessToken}`)
    .send({ status: 'published' })

  assert.equal(published.status, 200)
  assert.equal(published.body.data.status, 'published')
})

test('only the host can cancel, and a cancelled activity leaves discovery', async () => {
  const created = await createActivity({ title: `Cancel meetup ${suffix}` })
  const id = created.body.data.id

  const notHost = await request(app)
    .post(`/api/v1/activities/${id}/cancel`)
    .set('Authorization', `Bearer ${other.accessToken}`)
  assert.equal(notHost.status, 403)

  const cancelled = await request(app)
    .post(`/api/v1/activities/${id}/cancel`)
    .set('Authorization', `Bearer ${host.accessToken}`)
  assert.equal(cancelled.status, 200)
  assert.equal(cancelled.body.data.status, 'cancelled')

  const again = await request(app)
    .post(`/api/v1/activities/${id}/cancel`)
    .set('Authorization', `Bearer ${host.accessToken}`)
  assert.equal(again.status, 400)
  assert.equal(again.body.error.code, 'cannot_cancel')

  const discovery = await request(app).get('/api/v1/activities').query({ city: HOST_CITY })
  assert.ok(!discovery.body.data.activities.some((activity) => activity.id === id))
})

test('only the host can complete a published activity', async () => {
  const created = await createActivity({ title: `Complete meetup ${suffix}` })
  const id = created.body.data.id

  const notHost = await request(app)
    .post(`/api/v1/activities/${id}/complete`)
    .set('Authorization', `Bearer ${other.accessToken}`)
  assert.equal(notHost.status, 403)

  const completed = await request(app)
    .post(`/api/v1/activities/${id}/complete`)
    .set('Authorization', `Bearer ${host.accessToken}`)
  assert.equal(completed.status, 200)
  assert.equal(completed.body.data.status, 'completed')

  const again = await request(app)
    .post(`/api/v1/activities/${id}/complete`)
    .set('Authorization', `Bearer ${host.accessToken}`)
  assert.equal(again.status, 400)
  assert.equal(again.body.error.code, 'cannot_complete')
})

test('the exact location is shared only with the host and approved participants', async () => {
  const created = await createActivity({ title: `Location meetup ${suffix}` })
  const id = created.body.data.id

  const guest = await request(app).get(`/api/v1/activities/${id}/location`)
  assert.equal(guest.status, 401)

  const stranger = await request(app)
    .get(`/api/v1/activities/${id}/location`)
    .set('Authorization', `Bearer ${other.accessToken}`)
  assert.equal(stranger.status, 403)
  assert.equal(stranger.body.error.code, 'location_forbidden')

  const asHost = await request(app)
    .get(`/api/v1/activities/${id}/location`)
    .set('Authorization', `Bearer ${host.accessToken}`)
  assert.equal(asHost.status, 200)
  assert.equal(asHost.body.data.address, '12 Main Road, Testville')
  assert.equal(asHost.body.data.latitude, 18.5204)
  assert.ok(asHost.body.data.directions_url.includes('18.5204,73.8567'))

  await pool.query(
    `insert into activity_participants (activity_id, user_id, status)
     values ($1, $2, 'approved')`,
    [id, other.id],
  )

  const asApproved = await request(app)
    .get(`/api/v1/activities/${id}/location`)
    .set('Authorization', `Bearer ${other.accessToken}`)
  assert.equal(asApproved.status, 200)

  await pool.query(
    `insert into activity_participants (activity_id, user_id, status)
     values ($1, $2, 'pending')`,
    [id, unverified.id],
  )

  const asPending = await request(app)
    .get(`/api/v1/activities/${id}/location`)
    .set('Authorization', `Bearer ${unverified.accessToken}`)
  assert.equal(asPending.status, 403)
})

test('the host can list their own activities in every status', async () => {
  const response = await request(app)
    .get('/api/v1/activities/mine')
    .set('Authorization', `Bearer ${host.accessToken}`)

  assert.equal(response.status, 200)
  assert.ok(response.body.data.activities.length > 0)

  for (const activity of response.body.data.activities) {
    assert.equal(activity.host.id, host.id)
  }

  const statuses = new Set(response.body.data.activities.map((activity) => activity.status))
  assert.ok(statuses.has('published'))
  assert.ok(statuses.has('draft'))

  const otherList = await request(app)
    .get('/api/v1/activities/mine')
    .set('Authorization', `Bearer ${other.accessToken}`)
  assert.ok(!otherList.body.data.activities.some((activity) => activity.host.id === host.id))

  const guest = await request(app).get('/api/v1/activities/mine')
  assert.equal(guest.status, 401)
})
