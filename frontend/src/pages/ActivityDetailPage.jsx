import { useEffect, useState } from 'react'
import { useParams, Link, useNavigate } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowLeft, CalendarBlank, MapPin, Users, ShieldCheck, Clock, ChatCircleDots, Warning, ArrowSquareOut, NavigationArrow } from '@phosphor-icons/react'
import {
  getActivity, joinActivity, leaveActivity, listParticipants, listRequests,
  approveRequest, rejectRequest, removeParticipant, cancelActivity, completeActivity, deleteActivity,
  getActivityLocation, getMessages, deleteMessage as deleteMessageApi, getMyParticipation,
} from '../api/activities.api.js'
import { report, blockUser, unblockUser } from '../api/safety.api.js'
import { useAuth } from '../app/auth.js'
import { useJoinCacheStore } from '../stores/joinCache.store.js'
import { formatDateTime } from '../lib/format.js'
import { getSocket } from '../lib/socket.js'
import { useAuthStore } from '../stores/auth.store.js'
import { Badge, Button, Card, Skeleton, Textarea, Select } from '../components/ui/primitives.jsx'

const REPORT_CATEGORIES = [
  { value: 'spam', label: 'Spam' },
  { value: 'fake_activity', label: 'Fake activity' },
  { value: 'harassment', label: 'Harassment' },
  { value: 'inappropriate_content', label: 'Inappropriate content' },
  { value: 'unsafe_behavior', label: 'Unsafe behavior' },
  { value: 'other', label: 'Other' },
]

function errMsg(err, fallback) {
  if (err?.status === 429 || err?.code === 'rate_limited') return 'Too many attempts. Please wait a moment and try again.'
  if (err?.code === 'network_error') return 'Cannot reach the server. Make sure the backend is running, then try again.'
  return err?.message || fallback
}

