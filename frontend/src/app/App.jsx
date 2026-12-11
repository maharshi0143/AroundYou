import { lazy, Suspense } from 'react'
import { Navigate, Route, Routes } from 'react-router-dom'
import { AuthProvider } from './auth-context.jsx'
import { ProtectedRoute, PublicOnlyRoute } from './guards.jsx'
import { AppLayout } from '../components/layout/Layout.jsx'

const LandingPage = lazy(() => import('../pages/LandingPage.jsx').then(m => ({ default: m.LandingPage })))
const LoginPage = lazy(() => import('../pages/LoginPage.jsx').then(m => ({ default: m.LoginPage })))
const RegisterPage = lazy(() => import('../pages/RegisterPage.jsx').then(m => ({ default: m.RegisterPage })))
const ForgotPasswordPage = lazy(() => import('../pages/ForgotPasswordPage.jsx').then(m => ({ default: m.ForgotPasswordPage })))
const ResetPasswordPage = lazy(() => import('../pages/ResetPasswordPage.jsx').then(m => ({ default: m.ResetPasswordPage })))
const DiscoverPage = lazy(() => import('../pages/DiscoverPage.jsx').then(m => ({ default: m.DiscoverPage })))
const ActivityDetailPage = lazy(() => import('../pages/ActivityDetailPage.jsx').then(m => ({ default: m.ActivityDetailPage })))
const CreateActivityPage = lazy(() => import('../pages/CreateActivityPage.jsx').then(m => ({ default: m.CreateActivityPage })))
const MyActivitiesPage = lazy(() => import('../pages/MyActivitiesPage.jsx').then(m => ({ default: m.MyActivitiesPage })))
const ProfilePage = lazy(() => import('../pages/ProfilePage.jsx').then(m => ({ default: m.ProfilePage })))
const SettingsPage = lazy(() => import('../pages/SettingsPage.jsx').then(m => ({ default: m.SettingsPage })))
const VerifyEmailPage = lazy(() => import('../pages/VerifyEmailPage.jsx').then(m => ({ default: m.VerifyEmailPage })))
const NotFoundPage = lazy(() => import('../pages/NotFoundPage.jsx').then(m => ({ default: m.NotFoundPage })))

function PageFallback() {
  return (
    <div className="container-shell" style={{ padding: '48px 0' }}>
      <div className="skeleton" style={{ height: 18, width: 180, marginBottom: 16 }} />
      <div className="skeleton" style={{ height: 220, borderRadius: 20 }} />
    </div>
  )
}

export default function App() {
  return (
    <AuthProvider>
      <Suspense fallback={<PageFallback />}>
        <Routes>
          <Route element={<AppLayout />}>
            <Route path="/" element={<LandingPage />} />
            <Route path="/discover" element={<DiscoverPage />} />
            <Route path="/activities/:id" element={<ActivityDetailPage />} />

            <Route element={<PublicOnlyRoute />}>
              <Route path="/login" element={<LoginPage />} />
              <Route path="/register" element={<RegisterPage />} />
              <Route path="/forgot-password" element={<ForgotPasswordPage />} />
              <Route path="/reset-password" element={<ResetPasswordPage />} />
            </Route>

            <Route path="/verify-email" element={<VerifyEmailPage />} />

            <Route element={<ProtectedRoute />}>
              <Route path="/create" element={<CreateActivityPage />} />
              <Route path="/my-activities" element={<MyActivitiesPage />} />
              <Route path="/profile" element={<ProfilePage />} />
              <Route path="/settings" element={<SettingsPage />} />
            </Route>

            <Route path="/home" element={<Navigate to="/discover" replace />} />
            <Route path="*" element={<NotFoundPage />} />
          </Route>
        </Routes>
      </Suspense>
    </AuthProvider>
  )
}
