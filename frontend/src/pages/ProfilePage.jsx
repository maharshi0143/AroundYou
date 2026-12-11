import { useMemo, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useAuth } from '../app/auth.js'
import { getMe, updateMe } from '../api/auth.api.js'
import { listCategories } from '../api/activities.api.js'
import { Button, Card, Input, Select, Textarea, Skeleton } from '../components/ui/primitives.jsx'
import { CITIES, GENDERS } from '../config/env.js'

function profileForm(p) {
  return {
    full_name: p?.full_name || '',
    bio: p?.bio || '',
    city: p?.city || 'Bengaluru',
    gender: p?.gender || 'prefer_not_to_say',
    interest_ids: (p?.interests || []).map((i) => i.id),
  }
}

export function ProfilePage() {
  const { profile, user, refreshProfile } = useAuth()
  const qc = useQueryClient()
  const [editing, setEditing] = useState(false)
  const [saving, setSaving] = useState(false)
  const [msg, setMsg] = useState('')
  const [err, setErr] = useState('')
  const [form, setForm] = useState(null)

  const { data: categoriesData } = useQuery({ queryKey: ['categories'], queryFn: listCategories })
  const categories = useMemo(() => categoriesData?.categories || [], [categoriesData])

  const { data, isLoading } = useQuery({
    queryKey: ['me'],
    queryFn: getMe,
    initialData: profile ? { user, profile } : undefined,
  })

  const p = data?.profile || profile
  const u = data?.user || user
  const current = form || (p ? profileForm(p) : null)

  function toggleInterest(id) {
    setForm((f) => {
      const base = f || current
      const has = base.interest_ids.includes(id)
      return { ...base, interest_ids: has ? base.interest_ids.filter((x) => x !== id) : [...base.interest_ids, id] }
    })
  }

  function set(field, value) {
    setForm((f) => ({ ...(f || current), [field]: value }))
  }

  async function onSave(e) {
    e.preventDefault()
    if (!current) return
    setSaving(true); setErr(''); setMsg('')
    try {
      await updateMe({
        full_name: current.full_name.trim(),
        bio: current.bio,
        city: current.city,
        gender: current.gender,
        interest_ids: current.interest_ids,
      })
      await refreshProfile()
      await qc.invalidateQueries({ queryKey: ['me'] })
      setMsg('Profile updated.')
      setEditing(false)
      setForm(null)
    } catch (e2) {
      if (e2?.status === 429 || e2?.code === 'rate_limited') setErr('Too many attempts. Please wait a moment and try again.')
      else if (e2?.code === 'network_error') setErr('Cannot reach the server. Make sure the backend is running, then try again.')
      else setErr(e2?.message || 'Could not save profile.')
    } finally {
      setSaving(false)
    }
  }

  if (isLoading && !p) return <div className="container-shell" style={{ padding: '48px 0' }}><Skeleton style={{ height: 240 }} /></div>

  return (
    <div style={{ padding: '32px 0 72px' }}>
      <div className="container-shell" style={{ maxWidth: 900 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 16, alignItems: 'end', flexWrap: 'wrap', marginBottom: 24 }}>
          <div>
            <p className="eyebrow">Profile</p>
            <h1 className="section-title" style={{ marginTop: 12 }}>Your profile</h1>
            <p className="section-copy">Help people know who they're meeting.</p>
          </div>
          {!editing && <Button variant="secondary" onClick={() => { setEditing(true); setMsg(''); setErr(''); setForm(profileForm(p)); }}>Edit profile</Button>}
        </div>

        <div style={{ display: 'grid', gap: 18 }}>
          <Card style={{ padding: 24, display: 'flex', gap: 18, alignItems: 'center', flexWrap: 'wrap' }}>
            <div style={{ width: 72, height: 72, borderRadius: 24, background: 'var(--color-primary-soft)', color: 'var(--color-primary)', display: 'grid', placeItems: 'center', fontWeight: 800, fontSize: '1.8rem', fontFamily: 'var(--font-display)' }}>
              {(p?.full_name || 'U').slice(0, 1).toUpperCase()}
            </div>
            <div>
              <div style={{ fontFamily: 'var(--font-display)', fontSize: '1.8rem' }}>{p?.full_name}</div>
              <div style={{ color: 'var(--color-ink-muted)' }}>{u?.email} · {p?.city}</div>
              <div style={{ marginTop: 6, fontSize: '.9rem', color: u?.email_verified ? 'var(--color-secondary)' : '#9A3412', fontWeight: 700 }}>
                {u?.email_verified ? 'Email verified' : 'Email not verified'}
              </div>
            </div>
          </Card>

          <Card style={{ padding: 24 }}>
            {!editing ? (
              <div style={{ display: 'grid', gap: 16 }}>
                <div><div className="label">Bio</div><p style={{ margin: '6px 0 0', color: 'var(--color-ink-muted)', lineHeight: 1.7 }}>{p?.bio || 'No bio yet.'}</p></div>
                <div className="form-grid-2">
                  <div><div className="label">Gender</div><div>{GENDERS.find((g) => g.value === p?.gender)?.label || p?.gender}</div></div>
                  <div><div className="label">City</div><div>{p?.city}</div></div>
                </div>
                <div>
                  <div className="label">Interests</div>
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 8 }}>
                    {(p?.interests || []).length ? p.interests.map((i) => <span key={i.id} style={{ padding: '.45rem .75rem', borderRadius: 999, background: 'rgba(26,23,21,.06)', fontWeight: 600, fontSize: '.9rem' }}>{i.name}</span>) : <span style={{ color: 'var(--color-ink-muted)' }}>No interests selected.</span>}
                  </div>
                </div>
              </div>
            ) : (
              <form onSubmit={onSave} noValidate style={{ display: 'grid', gap: 16 }}>
                <Input label="Full name" value={current.full_name} onChange={(e) => set('full_name', e.target.value)} required />
                <Textarea label="Bio" value={current.bio} onChange={(e) => set('bio', e.target.value)} placeholder="A little about you..." />
                <div className="form-grid-2">
                  <Select label="Gender" value={current.gender} onChange={(e) => set('gender', e.target.value)} options={GENDERS} />
                  <Select label="City" value={current.city} onChange={(e) => set('city', e.target.value)} options={CITIES.map((c) => ({ value: c, label: c }))} />
                </div>
                <div>
                  <div className="label" style={{ marginBottom: 10 }}>Interests</div>
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    {categories.map((c) => {
                      const active = current.interest_ids.includes(c.id)
                      return (
                        <button key={c.id} type="button" onClick={() => toggleInterest(c.id)} style={{ padding: '.55rem .85rem', borderRadius: 999, border: `1px solid ${active ? 'rgba(255,107,74,.35)' : 'rgba(26,23,21,.12)'}`, background: active ? 'var(--color-primary-soft)' : '#fff', color: active ? 'var(--color-primary)' : 'var(--color-ink)', fontWeight: 700, cursor: 'pointer' }}>{c.name}</button>
                      )
                    })}
                  </div>
                </div>
                {err && <p className="field-error" role="alert">{err}</p>}
                {msg && <p style={{ color: 'var(--color-secondary)', fontWeight: 600 }} role="status">{msg}</p>}
                <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                  <Button type="submit" disabled={saving}>{saving ? 'Saving...' : 'Save changes'}</Button>
                  <Button type="button" variant="ghost" onClick={() => { setEditing(false); setForm(null); setErr('') }}>Cancel</Button>
                </div>
              </form>
            )}
          </Card>
        </div>
      </div>
    </div>
  )
}
