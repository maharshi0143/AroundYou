import { useEffect, useMemo, useRef, useState } from 'react'
import { useAuthStore } from '../stores/auth.store.js'
import { useJoinCacheStore } from '../stores/joinCache.store.js'
import * as authApi from '../api/auth.api.js'
import { disconnectSocket } from '../lib/socket.js'
import { AuthContext } from './auth.js'

export function AuthProvider({ children }) {
  const { accessToken, user, profile, setSession, clearSession, setBootstrapped } = useAuthStore()
  const clearJoinCache = useJoinCacheStore((s) => s.clearForUser)
  const [loading, setLoading] = useState(true)
  const bootRef = useRef(null)

  useEffect(() => {
    let mounted = true
    const run = async () => {
      // Share one refresh across React 18 StrictMode mount/cleanup/mount cycle
      // to avoid rotating the refresh token twice (second call would 401).
      if (!bootRef.current) bootRef.current = authApi.refresh().catch(() => null)
      const refreshed = await bootRef.current
      if (!mounted) return

      if (refreshed?.access_token) {
        const currentUser = useAuthStore.getState().user
        const nextUser = refreshed.user
        // Defense in depth: never silently switch identity across tabs.
        if (currentUser?.id && nextUser?.id && currentUser.id !== nextUser.id) {
          clearJoinCache(currentUser.id)
          clearSession()
          disconnectSocket()
          try { sessionStorage.setItem('ay_auth_notice', 'You were signed in as a different account in another tab. Please log in again.') } catch { /* ignore */ }
        } else {
          setSession({ accessToken: refreshed.access_token, user: refreshed.user })
          try {
            const me = await authApi.getMe()
            if (!mounted) return
            const meId = me?.user?.id
            const sessionId = useAuthStore.getState().user?.id
            if (sessionId && meId && sessionId !== meId) {
              clearJoinCache(sessionId)
              clearSession()
              disconnectSocket()
              try { sessionStorage.setItem('ay_auth_notice', 'You were signed in as a different account in another tab. Please log in again.') } catch { /* ignore */ }
            } else {
              setSession({ user: me.user, profile: me.profile })
            }
          } catch {
            // keep minimal session
          }
        }
      }

      if (mounted) {
        setBootstrapped(true)
        setLoading(false)
      }
    }
    void run()
    return () => { mounted = false }
  }, [setBootstrapped, setSession, clearSession, clearJoinCache])

  const value = useMemo(() => ({
    user,
    profile,
    accessToken,
    isAuthenticated: Boolean(accessToken),
    loading,
    async login(credentials) {
      const data = await authApi.login(credentials)
      setSession({ accessToken: data.access_token, user: data.user })
      const me = await authApi.getMe()
      setSession({ profile: me.profile, user: me.user || data.user })
      return me
    },
    async register(payload) {
      const data = await authApi.register(payload)
      return data
    },
    async logout() {
      try { await authApi.logout() } catch { /* ignore */ }
      disconnectSocket()
      if (user?.id) clearJoinCache(user.id)
      clearSession()
    },
    async refreshProfile() {
      const me = await authApi.getMe()
      setSession({ profile: me.profile, user: me.user || user })
      return me
    },
  }), [user, profile, accessToken, loading, setSession, clearSession, clearJoinCache])

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
