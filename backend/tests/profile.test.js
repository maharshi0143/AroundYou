import './setup.js'
import test, { before, after } from 'node:test'
import assert from 'node:assert/strict'
import request from 'supertest'
import { app } from '../src/app.js'
import { pool } from '../src/config/database.js'

const PREFIX = 'm2-profile'
const PASSWORD = 'password123'

const suffix = `${Date.now()}-${Math.floor(Math.random() * 10000)}`
const email = `${PREFIX}-${suffix}@example.com`

let userId
let accessToken
let categoryId

before(async () => {
  const categories = await pool.query('select id from activity_categories order by name limit 1')
  assert.ok(categories.rows.length > 0, 'categories should be seeded')
  categoryId = categories.rows[0].id

  const registration = await request(app).post('/api/v1/auth/register').send({
    email,
    password: PASSWORD,
    full_name: 'Profile Person',
    date_of_birth: '1999-05-20',
    gender: 'female',
    city: 'Mumbai',
  })

  assert.equal(registration.status, 201)
  userId = registration.body.data.user.id

  const login = await request(app).post('/api/v1/auth/login').send({ email, password: PASSWORD })
  assert.equal(login.status, 200)
  accessToken = login.body.data.access_token
})

after(async () => {
  await pool.query(`delete from users where email like '${PREFIX}-%'`)
  await pool.end()
})

test('the current user can read their own account and profile', async () => {
  const response = await request(app)
    .get('/api/v1/users/me')
    .set('Authorization', `Bearer ${accessToken}`)

  assert.equal(response.status, 200)
  assert.equal(response.body.data.user.id, userId)
  assert.equal(response.body.data.user.email, email)
  assert.equal(response.body.data.profile.full_name, 'Profile Person')
  assert.equal(response.body.data.profile.city, 'Mumbai')
  assert.deepEqual(response.body.data.interests, [])
})

test('the current user can update profile fields', async () => {
  const response = await request(app)
    .patch('/api/v1/users/me')
    .set('Authorization', `Bearer ${accessToken}`)
    .send({ full_name: 'Updated Person', city: 'Bengaluru', bio: 'I like long walks.' })

  assert.equal(response.status, 200)
  assert.equal(response.body.data.profile.full_name, 'Updated Person')
  assert.equal(response.body.data.profile.city, 'Bengaluru')
  assert.equal(response.body.data.profile.bio, 'I like long walks.')
})

test('the current user can choose interests', async () => {
  const response = await request(app)
    .patch('/api/v1/users/me')
    .set('Authorization', `Bearer ${accessToken}`)
    .send({ interests: [categoryId] })

  assert.equal(response.status, 200)
  assert.equal(response.body.data.interests.length, 1)
  assert.equal(response.body.data.interests[0].id, categoryId)
})

test('interests that do not exist are rejected', async () => {
  const response = await request(app)
    .patch('/api/v1/users/me')
    .set('Authorization', `Bearer ${accessToken}`)
    .send({ interests: ['00000000-0000-4000-8000-000000000000'] })

  assert.equal(response.status, 400)
  assert.equal(response.body.error.code, 'invalid_interest')
})

test('an empty profile update is rejected', async () => {
  const response = await request(app)
    .patch('/api/v1/users/me')
    .set('Authorization', `Bearer ${accessToken}`)
    .send({})

  assert.equal(response.status, 400)
  assert.equal(response.body.error.code, 'validation_error')
})

test('profile fields are validated', async () => {
  const shortName = await request(app)
    .patch('/api/v1/users/me')
    .set('Authorization', `Bearer ${accessToken}`)
    .send({ full_name: 'A' })

  assert.equal(shortName.status, 400)

  const badImage = await request(app)
    .patch('/api/v1/users/me')
    .set('Authorization', `Bearer ${accessToken}`)
    .send({ profile_image: 'not-a-url' })

  assert.equal(badImage.status, 400)
})

test('a public profile hides private fields', async () => {
  const response = await request(app).get(`/api/v1/users/${userId}`)

  assert.equal(response.status, 200)
  assert.equal(response.body.data.full_name, 'Updated Person')
  assert.equal(response.body.data.city, 'Bengaluru')
  assert.equal(response.body.data.email, undefined)
  assert.equal(response.body.data.date_of_birth, undefined)
  assert.equal(response.body.data.account_status, undefined)
})

test('an unknown public profile returns 404', async () => {
  const response = await request(app).get('/api/v1/users/00000000-0000-4000-8000-000000000000')

  assert.equal(response.status, 404)
  assert.equal(response.body.error.code, 'not_found')
})

test('an invalid user id is rejected', async () => {
  const response = await request(app).get('/api/v1/users/not-a-uuid')

  assert.equal(response.status, 400)
  assert.equal(response.body.error.code, 'validation_error')
})
