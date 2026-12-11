import axios from 'axios'
import { env } from '../config/env.js'
import { normalizeError } from '../api/contract.js'
import { useAuthStore } from '../stores/auth.store.js'
import { useJoinCacheStore } from '../stores/joinCache.store.js'
import { disconnectSocket } from './socket.js'

export const http = axios.create({
  baseURL: env.apiUrl,
  withCredentials: true,
  headers: { 'Content-Type': 'application/json' },
})

let refreshPromise = null

function forceSessionReset(message) {
  const { user } = useAuthStore.getState()
  if (user?.id) useJoinCacheStore.getState().clearForUser(user.id)
  useAuthStore.getState().clearSession()
  disconnectSocket()
  try { sessionStorage.setItem('ay_auth_notice', message) } catch { /* ignore */ }
}

async function refreshAccessToken() {
  if (!refreshPromise) {
    refreshPromise = http
      .post('/auth/refresh')
      .then((res) => {
        const data = res.data?.data
        const currentUser = useAuthStore.getState().user
        const nextUser = data?.user
        // Same browser profile shares one refresh cookie across tabs.
        // If another tab logged into a different account, do NOT silently
        // switch this tab's identity (that caused actions to run as the wrong user).
        if (currentUser?.id && nextUser?.id && currentUser.id !== nextUser.id) {
          forceSessionReset('You were signed in as a different account in another tab. Please log in again.')
          const err = new Error('You were signed in as a different account in another tab. Please log in again.')
          err.code = 'session_changed'
          err.status = 401
          err.response = { status: 401, data: { error: { code: 'session_changed', message: err.message } } }
          throw err
        }
        useAuthStore.getState().setSession({ accessToken: data?.access_token, user: data?.user })
        return data?.access_token
      })
      .finally(() => {
        refreshPromise = null
      })
  }
  return refreshPromise
}

http.interceptors.request.use((config) => {
  const token = useAuthStore.getState().accessToken
  if (token) config.headers.Authorization = `Bearer ${token}`
  return config
})

http.interceptors.response.use(
  (response) => response,
  async (error) => {
    const original = error.config
    const status = error?.response?.status
    const url = original?.url || ''
    const isAuthRoute = url.includes('/auth/login') || url.includes('/auth/register') || url.includes('/auth/refresh')
    if (status === 401 && !original?._retry && !isAuthRoute) {
      original._retry = true
      try {
        const token = await refreshAccessToken()
        if (token) {
          original.headers.Authorization = `Bearer ${token}`
          return http(original)
        }
      } catch {
        useAuthStore.getState().clearSession()
      }
    }
    return Promise.reject(normalizeError(error))
  },
)
