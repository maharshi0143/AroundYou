import { http } from '../lib/http.js'
import { unwrap } from './contract.js'

export async function report(payload) {
  const res = await http.post('/reports', payload)
  return unwrap(res)
}

export async function blockUser(userId) {
  const res = await http.post(`/users/${userId}/block`)
  return unwrap(res)
}

export async function unblockUser(userId) {
  const res = await http.delete(`/users/${userId}/block`)
  return unwrap(res)
}
