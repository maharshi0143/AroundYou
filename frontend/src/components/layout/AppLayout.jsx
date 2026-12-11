import { Outlet, useLocation, useNavigate } from 'react-router-dom'
import { Navbar, Footer } from './LayoutParts.jsx'

export function AppLayout() {
  const location = useLocation()
  const nav = useNavigate()
  const landing = location.pathname === '/'

  const handleLandingClick = (e) => {
    if (!landing) return
    const target = e.target
    if (!(target instanceof Element)) return
    const anchor = target.closest('a,button,[role="button"]')
    if (!anchor) return
    // Allow in-page section navigation (e.g. How it works).
    const href = anchor.getAttribute('href') || ''
    if (href.startsWith('#')) return
    const intent = anchor.getAttribute('data-auth-intent')
    if (intent) {
      e.preventDefault()
      nav(intent === 'register' ? '/register' : '/login')
      return
    }
    // Gate auth/host CTAs only; keep landing content viewable.
    if (href === '/register' || href === '/create') { e.preventDefault(); nav('/register'); return }
    if (href === '/login' || href === '/discover') { e.preventDefault(); nav('/login') }
  }

  return (
    <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column' }} onClickCapture={handleLandingClick}>
      <Navbar />
      <main style={{ flex: 1 }} id="main-content">
        <Outlet />
      </main>
      <Footer />
    </div>
  )
}
