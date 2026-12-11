import { Link } from 'react-router-dom'
import { Card } from '../components/ui/primitives.jsx'

export function NotFoundPage() {
  return (
    <div className="container-shell" style={{ padding: '56px 0 72px' }}>
      <Card style={{ maxWidth: 560, margin: '0 auto', padding: 32 }}>
        <p className="eyebrow">404</p>
        <h1 style={{ fontFamily: 'var(--font-display)', fontSize: '2.6rem', margin: '12px 0 10px' }}>This page wandered off.</h1>
        <p style={{ color: 'var(--color-ink-muted)', lineHeight: 1.7 }}>The page you’re looking for doesn’t exist.</p>
        <div style={{ marginTop: 20, display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <Link to="/" className="btn btn-primary">Go home</Link>
          <Link to="/discover" className="btn btn-secondary">Discover activities</Link>
        </div>
      </Card>
    </div>
  )
}
