import { useMemo, useState } from 'react'
import { useForm, useWatch } from 'react-hook-form'
import { Link, useNavigate } from 'react-router-dom'
import { useMutation, useQuery } from '@tanstack/react-query'
import { MapPin, CloudArrowUp, Crosshair, Info } from '@phosphor-icons/react'
import { createActivity, listCategories } from '../api/activities.api.js'
import { useAuth } from '../app/auth.js'
import { Button, Card, Input, Select, Textarea } from '../components/ui/primitives.jsx'
import { TurnstileField } from '../components/ui/TurnstileField.jsx'
import { LocationPickerModal } from '../components/ui/LocationPickerModal.jsx'
import { CITIES, env } from '../config/env.js'

function toIso(local) {
  if (!local) return undefined
  const d = new Date(local)
  return Number.isNaN(d.getTime()) ? undefined : d.toISOString()
}

function getCreateErrorMessage(err) {
  if (err?.status === 429 || err?.code === 'rate_limited') return 'Too many attempts. Please wait a moment and try again.'
  if (err?.code === 'network_error') return 'Cannot reach the server. Make sure the backend is running, then try again.'
  if (err?.code === 'validation_error') return err?.message || 'Please fix the highlighted fields.'
  if (err?.code === 'turnstile_required') return 'Please complete the security check before creating the activity.'
  if (err?.code === 'turnstile_failed' || err?.code === 'captcha_failed') return 'Security check failed. Please try again.'
  return err?.message || 'Could not create activity. Please try again.'
}

const CITY_CENTERS = {
  Bengaluru: { lat: 12.9716, lng: 77.5946 },
  Hyderabad: { lat: 17.385, lng: 78.4867 },
  Vijayawada: { lat: 16.5062, lng: 80.648 },
  Mumbai: { lat: 19.076, lng: 72.8777 },
  Chennai: { lat: 13.0827, lng: 80.2707 },
}

