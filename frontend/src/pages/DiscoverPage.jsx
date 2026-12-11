import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useSearchParams, Link } from 'react-router-dom'
import { MagnifyingGlass, SlidersHorizontal, Plus, MapPinLine, Sparkle } from '@phosphor-icons/react'
import { listActivities, listCategories } from '../api/activities.api.js'
import { ActivityCard } from '../components/activity/ActivityCard.jsx'
import { Button, Input, Select, Skeleton, Card } from '../components/ui/primitives.jsx'
import { CITIES } from '../config/env.js'
import { useAuth } from '../app/auth.js'

export function DiscoverPage() {
  const { isAuthenticated, user } = useAuth()
  const [searchParams, setSearchParams] = useSearchParams()
  const [draft, setDraft] = useState({
    q: searchParams.get('search') || '',
    city: searchParams.get('city') || '',
    category_id: searchParams.get('category_id') || '',
    available_only: searchParams.get('available_only') || '',
  })

  const params = useMemo(() => {
    const p = {}
    const search = searchParams.get('search')
    const city = searchParams.get('city')
    const category_id = searchParams.get('category_id')
    const available_only = searchParams.get('available_only')
    if (search) p.search = search
    if (city) p.city = city
    if (category_id) p.category_id = category_id
    if (available_only) p.available_only = available_only
    return p
  }, [searchParams])

  const categoriesQuery = useQuery({ queryKey: ['categories'], queryFn: listCategories })
  const activitiesQuery = useQuery({ queryKey: ['activities', params], queryFn: () => listActivities(params) })
  const categories = categoriesQuery.data?.categories || []
  const activities = activitiesQuery.data?.activities || []

  function applyFilters(e) {
    e.preventDefault()
    const next = {}
    if (draft.q.trim()) next.search = draft.q.trim()
    if (draft.city) next.city = draft.city
    if (draft.category_id) next.category_id = draft.category_id
    if (draft.available_only) next.available_only = draft.available_only
    setSearchParams(next)
  }

  function clear() {
    setDraft({ q: '', city: '', category_id: '', available_only: '' })
    setSearchParams({})
  }

  const activeCount = Object.keys(params).length
  const cityLabel = params.city || user?.profile?.city || 'your city'

  return (
    <div className="page-pad">
      <div className="container-shell">
        <div className="discover-hero">
          <div className="discover-hero-copy">
            <p className="eyebrow"><Sparkle size={14} weight="fill" style={{ verticalAlign: -2 }} /> Discover</p>
            <h1 className="page-title">Real plans. Real people. Near you.</h1>
            <p className="page-sub">Pick something that fits your vibe, see the details clearly, and show up. No noisy feed, just plans happening around {cityLabel}.</p>
            <div className="discover-meta">
              <span className="discover-meta-pill"><MapPinLine size={15} /> {params.city || 'All supported cities'}</span>
              <span className="discover-meta-pill">{activitiesQuery.isLoading ? 'Finding plans…' : `${activities.length} ${activities.length === 1 ? 'plan' : 'plans'}${activeCount ? ' matched' : ' live'}`}</span>
              {activeCount > 0 && <span className="discover-meta-pill discover-meta-pill-accent">{activeCount} filter{activeCount === 1 ? '' : 's'} on</span>}
            </div>
          </div>
          <div className="discover-hero-actions">
            {isAuthenticated ? (
              <Link to="/create" className="btn btn-primary"><Plus size={18} /> Host an activity</Link>
            ) : (
              <Link to="/register" className="btn btn-primary">Create account to host</Link>
            )}
          </div>
        </div>

        <Card className="filter-card">
          <div className="filter-card-head">
            <div>
              <div className="filter-card-title">Find your kind of plan</div>
              <div className="filter-card-sub">Search by vibe, city, or category.</div>
            </div>
            {activeCount > 0 && <button type="button" className="btn btn-ghost btn-sm" onClick={clear}>Clear filters</button>}
          </div>
          <form onSubmit={applyFilters} className="filter-bar">
            <Input label="Search" name="q" value={draft.q} onChange={(e) => setDraft((d) => ({ ...d, q: e.target.value }))} placeholder="coffee, run, music, board games..." />
            <Select label="City" name="city" value={draft.city} onChange={(e) => setDraft((d) => ({ ...d, city: e.target.value }))} options={[{ value: '', label: 'All cities' }, ...CITIES.map((c) => ({ value: c, label: c }))]} />
            <Select label="Category" name="category_id" value={draft.category_id} onChange={(e) => setDraft((d) => ({ ...d, category_id: e.target.value }))} options={[{ value: '', label: 'All categories' }, ...categories.map((c) => ({ value: c.id, label: c.name }))]} />
            <Select label="Availability" name="available_only" value={draft.available_only} onChange={(e) => setDraft((d) => ({ ...d, available_only: e.target.value }))} options={[{ value: '', label: 'All activities' }, { value: 'true', label: 'Has spots' }]} />
            <div className="filter-actions">
              <Button type="submit"><MagnifyingGlass size={16} /> Search</Button>
              <Button type="button" variant="secondary" onClick={clear}><SlidersHorizontal size={16} /> Reset</Button>
            </div>
          </form>
        </Card>

        {activitiesQuery.isLoading ? (
          <div className="activities-grid">{Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} style={{ height: 340, borderRadius: 16 }} />)}</div>
        ) : activitiesQuery.isError ? (
          <Card className="state-card">
            <p className="field-error" style={{ marginTop: 0 }}>{activitiesQuery.error?.message || 'Could not load activities.'}</p>
            {activitiesQuery.error?.code === 'network_error' && <p style={{ color: 'var(--color-ink-muted)' }}>Make sure the backend is running and try again.</p>}
            <Button onClick={() => activitiesQuery.refetch()}>Retry</Button>
          </Card>
        ) : activities.length === 0 ? (
          <Card className="state-card state-card-center">
            <div className="state-title">No plans match this vibe yet</div>
            <p className="state-copy">{activeCount ? 'Try clearing a filter, or host the kind of plan you want to see.' : 'Be the first to host something real in your city.'}</p>
            <div style={{ display: 'flex', gap: 12, justifyContent: 'center', flexWrap: 'wrap' }}>
              {activeCount > 0 && <Button variant="secondary" onClick={clear}>Clear filters</Button>}
              <Link to="/create" className="btn btn-primary">Host an activity</Link>
            </div>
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
