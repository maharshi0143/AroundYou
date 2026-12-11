import './setup.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import { calculateAge, isAtLeast18 } from '../src/utils/age.js'
import { isRealDate } from '../src/validators/auth.validator.js'

test('calculateAge counts a birthday that has already happened', () => {
  assert.equal(calculateAge('2000-01-01'), new Date().getUTCFullYear() - 2000)
})

test('calculateAge does not count a birthday later this year', () => {
  const nextYear = new Date()
  nextYear.setUTCFullYear(nextYear.getUTCFullYear() - 20)

  // A date one day after today, 20 years ago, has not had its birthday yet.
  nextYear.setUTCDate(nextYear.getUTCDate() + 1)

  const dateOfBirth = nextYear.toISOString().slice(0, 10)
  assert.equal(calculateAge(dateOfBirth), 19)
})

test('isAtLeast18 accepts an adult and rejects a child', () => {
  assert.equal(isAtLeast18('2000-01-01'), true)
  assert.equal(isAtLeast18(`${new Date().getUTCFullYear()}-01-01`), false)
})

test('isRealDate rejects dates that do not exist', () => {
  assert.equal(isRealDate('2000-02-29'), true)
  assert.equal(isRealDate('2023-02-29'), false)
  assert.equal(isRealDate('2000-02-30'), false)
  assert.equal(isRealDate('2000-13-01'), false)
})
