import { useEffect, useRef } from 'react'
import { env } from '../../config/env.js'

let scriptPromise = null
function loadTurnstile() {
  if (window.turnstile) return Promise.resolve(window.turnstile)
  if (!scriptPromise) {
    scriptPromise = new Promise((resolve, reject) => {
      const existing = document.querySelector('script[data-turnstile="true"]')
      if (existing) {
        existing.addEventListener('load', () => resolve(window.turnstile))
        existing.addEventListener('error', reject)
        return
      }
      const s = document.createElement('script')
      s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'
      s.async = true
      s.defer = true
      s.dataset.turnstile = 'true'
      s.onload = () => resolve(window.turnstile)
      s.onerror = () => reject(new Error('Failed to load Turnstile'))
      document.head.appendChild(s)
    })
  }
  return scriptPromise
}

export function TurnstileField({ onToken, resetKey }) {
  const containerRef = useRef(null)
  const widgetIdRef = useRef(null)

  useEffect(() => {
    if (!env.turnstileSiteKey) return
    let cancelled = false
    loadTurnstile().then((turnstile) => {
      if (cancelled || !containerRef.current || !turnstile) return
      if (widgetIdRef.current !== null) {
        try { turnstile.remove(widgetIdRef.current) } catch { /* noop */ }
        widgetIdRef.current = null
      }
      containerRef.current.innerHTML = ''
      widgetIdRef.current = turnstile.render(containerRef.current, {
        sitekey: env.turnstileSiteKey,
        theme: 'light',
        callback: (token) => onToken(token),
        'expired-callback': () => onToken(''),
        'error-callback': () => onToken(''),
      })
    }).catch(() => {
      onToken('')
    })
    return () => {
      cancelled = true
      const t = window.turnstile
      if (widgetIdRef.current !== null && t) {
        try { t.remove(widgetIdRef.current) } catch { /* noop */ }
        widgetIdRef.current = null
      }
    }
  }, [onToken, resetKey])

  if (!env.turnstileSiteKey) return null

  return <div ref={containerRef} className="turnstile-field" />
}
