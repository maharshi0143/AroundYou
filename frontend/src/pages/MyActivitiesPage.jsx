import { useQuery } from '@tanstack/react-query'
import { Link, useLocation } from 'react-router-dom'
import { getMine } from '../api/activities.api.js'
import { ActivityCard } from '../components/activity/ActivityCard.jsx'
import { Card, Skeleton } from '../components/ui/primitives.jsx'

export function MyActivitiesPage() {
  const location = useLocation()
  const notice = location.state?.message || ''
  const noticeTone = location.state?.tone === 'error' ? 'error' : 'success'
  const { data, isLoading, isError, error, refetch } = useQuery({ queryKey: ['activities', 'mine'], queryFn: getMine })
  const activities = data?.activities || []

  return (
    <div className="page-pad">
      <div className="container-shell">
        <div className="page-header-row">
          <div>
            <p className="eyebrow">Your plans</p>
            <h1 className="page-title">My activities</h1>
            <p className="page-sub">Activities you&apos;re hosting. Manage requests, chat, and details from each activity.</p>
          </div>
          <Link to="/create" className="btn btn-primary">Host an activity</Link>
        </div>
        {notice && <p className={`notice notice-${noticeTone}`} role="status">{notice}</p>}

        {isLoading ? (
          <div className="activities-grid">{Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} style={{ height: 340, borderRadius: 16 }} />)}</div>
        ) : isError ? (
          <Card className="state-card">
            <p className="field-error" style={{ marginTop: 0 }}>{error?.message || 'Could not load your activities.'}</p>
            <button className="btn btn-secondary" onClick={() => refetch()}>Retry</button>
          </Card>
        ) : activities.length === 0 ? (
          <Card className="state-card state-card-center">
            <div className="state-title">You haven&apos;t hosted anything yet</div>
            <p className="state-copy">Got a plan? Host it and let the right people find it.</p>
            <Link to="/create" className="btn btn-primary">Host your first activity</Link>
          </Card>
        ) : (
          <div className="activities-grid">
            {activities.map((a) => <ActivityCard key={a.id} activity={a} />)}
          </div>
        )}
      </div>
    </div>
  )
}
