import { CalendarBlank, MapPin, Users } from '@phosphor-icons/react'
import { Link } from 'react-router-dom'
import { Badge, Card } from '../ui/primitives.jsx'
import { formatDateTime, clampText } from '../../lib/format.js'

const fallbackImages = {
  default: 'https://images.unsplash.com/photo-1529156069898-49953e39b3ac?auto=format&fit=crop&w=1200&q=80',
  outdoors: 'https://images.unsplash.com/photo-1500530855697-b586d89ba3ee?auto=format&fit=crop&w=1200&q=80',
  food: 'https://images.unsplash.com/photo-1414235077428-338989a2e8c0?auto=format&fit=crop&w=1200&q=80',
  fitness: 'https://images.unsplash.com/photo-1517836357463-d25dfeac3438?auto=format&fit=crop&w=1200&q=80',
}

function pickImage(activity) {
  if (activity?.activity_image) return activity.activity_image
  const name = (activity?.category?.name || '').toLowerCase()
  if (name.includes('food') || name.includes('drink')) return fallbackImages.food
  if (name.includes('fit') || name.includes('sport')) return fallbackImages.fitness
  if (name.includes('out') || name.includes('travel') || name.includes('adventure')) return fallbackImages.outdoors
  return fallbackImages.default
}

export function ActivityCard({ activity }) {
  const seatsLeft = activity?.seats_left ?? 0
  const isFull = seatsLeft <= 0
  const place = activity?.location?.place_name ? `${activity.city} · ${activity.location.place_name}` : activity.city
  return (
    <Card className="activity-card" style={{ overflow: 'hidden', display: 'flex', flexDirection: 'column', height: '100%' }}>
      <Link to={`/activities/${activity.id}`} style={{ display: 'block', position: 'relative' }}>
        <img src={pickImage(activity)} alt={activity.title} loading="lazy" style={{ width: '100%', aspectRatio: '4 / 3', objectFit: 'cover' }} />
        <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(to top, rgba(26,23,21,.42), rgba(26,23,21,0) 55%)' }} />
        <div style={{ position: 'absolute', left: 14, top: 14, display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <Badge tone="teal">{activity?.category?.name || 'Activity'}</Badge>
          {isFull ? <Badge tone="warn">Full</Badge> : <Badge tone="coral">{seatsLeft} spots left</Badge>}
        </div>
      </Link>
      <div style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 12, flex: 1 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, alignItems: 'flex-start' }}>
          <Link to={`/activities/${activity.id}`} style={{ fontFamily: 'var(--font-display)', fontSize: '1.35rem', lineHeight: 1.15, letterSpacing: '-.02em', fontWeight: 600 }}>{activity.title}</Link>
        </div>
        <p style={{ margin: 0, color: 'var(--color-ink-muted)', lineHeight: 1.65 }}>{clampText(activity.description, 110)}</p>
        <div style={{ display: 'grid', gap: 8, marginTop: 'auto', color: 'var(--color-ink-muted)', fontSize: '.92rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}><CalendarBlank size={16} /> {formatDateTime(activity.start_time, activity.timezone)}</div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}><MapPin size={16} /> {place}</div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}><Users size={16} /> {activity.approved_count || 0}/{activity.max_participants} joined · {activity.joining_method === 'host_approval' ? 'Approval' : 'Instant'}</div>
        </div>
      </div>
    </Card>
  )
}