export function ActivityDetailPage() {
  const { id } = useParams()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { isAuthenticated, user } = useAuth()
  const accessToken = useAuthStore((s) => s.accessToken)
  const [actionError, setActionError] = useState('')
  const [actionMsg, setActionMsg] = useState('')
  const [joinRefreshing, setJoinRefreshing] = useState(false)
  const cachedStatus = useJoinCacheStore((s) => (user?.id ? s.entries[`${user.id}:${id}`]?.status || null : null))
  const setJoinState = useJoinCacheStore((s) => s.setJoinState)

  const { data, isLoading, isError, error, refetch } = useQuery({ queryKey: ['activity', id], queryFn: () => getActivity(id) })
  const activity = data?.activity || (data?.id ? data : null)
  const isHost = user?.id && activity?.host?.id === user.id

  const participantsProbe = useQuery({
    queryKey: ['activity', id, 'participants-probe', user?.id],
    queryFn: () => listParticipants(id),
    enabled: Boolean(isAuthenticated && id && activity && !isHost),
    retry: false,
  })

  useEffect(() => {
    if (!user?.id || !id) return
    if (isHost) { setJoinState(user.id, id, 'host'); return }
    if (participantsProbe.data?.participants) setJoinState(user.id, id, 'approved')
    else if (participantsProbe.isError && cachedStatus === 'approved') setJoinState(user.id, id, null)
  }, [user?.id, id, isHost, participantsProbe.data, participantsProbe.isError, cachedStatus, setJoinState])

  const refreshJoinStatus = async () => {
    if (!user?.id || !id || joinRefreshing) return
    setJoinRefreshing(true)
    try {
      let status = null
      try {
        const res = await getMyParticipation(id)
        status = res?.status || null
      } catch (err) {
        // Fallback for older backends without /participation/me.
        if (err?.status === 404) {
          const probe = await queryClient.fetchQuery({
            queryKey: ['activity', id, 'participants-probe', user.id],
            queryFn: () => listParticipants(id),
          }).catch((e) => ({ __error: e }))
          if (probe?.__error) status = null
          else if (probe?.participants) status = 'approved'
        } else {
          throw err
        }
      }

      if (status === 'approved' || status === 'pending') setJoinState(user.id, id, status)
      else if (status === 'host') setJoinState(user.id, id, 'host')
      else setJoinState(user.id, id, null)

      await Promise.allSettled([
        refetch(),
        queryClient.invalidateQueries({ queryKey: ['activity', id, 'location'] }),
        queryClient.invalidateQueries({ queryKey: ['activity', id, 'participants-probe', user.id] }),
        ...(status === 'approved' || status === 'host'
          ? [queryClient.invalidateQueries({ queryKey: ['activity', id, 'participants'] })]
          : []),
      ])
      setActionError('')
      setActionMsg(status === 'approved' ? 'You are confirmed for this activity.' : status === 'pending' ? 'Your request is still pending host approval.' : 'Your join status is up to date.')
    } catch (err) {
      setActionMsg('')
      setActionError(errMsg(err, 'Could not refresh your join status.'))
    } finally {
      setJoinRefreshing(false)
    }
  }

  const joinStatus = isHost ? 'host' : (cachedStatus || null)
  const isApproved = joinStatus === 'approved'
  const canSeeExactLocation = Boolean(isAuthenticated && (isHost || isApproved))

  const locationQuery = useQuery({
    queryKey: ['activity', id, 'location'],
    queryFn: () => getActivityLocation(id),
    enabled: Boolean(canSeeExactLocation && id),
    retry: false,
    staleTime: 60_000,
  })
  const exact = locationQuery.data?.location || null
  const locationBlocked = locationQuery.error?.code === 'blocked'
  const locationError = !locationBlocked && locationQuery.isError
    ? (errMsg(locationQuery.error, 'Could not load the exact location.'))
    : ''
  const canCheckLocation = Boolean(isAuthenticated && canSeeExactLocation && !locationBlocked)
  const [navLoading, setNavLoading] = useState(false)
  const participantsQuery = useQuery({ queryKey: ['activity', id, 'participants'], queryFn: () => listParticipants(id), enabled: Boolean(isAuthenticated && (isHost || isApproved) && id), retry: false })
  const requestsQuery = useQuery({ queryKey: ['activity', id, 'requests'], queryFn: () => listRequests(id), enabled: Boolean(isAuthenticated && isHost && activity?.joining_method === 'host_approval' && id), retry: false })

  function buildDirectionsUrl(dest, origin) {
    const params = new URLSearchParams({
      api: '1',
      destination: `${dest.latitude},${dest.longitude}`,
      travelmode: 'driving',
      dir_action: 'navigate',
    })
    if (origin && Number.isFinite(origin.lat) && Number.isFinite(origin.lng)) {
      params.set('origin', `${origin.lat},${origin.lng}`)
    }
    return `https://www.google.com/maps/dir/?${params.toString()}`
  }

  function getCurrentPosition() {
    return new Promise((resolve) => {
      if (typeof navigator === 'undefined' || !navigator.geolocation) return resolve(null)
      let settled = false
      const finish = (value) => {
        if (settled) return
        settled = true
        clearTimeout(timer)
        resolve(value)
      }
      const timer = setTimeout(() => finish(null), 2500)
      try {
        navigator.geolocation.getCurrentPosition(
          (pos) => finish({ lat: pos.coords.latitude, lng: pos.coords.longitude }),
          () => finish(null),
          { enableHighAccuracy: true, timeout: 2500, maximumAge: 60000 },
        )
      } catch {
        finish(null)
      }
    })
  }

  async function refreshLocation() {
    if (!canCheckLocation) return
    setActionError('')
    setActionMsg('')
    const result = await locationQuery.refetch()
    if (result.error) {
      const err = result.error
      if (err?.code === 'blocked') setActionError(err.message || 'You cannot access this activity because a block exists between you and the host.')
      else setActionError(errMsg(err, 'Could not load the exact location.'))
      return null
    }
    setActionMsg('Exact location loaded.')
    document.getElementById('exact-location')?.scrollIntoView({ behavior: 'smooth', block: 'center' })
    return result?.data?.location || null
  }

  async function openNavigation() {
    if (!canCheckLocation || navLoading) return
    setActionError('')
    setActionMsg('')
    setNavLoading(true)

    const navWindow = window.open('about:blank', '_blank')
    const closeNavWindow = () => { if (navWindow && !navWindow.closed) navWindow.close() }

    try {
      let dest = exact
      if (!dest) {
        const result = await locationQuery.refetch()
        dest = result?.data?.location || null
        const err = result?.error
        if (err || !dest) {
          closeNavWindow()
          if (err?.code === 'blocked') setActionError(err.message || 'You cannot access this activity because a block exists between you and the host.')
          else setActionError(errMsg(err, 'Could not load the exact location for navigation.'))
          return
        }
      }

      const origin = await getCurrentPosition()
      const url = buildDirectionsUrl(dest, origin)

      if (navWindow && !navWindow.closed) {
        navWindow.location.href = url
      } else {
        const opened = window.open(url, '_blank', 'noopener,noreferrer')
        if (!opened) window.location.assign(url)
      }

      setActionMsg(origin
        ? 'Opening navigation from your current location...'
        : 'Opening directions to the destination. Allow location access in Maps for turn-by-turn directions from your current location.')
      document.getElementById('exact-location')?.scrollIntoView({ behavior: 'smooth', block: 'center' })
    } catch (err) {
      closeNavWindow()
      setActionError(errMsg(err, 'Could not open navigation.'))
    } finally {
      setNavLoading(false)
    }
  }

  const invalidateActivity = () => {
    queryClient.invalidateQueries({ queryKey: ['activity', id] })
    queryClient.invalidateQueries({ queryKey: ['activities'] })
    queryClient.invalidateQueries({ queryKey: ['activity', id, 'participants'] })
    queryClient.invalidateQueries({ queryKey: ['activity', id, 'requests'] })
    queryClient.invalidateQueries({ queryKey: ['activity', id, 'location'] })
  }

  const joinMutation = useMutation({
    mutationFn: () => joinActivity(id),
    onSuccess: (res) => {
      setActionError('')
      const status = res?.status || 'pending'
      if (user?.id) setJoinState(user.id, id, status)
      setActionMsg(status === 'approved' ? 'You are in! See you there.' : 'Request sent. The host will review it.')
      invalidateActivity()
    },
    onError: (err) => {
      setActionMsg('')
      if (user?.id) {
        if (err.code === 'already_joined') setJoinState(user.id, id, 'approved')
        if (err.code === 'request_pending') setJoinState(user.id, id, 'pending')
      }
      const friendly = { already_joined: 'You have already joined this activity.', request_pending: 'Your request is pending host approval.', activity_full: 'This activity is full.', host_cannot_join: 'You are hosting this activity.', activity_not_open: 'This activity is not open for joining.', activity_started: 'This activity has already started.', email_not_verified: 'Please verify your email before joining activities.' }
      if (err?.code === 'blocked') setActionError(err?.message || 'You cannot join this activity because a block exists between you and the host.')
      else setActionError(friendly[err.code] || errMsg(err, 'Could not join activity.'))
    },
  })

  const leaveMutation = useMutation({
    mutationFn: () => leaveActivity(id),
    onSuccess: (res) => { setActionError(''); if (user?.id) setJoinState(user.id, id, 'cancelled'); setActionMsg(res?.message || 'You left the activity.'); invalidateActivity() },
    onError: (err) => { setActionMsg(''); const friendly = { not_joined: 'You are not currently part of this activity.', host_cannot_leave: 'Hosts cannot leave their own activity.' }; setActionError(friendly[err.code] || errMsg(err, 'Could not leave activity.')) },
  })

  const approveMutation = useMutation({ mutationFn: (userId) => approveRequest(id, userId), onSuccess: () => { setActionMsg('Request approved.'); setActionError(''); invalidateActivity() }, onError: (err) => { setActionMsg(''); setActionError(errMsg(err, 'Could not approve request.')) } })
  const rejectMutation = useMutation({ mutationFn: (userId) => rejectRequest(id, userId), onSuccess: () => { setActionMsg('Request rejected.'); setActionError(''); invalidateActivity() }, onError: (err) => { setActionMsg(''); setActionError(errMsg(err, 'Could not reject request.')) } })
  const removeMutation = useMutation({ mutationFn: (userId) => removeParticipant(id, userId), onSuccess: () => { setActionMsg('Participant removed.'); setActionError(''); invalidateActivity() }, onError: (err) => { setActionMsg(''); setActionError(errMsg(err, 'Could not remove participant.')) } })
  const cancelMutation = useMutation({ mutationFn: () => cancelActivity(id), onSuccess: () => { setActionMsg('Activity cancelled.'); setActionError(''); invalidateActivity() }, onError: (err) => { setActionMsg(''); setActionError(errMsg(err, 'Could not cancel activity.')) } })
  const completeMutation = useMutation({ mutationFn: () => completeActivity(id), onSuccess: () => { setActionMsg('Activity marked as completed.'); setActionError(''); invalidateActivity() }, onError: (err) => { setActionMsg(''); setActionError(errMsg(err, 'Could not complete activity.')) } })
  const deleteMutation = useMutation({
    mutationFn: () => deleteActivity(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['activities'] })
      queryClient.invalidateQueries({ queryKey: ['activities', 'mine'] })
      navigate('/my-activities', { replace: true, state: { message: 'Activity deleted.', tone: 'success' } })
    },
    onError: (err) => { setActionMsg(''); setActionError(errMsg(err, 'Could not delete activity.')) },
  })

  const canChat = Boolean(isAuthenticated && (isHost || isApproved) && activity?.status && activity.status !== 'draft')
  const [chatOpen, setChatOpen] = useState(false)
  const [chatMessages, setChatMessages] = useState([])
  const [chatInput, setChatInput] = useState('')
  const [chatError, setChatError] = useState('')
  const [chatLoading, setChatLoading] = useState(false)
  const [chatSending, setChatSending] = useState(false)
  const [chatBlocked, setChatBlocked] = useState(false)

  useEffect(() => {
    if (!chatOpen || !canChat || !id) return
    let mounted = true
    Promise.resolve().then(() => { if (mounted) { setChatLoading(true); setChatError(''); setChatBlocked(false) } })
    getMessages(id, { limit: 50 })
      .then((res) => { if (mounted) setChatMessages((res?.messages || []).slice().reverse()) })
      .catch((err) => {
        if (!mounted) return
        if (err?.code === 'blocked') { setChatBlocked(true); setChatError(err.message || 'You cannot use this chat because a block exists between you and the host.') }
        else setChatError(errMsg(err, 'Could not load messages.'))
      })
      .finally(() => { if (mounted) setChatLoading(false) })
    return () => { mounted = false }
  }, [chatOpen, canChat, id])

  useEffect(() => {
    if (!chatOpen || !canChat || !accessToken) return
    const socket = getSocket()
    if (!socket) return
    const onNew = (msg) => { if (msg?.activity_id === id) setChatMessages((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg])) }
    const onDeleted = (payload) => { if (payload?.activity_id !== id) return; setChatMessages((prev) => prev.map((m) => m.id === payload.message_id ? { ...m, is_deleted: true, message: null } : m)) }
    socket.emit('chat:join', { activity_id: id })
    socket.on('message:new', onNew)
    socket.on('message:deleted', onDeleted)
    return () => { socket.emit('chat:leave', { activity_id: id }); socket.off('message:new', onNew); socket.off('message:deleted', onDeleted) }
  }, [chatOpen, canChat, accessToken, id])

  async function sendChatMessage(e) {
    e.preventDefault()
    const text = chatInput.trim()
    if (!text || chatSending) return
    setChatSending(true); setChatError('')
    const socket = getSocket()
    if (socket?.connected) {
      socket.emit('message:send', { activity_id: id, message: text }, (ack) => {
        setChatSending(false)
        if (!ack?.ok) { setChatError(ack?.error?.message || 'Could not send message.'); return }
        if (ack.data) setChatMessages((prev) => (prev.some((m) => m.id === ack.data.id) ? prev : [...prev, ack.data]))
        setChatInput('')
      })
    } else { setChatSending(false); setChatError('Chat connection is not available. Please refresh and try again.') }
  }

  async function onDeleteMessage(messageId) {
    try { await deleteMessageApi(id, messageId); setChatMessages((prev) => prev.map((m) => m.id === messageId ? { ...m, is_deleted: true, message: null } : m)) }
    catch (err) { setChatError(errMsg(err, 'Could not delete message.')) }
  }

  const [reportTarget, setReportTarget] = useState('activity')
  const [reportCategory, setReportCategory] = useState('spam')
  const [reportDesc, setReportDesc] = useState('')
  const [reportMsg, setReportMsg] = useState('')
  const [reportErr, setReportErr] = useState('')
  const [reporting, setReporting] = useState(false)
  const [blockMsg, setBlockMsg] = useState('')
  const [blockErr, setBlockErr] = useState('')

  async function submitReport(e) {
    e.preventDefault(); setReportErr(''); setReportMsg(''); setReporting(true)
    try {
      const payload = { report_category: reportCategory, ...(reportDesc.trim() ? { description: reportDesc.trim() } : {}) }
      if (reportTarget === 'host') payload.reported_user_id = activity?.host?.id
      else payload.activity_id = id
      const res = await report(payload); setReportMsg(res?.message || 'Report submitted.'); setReportDesc('')
    } catch (err) { setReportErr(errMsg(err, 'Could not submit report.')) }
    finally { setReporting(false) }
  }

  async function onBlockHost() { if (!activity?.host?.id) return; setBlockErr(''); setBlockMsg(''); try { const res = await blockUser(activity.host.id); setBlockMsg(res?.message || 'User blocked.') } catch (err) { setBlockErr(errMsg(err, 'Could not block user.')) } }
  async function onUnblockHost() { if (!activity?.host?.id) return; setBlockErr(''); setBlockMsg(''); try { const res = await unblockUser(activity.host.id); setBlockMsg(res?.message || 'User unblocked.') } catch (err) { setBlockErr(errMsg(err, 'Could not unblock user.')) } }

  if (isLoading) return <div className="container-shell" style={{ padding: '32px 0 72px' }}><Skeleton style={{ height: 420, borderRadius: 24 }} /><div style={{ height: 24 }} /><Skeleton style={{ height: 40, width: '50%' }} /></div>
  if (isError || !activity) return <div className="container-shell" style={{ padding: '48px 0' }}><Card style={{ padding: 28 }}><h2 style={{ marginTop: 0 }}>Activity not found</h2><p style={{ color: 'var(--color-ink-muted)' }}>{error?.message || 'This activity may have been removed.'}</p><Link to="/discover" className="btn btn-primary">Back to discover</Link></Card></div>

  const seatsLeft = activity.seats_left ?? 0
  const isFull = seatsLeft <= 0
  const cover = activity.activity_image || 'https://images.unsplash.com/photo-1529156069898-49953e39b3ac?auto=format&fit=crop&w=1600&q=80'
  const canJoin = !isHost && joinStatus !== 'approved' && joinStatus !== 'pending'
  const canLeave = !isHost && (joinStatus === 'approved' || joinStatus === 'pending')
  const requests = requestsQuery.data?.requests || []
  const participants = participantsQuery.data?.participants || []
  const mapHref = exact ? `https://www.openstreetmap.org/?mlat=${exact.latitude}&mlon=${exact.longitude}#map=18/${exact.latitude}/${exact.longitude}` : null
  const directionsHref = exact ? buildDirectionsUrl(exact) : null

  return (
    <div style={{ padding: '28px 0 72px' }}>
      <div className="container-shell">
        <Link to="/discover" style={{ display: 'inline-flex', alignItems: 'center', gap: 8, color: 'var(--color-ink-muted)', fontWeight: 700, marginBottom: 18 }}><ArrowLeft /> Back to discover</Link>

        <div className="card" style={{ overflow: 'hidden', marginBottom: 24 }}>
          <div style={{ position: 'relative', minHeight: 420 }}>
            <img src={cover} alt={activity.title} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }} />
            <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(to top, rgba(26,23,21,.72), rgba(26,23,21,.10) 55%)' }} />
            <div style={{ position: 'absolute', left: 24, right: 24, bottom: 24, color: '#fff', maxWidth: 820 }}>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 14 }}>
                <Badge tone="teal">{activity.category?.name || 'Activity'}</Badge>
                <Badge tone={isFull ? 'warn' : 'coral'}>{isFull ? 'Full' : `${seatsLeft} spots left`}</Badge>
                <Badge tone="teal">{activity.joining_method === 'host_approval' ? 'Host approval' : 'Instant join'}</Badge>
                {joinStatus === 'approved' && <Badge tone="teal">You're in</Badge>}
                {joinStatus === 'pending' && <Badge tone="warn">Request pending</Badge>}
                {isHost && <Badge tone="teal">You host this</Badge>}
              </div>
              <h1 style={{ fontFamily: 'var(--font-display)', fontSize: 'clamp(2.2rem, 5vw, 4rem)', lineHeight: 1, letterSpacing: '-.03em', margin: 0 }}>{activity.title}</h1>
            </div>
          </div>
        </div>

        <div className="detail-grid">
          <div style={{ display: 'grid', gap: 22 }}>
            <Card style={{ padding: 28 }}>
              <p className="eyebrow">About this plan</p>
              <p style={{ fontSize: '1.06rem', lineHeight: 1.85, color: 'var(--color-ink-muted)', marginTop: 14, whiteSpace: 'pre-wrap' }}>{activity.description}</p>

              <div style={{ display: 'grid', gap: 14, marginTop: 22 }}>
                <div style={{ display: 'flex', gap: 12, alignItems: 'flex-start' }}>
                  <CalendarBlank size={20} style={{ marginTop: 2, color: 'var(--color-primary)' }} />
                  <div>
                    <div style={{ fontWeight: 700 }}>When</div>
                    <div style={{ color: 'var(--color-ink-muted)' }}>{formatDateTime(activity.start_time, activity.timezone)}{activity.end_time ? ` - ${formatDateTime(activity.end_time, activity.timezone)}` : ''}</div>
                  </div>
                </div>

                <div style={{ display: 'flex', gap: 12, alignItems: 'flex-start' }}>
                  <MapPin size={20} style={{ marginTop: 2, color: 'var(--color-primary)' }} />
                  <div>
                    <div style={{ fontWeight: 700 }}>Where</div>
                    <div style={{ color: 'var(--color-ink-muted)' }}>{activity.location?.place_name ? `${activity.location.place_name}, ` : ''}{activity.city}</div>
                    {!canSeeExactLocation && <div style={{ fontSize: '.88rem', color: 'var(--color-ink-muted)', marginTop: 4 }}>Exact location is shared after you are approved/joined.</div>}
                    {canSeeExactLocation && (
                      <div id="exact-location" style={{ marginTop: 10 }}>
                        {locationQuery.isLoading && <p style={{ color: 'var(--color-ink-muted)', margin: 0 }}>Loading exact location...</p>}
                        {!locationQuery.isLoading && !exact && !locationBlocked && !locationError && (
                          <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
                            <span style={{ color: 'var(--color-ink-muted)', fontSize: '.9rem' }}>Exact location is available to you.</span>
                            <button type="button" className="btn btn-primary btn-sm" onClick={openNavigation} disabled={locationQuery.isFetching || navLoading}><NavigationArrow size={15} weight="fill" /> {navLoading ? 'Opening...' : 'Navigate'}</button>
                            <button type="button" className="btn btn-secondary btn-sm" onClick={refreshLocation} disabled={locationQuery.isFetching || navLoading}>{locationQuery.isFetching ? 'Checking...' : 'Load location details'}</button>
                          </div>
                        )}
                        {exact && (
                          <div style={{ padding: 14, borderRadius: 12, background: 'var(--color-surface-alt)', color: 'var(--color-ink)', border: '1px solid var(--color-border)' }}>
                            <div style={{ fontWeight: 700, marginBottom: 4 }}>Exact location (visible to you)</div>
                            <div>{exact.place_name}</div>
                            <div style={{ color: 'var(--color-ink-muted)' }}>{exact.address}</div>
                            {exact.location_instructions && <div style={{ marginTop: 6, color: 'var(--color-ink-muted)' }}><strong>Instructions:</strong> {exact.location_instructions}</div>}
                            <div style={{ marginTop: 10, display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
                              <button type="button" className="btn btn-primary btn-sm" onClick={openNavigation} disabled={navLoading || locationQuery.isFetching}><NavigationArrow size={15} weight="fill" /> {navLoading ? 'Opening navigation...' : 'Navigate'}</button>
                              {directionsHref && <a href={directionsHref} target="_blank" rel="noreferrer" className="btn btn-secondary btn-sm"><ArrowSquareOut size={15} /> Open directions</a>}
                              {mapHref && <a href={mapHref} target="_blank" rel="noreferrer" className="btn btn-secondary btn-sm"><ArrowSquareOut size={15} /> Open in map</a>}
                              <button type="button" className="btn btn-secondary btn-sm" onClick={refreshLocation} disabled={locationQuery.isFetching || navLoading}>{locationQuery.isFetching ? 'Refreshing...' : 'Refresh location'}</button>
                              <span style={{ fontSize: '.82rem', color: 'var(--color-ink-muted)' }}>{Number(exact.latitude).toFixed(5)}, {Number(exact.longitude).toFixed(5)}</span>
                            </div>
                          </div>
                        )}
                        {locationBlocked && <p className="field-error" role="alert" style={{ margin: 0 }}>You cannot access this location because a block exists between you and the host.</p>}
                        {locationError && (
                          <div className="field-error" style={{ marginTop: 8, display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
                            <span>{locationError}</span>
                            <button type="button" className="btn btn-secondary btn-sm" onClick={openNavigation} disabled={locationQuery.isFetching || navLoading}>{locationQuery.isFetching || navLoading ? 'Checking...' : 'Retry navigation'}</button>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                <div style={{ display: 'flex', gap: 12, alignItems: 'flex-start' }}>
                  <Users size={20} style={{ marginTop: 2, color: 'var(--color-primary)' }} />
                  <div>
                    <div style={{ fontWeight: 700 }}>Group</div>
                    <div style={{ color: 'var(--color-ink-muted)' }}>{activity.approved_count || 0} joined / {activity.max_participants} max / {seatsLeft} spots left</div>
                  </div>
                </div>

                <div style={{ display: 'flex', gap: 12, alignItems: 'flex-start' }}>
                  <Clock size={20} style={{ marginTop: 2, color: 'var(--color-primary)' }} />
                  <div>
                    <div style={{ fontWeight: 700 }}>Status</div>
                    <div style={{ color: 'var(--color-ink-muted)', textTransform: 'capitalize' }}>{activity.status}</div>
                  </div>
                </div>
              </div>
            </Card>

            {isHost && (
              <Card style={{ padding: 24 }}>
                <p className="eyebrow">Host management</p>
                <h2 style={{ margin: '10px 0 12px', fontFamily: 'var(--font-display)' }}>Manage this activity</h2>
                <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginBottom: 14 }}>
                  {activity.status !== 'cancelled' && activity.status !== 'completed' && (<>
                    <Button variant="secondary" onClick={() => { if (window.confirm('Cancel this activity?')) cancelMutation.mutate() }} disabled={cancelMutation.isPending || deleteMutation.isPending}>Cancel activity</Button>
                    <Button variant="secondary" onClick={() => { if (window.confirm('Mark this activity as completed?')) completeMutation.mutate() }} disabled={completeMutation.isPending || deleteMutation.isPending}>Mark completed</Button>
                  </>)}
                  <Button variant="ghost" onClick={() => { if (window.confirm('Delete this activity permanently? This cannot be undone.')) deleteMutation.mutate() }} disabled={deleteMutation.isPending || cancelMutation.isPending || completeMutation.isPending} style={{ color: '#B83A3A' }}>Delete activity</Button>
                  <Button variant="ghost" onClick={() => { invalidateActivity(); refetch() }}>Refresh</Button>
                </div>

                {activity.joining_method === 'host_approval' && (
                  <div style={{ marginTop: 14 }}>
                    <div style={{ fontWeight: 700, marginBottom: 8 }}>Pending requests</div>
                    {requestsQuery.isLoading && <p style={{ color: 'var(--color-ink-muted)' }}>Loading requests...</p>}
                    {requestsQuery.isError && <p className="field-error">Could not load requests.</p>}
                    {!requestsQuery.isLoading && requests.length === 0 && <p style={{ color: 'var(--color-ink-muted)' }}>No pending requests.</p>}
                    <div style={{ display: 'grid', gap: 10 }}>
                      {requests.map((r) => (
                        <div key={r.user?.id} style={{ display: 'flex', justifyContent: 'space-between', gap: 12, alignItems: 'center', padding: 12, border: '1px solid var(--color-border)', borderRadius: 12, flexWrap: 'wrap' }}>
                          <div>
                            <div style={{ fontWeight: 700 }}>{r.user?.full_name || 'User'}</div>
                            <div style={{ color: 'var(--color-ink-muted)', fontSize: '.9rem' }}>{r.user?.city || ''} {r.status ? `· ${r.status}` : ''}</div>
                          </div>
                          <div style={{ display: 'flex', gap: 8 }}>
                            <Button size="sm" onClick={() => approveMutation.mutate(r.user?.id)} disabled={approveMutation.isPending || rejectMutation.isPending}>Approve</Button>
                            <Button size="sm" variant="secondary" onClick={() => rejectMutation.mutate(r.user?.id)} disabled={approveMutation.isPending || rejectMutation.isPending}>Reject</Button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <div style={{ marginTop: 18 }}>
                  <div style={{ fontWeight: 700, marginBottom: 8 }}>Participants</div>
                  {participantsQuery.isLoading && <p style={{ color: 'var(--color-ink-muted)' }}>Loading participants...</p>}
                  {!participantsQuery.isLoading && participants.length === 0 && <p style={{ color: 'var(--color-ink-muted)' }}>No approved participants yet.</p>}
                  <div style={{ display: 'grid', gap: 10 }}>
                    {participants.map((p) => (
                      <div key={p.user?.id} style={{ display: 'flex', justifyContent: 'space-between', gap: 12, alignItems: 'center', padding: 12, border: '1px solid var(--color-border)', borderRadius: 12, flexWrap: 'wrap' }}>
                        <div>
                          <div style={{ fontWeight: 700 }}>{p.user?.full_name || 'User'}</div>
                          <div style={{ color: 'var(--color-ink-muted)', fontSize: '.9rem' }}>{p.user?.city || ''} · {p.status}</div>
                        </div>
                        {p.user?.id !== user?.id && <Button size="sm" variant="ghost" onClick={() => { if (window.confirm('Remove this participant?')) removeMutation.mutate(p.user?.id) }} disabled={removeMutation.isPending}>Remove</Button>}
                      </div>
                    ))}
                  </div>
                </div>
              </Card>
            )}

            {canChat && (
              <Card style={{ padding: 24 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
                  <div>
                    <p className="eyebrow">Group chat</p>
                    <h2 style={{ margin: '10px 0 6px', fontFamily: 'var(--font-display)' }}>Chat with participants</h2>
                    <p style={{ margin: 0, color: 'var(--color-ink-muted)' }}>Available to the host and approved participants.</p>
                  </div>
                  <Button variant="secondary" onClick={() => setChatOpen((v) => !v)}><ChatCircleDots size={18} /> {chatOpen ? 'Hide chat' : 'Open chat'}</Button>
                </div>

                {chatOpen && (
                  <div style={{ marginTop: 16 }}>
                    {chatLoading && <p style={{ color: 'var(--color-ink-muted)' }}>Loading messages...</p>}
                    {chatError && <p className="field-error" role="alert">{chatError}</p>}
                    <div className="chat-messages">
                      {chatMessages.length === 0 && !chatLoading && <p style={{ color: 'var(--color-ink-muted)', margin: 0 }}>No messages yet. Say hi.</p>}
                      {chatMessages.map((m) => {
                        const mine = m.sender?.id === user?.id
                        return (
                          <div key={m.id} className={mine ? 'chat-message chat-message-mine' : 'chat-message'}>
                            <div style={{ fontSize: '.78rem', color: 'var(--color-ink-muted)', marginBottom: 4 }}>{m.sender?.full_name || 'User'}{mine ? ' (you)' : ''}</div>
                            <div className="chat-bubble" style={{ background: mine ? 'var(--color-primary-soft)' : '#fff' }}>
                              <div style={{ whiteSpace: 'pre-wrap', color: m.is_deleted ? 'var(--color-ink-muted)' : 'var(--color-ink)', fontStyle: m.is_deleted ? 'italic' : 'normal' }}>{m.is_deleted ? 'Message deleted' : m.message}</div>
                            </div>
                            {mine && !m.is_deleted && <button type="button" className="btn btn-ghost" style={{ padding: '4px 0', fontSize: '.78rem' }} onClick={() => onDeleteMessage(m.id)}>Delete</button>}
                          </div>
                        )
                      })}
                    </div>
                    {!chatBlocked && (
                      <form onSubmit={sendChatMessage} className="chat-compose">
                        <div className="chat-compose-input"><Textarea label="Message" rows={2} value={chatInput} onChange={(e) => setChatInput(e.target.value)} placeholder="Write a message..." /></div>
                        <Button type="submit" className="chat-compose-send" disabled={chatSending || !chatInput.trim()}>{chatSending ? 'Sending...' : 'Send'}</Button>
                      </form>
                    )}
                  </div>
                )}
              </Card>
            )}

            <Card style={{ padding: 24, background: 'var(--color-surface-alt)' }}>
              <div style={{ display: 'flex', gap: 12, alignItems: 'flex-start' }}>
                <ShieldCheck size={24} weight="duotone" color="var(--color-secondary)" style={{ marginTop: 2 }} />
                <div>
                  <div style={{ fontWeight: 700, marginBottom: 4 }}>Safety first</div>
                  <p style={{ margin: 0, color: 'var(--color-ink-muted)', lineHeight: 1.7 }}>Meet in public places, trust your instincts, and use reports/blocking if something feels off. Around You is for 18+ users.</p>
                </div>
              </div>
            </Card>

            {isAuthenticated && !isHost && (
              <Card style={{ padding: 24 }}>
                <p className="eyebrow">Safety actions</p>
                <h2 style={{ margin: '10px 0 8px', fontFamily: 'var(--font-display)' }}>Report or block</h2>
                <form onSubmit={submitReport} style={{ display: 'grid', gap: 12 }}>
                  <Select label="Report target" value={reportTarget} onChange={(e) => setReportTarget(e.target.value)} options={[{ value: 'activity', label: 'This activity' }, { value: 'host', label: 'The host' }]} />
                  <Select label="Reason" value={reportCategory} onChange={(e) => setReportCategory(e.target.value)} options={REPORT_CATEGORIES} />
                  <Textarea label="Details (optional)" rows={3} value={reportDesc} onChange={(e) => setReportDesc(e.target.value)} placeholder="What happened?" />
                  {reportErr && <p className="field-error" role="alert">{reportErr}</p>}
                  {reportMsg && <p style={{ color: 'var(--color-secondary)', fontWeight: 600 }} role="status">{reportMsg}</p>}
                  <div><Button type="submit" variant="secondary" disabled={reporting}><Warning size={16} /> {reporting ? 'Submitting...' : 'Submit report'}</Button></div>
                </form>
                <hr style={{ border: 0, borderTop: '1px solid var(--color-border)', margin: '18px 0' }} />
                <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
                  <Button variant="ghost" onClick={onBlockHost}>Block host</Button>
                  <Button variant="ghost" onClick={onUnblockHost}>Unblock host</Button>
                </div>
                {blockErr && <p className="field-error" role="alert">{blockErr}</p>}
                {blockMsg && <p style={{ color: 'var(--color-secondary)', fontWeight: 600 }} role="status">{blockMsg}</p>}
              </Card>
            )}
          </div>

          <div style={{ display: 'grid', gap: 18, position: 'sticky', top: 96 }}>
            <Card style={{ padding: 24 }}>
              <div style={{ fontSize: '.82rem', fontWeight: 700, color: 'var(--color-ink-muted)', textTransform: 'uppercase', letterSpacing: '.06em', marginBottom: 10 }}>Hosted by</div>
              <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
                <div style={{ width: 48, height: 48, borderRadius: 16, background: 'var(--color-primary-soft)', color: 'var(--color-primary)', display: 'grid', placeItems: 'center', fontWeight: 800, fontFamily: 'var(--font-display)' }}>{(activity.host?.full_name || 'H').slice(0, 1).toUpperCase()}</div>
                <div>
                  <div style={{ fontWeight: 700 }}>{activity.host?.full_name || 'Host'}</div>
                  <div style={{ color: 'var(--color-ink-muted)', fontSize: '.92rem' }}>{isHost ? 'You are hosting this activity' : 'Community host'}</div>
                </div>
              </div>
            </Card>

            <Card style={{ padding: 24 }}>
              <div style={{ fontFamily: 'var(--font-display)', fontSize: '1.6rem', marginBottom: 8 }}>Ready to go?</div>
              <p style={{ color: 'var(--color-ink-muted)', lineHeight: 1.7, marginTop: 0 }}>
                {isHost ? 'You created this activity. Manage requests and participants here.' : joinStatus === 'approved' ? "You are confirmed for this activity." : joinStatus === 'pending' ? 'Your request is pending host approval.' : isFull ? 'This activity is full right now.' : activity.joining_method === 'host_approval' ? 'The host will review your request before sharing the exact location.' : 'You can join instantly if a spot is available.'}
              </p>
              {actionError && <p className="field-error" style={{ marginBottom: 12 }}>{actionError}</p>}
              {actionMsg && <p style={{ marginBottom: 12, color: 'var(--color-secondary)', fontWeight: 600 }}>{actionMsg}</p>}
              {!isAuthenticated ? (
                <Link to="/register" className="btn btn-primary" style={{ width: '100%' }}>Create account to join</Link>
              ) : isHost ? (
                <Link to="/my-activities" className="btn btn-secondary" style={{ width: '100%' }}>Go to my activities</Link>
              ) : (
                <div style={{ display: 'grid', gap: 10 }}>
                  {canJoin && <Button onClick={() => { setActionMsg(''); setActionError(''); joinMutation.mutate(); }} disabled={joinMutation.isPending || isFull || activity.status !== 'published'} style={{ width: '100%' }}>{joinMutation.isPending ? 'Sending...' : activity.joining_method === 'host_approval' ? 'Request to join' : 'Join activity'}</Button>}
                  {canLeave && <Button variant="secondary" onClick={() => { setActionMsg(''); setActionError(''); leaveMutation.mutate(); }} disabled={leaveMutation.isPending} style={{ width: '100%' }}>{leaveMutation.isPending ? 'Leaving...' : joinStatus === 'pending' ? 'Cancel request' : 'Leave activity'}</Button>}
                  {canCheckLocation && <button onClick={openNavigation} className="btn btn-secondary" type="button" disabled={locationQuery.isFetching || navLoading} style={{ width: '100%' }}><NavigationArrow size={16} weight="fill" /> {navLoading ? 'Opening navigation...' : exact ? 'Navigate to location' : 'Check location & navigate'}</button>}
                  <button onClick={() => { setActionError(''); setActionMsg(''); refreshJoinStatus(); }} className="btn btn-ghost" type="button" disabled={joinRefreshing}>{joinRefreshing ? 'Refreshing...' : 'Refresh status'}</button>
                </div>
              )}
              {isAuthenticated && !isHost && (joinStatus === 'approved' || joinStatus === 'pending') && (
                <p style={{ margin: '14px 0 0', color: 'var(--color-ink-muted)', fontSize: '.82rem', lineHeight: 1.6 }}>
                  {joinStatus === 'approved' ? 'Your spot is confirmed. Use Navigate to open directions from your current location.' : 'Your request is pending host approval. Use Refresh status to check the latest response.'}
                </p>
              )}
            </Card>
          </div>
        </div>
      </div>
    </div>
  )
}
