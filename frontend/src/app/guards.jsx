import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { useAuth } from './auth.js'

export function ProtectedRoute() {
  const { isAuthenticated, loading } = useAuth()
  const location = useLocation()
  if (loading) return <div className="container-shell" style={{ padding: '64px 0' }}><div className="skeleton" style={{ height: 180 }} /></div>
  if (!isAuthenticated) return <Navigate to="/login" replace state={{ from: location }} />
  return <Outlet />
}

export function PublicOnlyRoute() {
  const { isAuthenticated, loading } = useAuth()
  if (loading) return null
  if (isAuthenticated) return <Navigate to="/discover" replace />
  return <Outlet />
}

