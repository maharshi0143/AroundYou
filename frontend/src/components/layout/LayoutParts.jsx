import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom'
import { List, X } from '@phosphor-icons/react'
import { useState } from 'react'
import { useAuth } from '../../app/auth.js'
import logo from '../../assets/logo.png'

const linkStyle = ({ isActive }) => ({ color: isActive ? 'var(--color-ink)' : 'var(--color-ink-muted)', fontWeight: 600, fontSize: '.95rem' })

function NavLinks({ isAuthenticated, user, onNavigate, onLogout, mobile = false, landing = false }) {
  const close = () => onNavigate?.()
  const goAuth = (to) => (e) => { if (landing) { e.preventDefault(); onNavigate?.(to) } else { close() } }
  const howHref = landing ? '#how-it-works' : '/#how-it-works'
  const howClick = (e) => {
    if (landing) {
      e.preventDefault()
      document.getElementById('how-it-works')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
      close()
    } else { close() }
  }
  return (
    <>
      <NavLink to="/discover" style={linkStyle} onClick={close}>Discover</NavLink>
      <a href={howHref} style={{ color: 'var(--color-ink-muted)', fontWeight: 600, fontSize: '.95rem' }} onClick={howClick}>How it works</a>
      {isAuthenticated ? (
        <>
          <NavLink to="/my-activities" style={linkStyle} onClick={close}>My activities</NavLink>
          <NavLink to="/profile" style={linkStyle} onClick={close}>Profile</NavLink>
          <NavLink to="/settings" style={linkStyle} onClick={close}>Settings</NavLink>
          <span className="nav-greeting">Hi, {user?.profile?.full_name?.split(' ')[0] || user?.email?.split('@')[0] || 'there'}</span>
          <button className="btn btn-secondary btn-sm" type="button" onClick={onLogout} style={mobile ? { width: '100%' } : undefined}>Log out</button>
        </>
      ) : (
        <>
          <Link to="/login" className="btn btn-secondary btn-sm" data-auth-intent="login" onClick={goAuth('/login')} style={mobile ? { width: '100%' } : undefined}>Log in</Link>
          <Link to="/register" className="btn btn-primary btn-sm" data-auth-intent="register" onClick={goAuth('/register')} style={mobile ? { width: '100%' } : undefined}>Get started</Link>
        </>
      )}
    </>
  )
}

export function Navbar() {
  const { isAuthenticated, user, logout } = useAuth()
  const location = useLocation()
  const nav = useNavigate()
  const [open, setOpen] = useState(false)
  const landing = location.pathname === '/'

  const navigate = (to) => { setOpen(false); if (to) nav(to) }
  const handleLogout = () => { logout(); setOpen(false); nav('/') }

  return (
    <header className="nav-glass">
      <div className="container-shell nav-row">
        <Link to="/" className="brand-mark" onClick={() => setOpen(false)}>
          <img src={logo} alt="Around You logo" className="brand-logo" />
          <span className="brand-wordmark">Around You</span>
        </Link>
        <nav className="desktop-nav" aria-label="Primary">
          <NavLinks isAuthenticated={isAuthenticated} user={user} onNavigate={navigate} onLogout={handleLogout} landing={landing} />
        </nav>
        <button className="mobile-nav-toggle" aria-label={open ? 'Close menu' : 'Open menu'} aria-expanded={open} onClick={() => setOpen((v) => !v)}>
          {open ? <X size={22} /> : <List size={22} />}
        </button>
      </div>
      {open && (
        <div className="mobile-nav-panel container-shell">
          <div className="card mobile-nav-card">
            <NavLinks isAuthenticated={isAuthenticated} user={user} onNavigate={navigate} onLogout={handleLogout} mobile landing={landing} />
          </div>
        </div>
      )}
    </header>
  )
}

export function Footer() {
  const location = useLocation()
  const landing = location.pathname === '/'
  const howHref = landing ? '#how-it-works' : '/#how-it-works'
  const onHow = (e) => { if (landing) { e.preventDefault(); document.getElementById('how-it-works')?.scrollIntoView({ behavior: 'smooth', block: 'start' }) } }
  return (
    <footer className="site-footer">
      <div className="container-shell footer-grid">
        <div>
          <div className="footer-brand-wrap">
            <img src={logo} alt="Around You logo" className="footer-brand-logo" />
            <div className="footer-brand">Around You</div>
          </div>
          <p className="footer-tagline">Find people nearby. Do something real.</p>
          <p className="footer-note">Real activities. Real hosts. Clear safety.</p>
        </div>
        <div className="footer-links">
          <div className="footer-heading">Explore</div>
          <Link to="/discover">Discover activities</Link>
          <Link to="/create" data-auth-intent="register">Host an activity</Link>
          <a href={howHref} onClick={onHow}>How it works</a>
        </div>
        <div className="footer-links">
          <div className="footer-heading">Cities</div>
          <div className="footer-muted">Bengaluru · Hyderabad · Vijayawada</div>
          <div className="footer-muted">Mumbai · Chennai</div>
          <div className="footer-copy">© {new Date().getFullYear()} Around You. All rights reserved.</div>
        </div>
      </div>
    </footer>
  )
}
