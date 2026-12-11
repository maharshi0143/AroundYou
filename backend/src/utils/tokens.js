import { createHash, randomBytes } from 'node:crypto'

// Creates a random token for the user and the hash that is stored in the
// database. Only the hash is ever kept, so a database leak does not expose
// working links.
export function createToken() {
  const token = randomBytes(32).toString('hex')
  return { token, tokenHash: hashToken(token) }
}

export function hashToken(token) {
  return createHash('sha256').update(token).digest('hex')
}