export function CreateActivityPage() {
  const nav = useNavigate()
  const { user } = useAuth()
  const [serverError, setServerError] = useState('')
  const [turnstileToken, setTurnstileToken] = useState('')
  const [turnstileResetKey, setTurnstileResetKey] = useState(0)
  const [mapOpen, setMapOpen] = useState(false)
  const [mapError, setMapError] = useState('')
  const { register, handleSubmit, setError, setValue, control, formState: { errors, isSubmitting } } = useForm({
    mode: 'onSubmit',
    defaultValues: {
      title: '', description: '', category_id: '', city: user?.profile?.city || 'Bengaluru',
      start_time: '', end_time: '', max_participants: 5, joining_method: 'host_approval',
      place_name: '', address: '', latitude: '', longitude: '', location_instructions: '',
    },
  })
  const joiningMethod = useWatch({ control, name: 'joining_method', defaultValue: 'host_approval' })
  const city = useWatch({ control, name: 'city', defaultValue: user?.profile?.city || 'Bengaluru' })
  const latVal = useWatch({ control, name: 'latitude', defaultValue: '' })
  const lngVal = useWatch({ control, name: 'longitude', defaultValue: '' })
  const placeName = useWatch({ control, name: 'place_name', defaultValue: '' })

  const categoriesQuery = useQuery({ queryKey: ['categories'], queryFn: listCategories })
  const categories = useMemo(() => categoriesQuery.data?.categories || [], [categoriesQuery.data])

  const mutation = useMutation({
    mutationFn: (payload) => createActivity(payload),
    onSuccess: (res) => {
      const activityId = res?.id || res?.activity?.id
      if (activityId) {
        nav(`/activities/${activityId}`)
      } else {
        setServerError('Activity was created, but the page could not be opened automatically. Please check My activities.')
      }
    },
  })

  const categoryOptions = useMemo(() => [{ value: '', label: 'Select a category' }, ...categories.map((c) => ({ value: c.id, label: c.name }))], [categories])
  const hasCoords = latVal !== '' && lngVal !== '' && Number.isFinite(Number(latVal)) && Number.isFinite(Number(lngVal))

  const onPinConfirm = ([lat, lng]) => {
    setValue('latitude', Number(lat).toFixed(6), { shouldDirty: true, shouldValidate: true })
    setValue('longitude', Number(lng).toFixed(6), { shouldDirty: true, shouldValidate: true })
    setMapError('')
    setMapOpen(false)
  }

  const useCurrentLocation = () => {
    setMapError('')
    if (!navigator.geolocation) { setMapError('Location is not available in this browser. Use the map pin instead.'); return }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setValue('latitude', pos.coords.latitude.toFixed(6), { shouldDirty: true, shouldValidate: true })
        setValue('longitude', pos.coords.longitude.toFixed(6), { shouldDirty: true, shouldValidate: true })
      },
      () => setMapError('Could not read your current location. Please pin the spot on the map.'),
      { enableHighAccuracy: true, timeout: 10000 },
    )
  }

  const onSubmit = async (values) => {
    setServerError('')
    setMapError('')
    if (env.turnstileSiteKey && !turnstileToken) { setServerError('Please complete the security check before creating the activity.'); return }
    const start = toIso(values.start_time)
    const end = values.end_time ? toIso(values.end_time) : null
    if (!start) { setError('start_time', { type: 'validate', message: 'Enter a valid start time.' }); return }
    if (values.end_time && !end) { setError('end_time', { type: 'validate', message: 'Enter a valid end time.' }); return }
    if (end && new Date(end) <= new Date(start)) { setError('end_time', { type: 'validate', message: 'End time must be after start time.' }); return }
    const lat = Number(values.latitude)
    const lng = Number(values.longitude)
    if (!Number.isFinite(lat) || lat < -90 || lat > 90) { setMapError('Please pin the activity location on the map.'); return }
    if (!Number.isFinite(lng) || lng < -180 || lng > 180) { setMapError('Please pin the activity location on the map.'); return }

    const payload = {
      title: values.title.trim(),
      description: values.description.trim(),
      category_id: values.category_id,
      city: values.city,
      timezone: values.timezone,
      start_time: start,
      ...(end ? { end_time: end } : {}),
      max_participants: Number(values.max_participants),
      joining_method: values.joining_method,
      ...(turnstileToken ? { turnstile_token: turnstileToken } : {}),
      location: {
        place_name: values.place_name.trim(),
        address: values.address.trim(),
        latitude: lat,
        longitude: lng,
        ...(values.location_instructions?.trim() ? { location_instructions: values.location_instructions.trim() } : {}),
      },
    }

    try { await mutation.mutateAsync(payload) }
    catch (err) {
      const fields = err?.fields || {}
      Object.entries(fields).forEach(([key, msg]) => {
        const formKey = key.startsWith('location.') ? key.split('.')[1] : key
        setError(formKey, { type: 'server', message: msg })
      })
      setServerError(getCreateErrorMessage(err))
      setTurnstileResetKey((k) => k + 1)
      setTurnstileToken('')
    }
  }

  const mapInitial = hasCoords ? [Number(latVal), Number(lngVal)] : (CITY_CENTERS[city] ? [CITY_CENTERS[city].lat, CITY_CENTERS[city].lng] : null)

  return (
    <div className="page-pad">
      <div className="container-shell create-shell">
        <div className="page-header-row">
          <div>
            <p className="eyebrow">Host</p>
            <h1 className="page-title">Host an activity</h1>
            <p className="page-sub">A clear plan helps the right people show up.</p>
          </div>
          <Link to="/discover" className="btn btn-secondary btn-sm">Back to discover</Link>
        </div>

        <Card className="form-card">
          <form onSubmit={handleSubmit(onSubmit)} noValidate className="form-stack">
            <section className="form-section">
              <div className="form-section-head">
                <h2 className="form-section-title">The plan</h2>
                <p className="form-section-copy">What are you doing, and who is it for?</p>
              </div>
              <div className="form-stack">
                <Input label="Title" placeholder="e.g. Sunday morning run at Cubbon Park" error={errors.title?.message} {...register('title', { required: 'Title is required.', minLength: { value: 3, message: 'Title is too short.' }, maxLength: { value: 120, message: 'Title is too long (max 120).' } })} />
                <Textarea label="Description" placeholder="What will you do? What should people expect? Any vibe/skill notes." rows={4} error={errors.description?.message} {...register('description', { required: 'Description is required.', minLength: { value: 10, message: 'Please add a bit more detail (at least 10 characters).' }, maxLength: { value: 2000, message: 'Description is too long (max 2000).' } })} />
                <div className="form-grid-2">
                  <Select label="Category" error={errors.category_id?.message} options={categoryOptions} {...register('category_id', { required: 'Please choose a category.' })} />
                  <Select label="City" error={errors.city?.message} options={CITIES.map((c) => ({ value: c, label: c }))} {...register('city', { required: 'City is required.' })} />
                </div>
              </div>
            </section>

            <section className="form-section">
              <div className="form-section-head">
                <h2 className="form-section-title">When</h2>
                <p className="form-section-copy">Use your local time. We&apos;ll handle the rest.</p>
              </div>
              <div className="form-grid-2">
                <Input label="Start time" type="datetime-local" error={errors.start_time?.message} {...register('start_time', { required: 'Start time is required.' })} />
                <Input label="End time (optional)" type="datetime-local" error={errors.end_time?.message} {...register('end_time')} />
              </div>
            </section>

            <section className="form-section">
              <div className="form-section-head">
                <h2 className="form-section-title">People & access</h2>
                <p className="form-section-copy">Control group size and how people join.</p>
              </div>
              <div className="form-grid-2">
                <Input label="Max participants" type="number" min={2} max={20} error={errors.max_participants?.message} {...register('max_participants', { required: 'Max participants is required.', valueAsNumber: true, min: { value: 2, message: 'At least 2 people.' }, max: { value: 20, message: 'Max 20 people.' } })} />
                <Select label="Joining method" options={[{ value: 'host_approval', label: 'Host approval (recommended)' }, { value: 'auto_join', label: 'Instant join' }]} {...register('joining_method')} />
              </div>
              <p className="field-hint" style={{ marginTop: 8 }}>
                {joiningMethod === 'auto_join' ? 'People can join instantly until the activity is full.' : 'You approve each request before they can see the exact location.'}
              </p>
            </section>

            <section className="form-section">
              <div className="form-section-head">
                <h2 className="form-section-title">Location</h2>
                <p className="form-section-copy">Pin the real meeting spot. The exact pin is shown only to approved participants.</p>
              </div>
              <div className="form-stack">
                <div className="form-grid-2">
                  <Input label="Place name" placeholder="e.g. Cubbon Park gate" error={errors.place_name?.message} {...register('place_name', { required: 'Place name is required.', minLength: { value: 2, message: 'Place name is too short.' } })} />
                  <Input label="Address / area" placeholder="Street, area, landmark" error={errors.address?.message} {...register('address', { required: 'Address is required.', minLength: { value: 5, message: 'Please add a bit more address detail.' } })} />
                </div>

                <div className="map-pin-box">
                  <div className="map-pin-box-main">
                    <div className="map-pin-icon"><MapPin size={22} weight="duotone" /></div>
                    <div>
                      <div className="map-pin-title">{hasCoords ? 'Location pinned' : 'Pin the meeting spot on the map'}</div>
                      <div className="map-pin-sub">
                        {hasCoords
                          ? <span>{placeName || 'Selected location'} · {Number(latVal).toFixed(5)}, {Number(lngVal).toFixed(5)}</span>
                          : <span>No pin yet. Open the map and drop a pin where people should meet.</span>}
                      </div>
                    </div>
                  </div>
                  <div className="map-pin-actions">
                    <button type="button" className="btn btn-primary btn-sm" onClick={() => setMapOpen(true)}><MapPin size={16} /> {hasCoords ? 'Change pin' : 'Pin on map'}</button>
                    <button type="button" className="btn btn-secondary btn-sm" onClick={useCurrentLocation}><Crosshair size={16} /> Use my location</button>
                  </div>
                  {mapError && <p className="field-error" role="alert" style={{ marginTop: 10 }}>{mapError}</p>}
                  <p className="field-hint" style={{ marginTop: 10, display: 'flex', gap: 8, alignItems: 'flex-start' }}>
                    <Info size={14} style={{ marginTop: 2, flex: '0 0 auto' }} />
                    <span>Tip: use the map pin for the exact meeting point. “Use my location” is only handy if you&apos;re already there.</span>
                  </p>
                </div>

                <input type="hidden" {...register('latitude')} />
                <input type="hidden" {...register('longitude')} />

                <Textarea label="Meeting instructions (optional)" rows={3} placeholder="e.g. Meet near the main gate, look for the blue cap." error={errors.location_instructions?.message} {...register('location_instructions', { maxLength: { value: 500, message: 'Keep instructions under 500 characters.' } })} />
              </div>
            </section>

            <section className="form-section form-section-last">
              <div className="form-section-head">
                <h2 className="form-section-title">Review & publish</h2>
                <p className="form-section-copy">A quick safety check keeps the community real.</p>
              </div>
              <TurnstileField onToken={setTurnstileToken} resetKey={turnstileResetKey} />
              {serverError && <p className="field-error" role="alert">{serverError}</p>}
              <div className="form-actions">
                <Button type="submit" disabled={isSubmitting || mutation.isPending}><CloudArrowUp size={18} /> {isSubmitting || mutation.isPending ? 'Creating...' : 'Publish activity'}</Button>
                <p className="field-hint" style={{ margin: 0 }}>You can manage or cancel it from “My activities”.</p>
              </div>
            </section>
          </form>
        </Card>
      </div>

      <LocationPickerModal
        open={mapOpen}
        initial={mapInitial}
        cityLabel={city}
        onClose={() => setMapOpen(false)}
        onConfirm={onPinConfirm}
      />
    </div>
  )
}
