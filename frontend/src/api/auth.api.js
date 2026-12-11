import { http } from '../lib/http.js'
import { unwrap } from './contract.js'

export async function register(payload) {
  const res = await http.post('/auth/register', payload)
  return unwrap(res)
}

export async function login(payload) {
  const res = await http.post('/auth/login', payload)
  return unwrap(res)
}

export async function refresh() {
  const res = await http.post('/auth/refresh')
  return unwrap(res)
}

export async function logout() {
  const res = await http.post('/auth/logout')
  return unwrap(res)
}

export async function logoutAll() {
  const res = await http.post('/auth/logout-all')
  return unwrap(res)
}

export async function getMe() {
  const res = await http.get('/users/me')
  return unwrap(res)
}

export async function updateMe(payload) {
  const res = await http.patch('/users/me', payload)
  return unwrap(res)
}

export async function verifyEmail(token) {
  const res = await http.post('/auth/verify-email', { token })
  return unwrap(res)
}

export async function resendVerification() {
  const res = await http.post('/auth/resend-verification')
  return unwrap(res)
}

export async function forgotPassword(payload) {
  const body = typeof payload === 'string' ? { email: payload } : payload
  const res = await http.post('/auth/forgot-password', body)
  return unwrap(res)
}

export async function resetPassword(payload) {
  const res = await http.post('/auth/reset-password', payload)
  return unwrap(res)
}

export async function changePassword(payload) {
  const res = await http.post('/auth/change-password', payload)
  return unwrap(res)
}

export async function changeEmail(payload) {
  const res = await http.post('/auth/change-email', payload)
  return unwrap(res)
}

export async function deleteAccount(payload) {
  const res = await http.delete('/auth/account', { data: payload })
  return unwrap(res)
}
