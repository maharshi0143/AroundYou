import { unwrap } from './contract.js'
import { http } from '../lib/http.js'

export async function getPublicStats() {
  const res = await http.get('/public/stats')
  return unwrap(res)
}
