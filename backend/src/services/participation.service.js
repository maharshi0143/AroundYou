import { AppError } from '../utils/AppError.js'
import { withTransaction } from '../config/database.js'
import * as activities from '../repositories/activity.repository.js'
import * as participation from '../repositories/participation.repository.js'
import { evictUserFromActivity } from '../realtime/socket.registry.js'

const OPEN_STATUS = 'published'

function activityNotFound() {
  return new AppError(404, 'not_found', 'Activity not found.')
}

function toParticipantResponse(row) {
  return {
    user: {
      id: row.user_id,
      full_name: row.full_name,
      city: row.city,
      profile_image: row.profile_image,
    },
    status: row.status,
    joined_at: row.joined_at,
  }
}

function toJoinResponse(activityId, userId, status, approvedCount, maxParticipants) {
  return {
    activity_id: activityId,
    user_id: userId,
    status,
    approved_count: approvedCount,
    seats_left: Math.max(0, maxParticipants - approvedCount),
  }
}

async function loadJoinableActivity(activityId, userId) {
  const activity = await activities.findActivityById(activityId)

  if (!activity) {
    throw activityNotFound()
  }

  if (activity.host_id === userId) {
    throw new AppError(400, 'host_cannot_join', 'You are hosting this activity.')
  }

  if (activity.status !== OPEN_STATUS) {
    throw new AppError(400, 'activity_not_open', 'This activity is not open for joining.')
  }

  if (new Date(activity.start_time) <= new Date()) {
    throw new AppError(400, 'activity_started', 'This activity has already started.')
  }

  return activity
}

export async function joinActivity(userId, activityId) {
  const activity = await loadJoinableActivity(activityId, userId)

  const blocked = await participation.areUsersBlocked(userId, activity.host_id)
  if (blocked) {
    throw new AppError(403, 'blocked', 'You cannot join this activity because a block exists between you and the host.')
  }

  const existing = await participation.findParticipation(activityId, userId)

  if (existing?.status === 'approved') {
    throw new AppError(409, 'already_joined', 'You have already joined this activity.')
  }

  if (existing?.status === 'pending') {
    throw new AppError(409, 'request_pending', 'Your request is waiting for the host.')
  }

  const result = await withTransaction(async (client) => {
    const locked = await participation.lockActivity(activityId, client)
    const approvedCount = await participation.countApproved(activityId, client)

    // Instant activities take a seat right away, so the seat must be free.
    if (activity.joining_method === 'instant' && approvedCount >= locked.max_participants) {
      throw new AppError(409, 'activity_full', 'This activity is already full.')
    }

    const status = activity.joining_method === 'instant' ? 'approved' : 'pending'
    const saved = await participation.saveParticipation(activityId, userId, status, client)

    return {
      status: saved.status,
      approvedCount: status === 'approved' ? approvedCount + 1 : approvedCount,
      maxParticipants: locked.max_participants,
    }
  })

  return toJoinResponse(
    activityId,
    userId,
    result.status,
    result.approvedCount,
    result.maxParticipants,
  )
}

export async function leaveActivity(userId, activityId) {
  const activity = await activities.findActivityById(activityId)

  if (!activity) {
    throw activityNotFound()
  }

  if (activity.host_id === userId) {
    throw new AppError(400, 'host_cannot_leave', 'The host cannot leave their own activity.')
  }

  const existing = await participation.findParticipation(activityId, userId)

  if (!existing || existing.status === 'cancelled' || existing.status === 'removed') {
    throw new AppError(400, 'not_joined', 'You are not part of this activity.')
  }

  if (existing.status === 'rejected') {
    throw new AppError(400, 'not_joined', 'Your request was not approved.')
  }

  await participation.saveParticipation(activityId, userId, 'cancelled')
  evictUserFromActivity(activityId, userId, 'left')

  const approvedCount = await participation.countApproved(activityId)

  return toJoinResponse(activityId, userId, 'cancelled', approvedCount, activity.max_participants)
}

async function loadHostedActivity(userId, activityId) {
  const activity = await activities.findActivityById(activityId)

  if (!activity) {
    throw activityNotFound()
  }

  if (activity.host_id !== userId) {
    throw new AppError(403, 'not_activity_host', 'Only the host can manage this activity.')
  }

  return activity
}

async function findRequestOrThrow(activityId, participantUserId) {
  const request = await participation.findParticipation(activityId, participantUserId)

  if (!request) {
    throw new AppError(404, 'request_not_found', 'This request was not found.')
  }

  return request
}

export async function approveRequest(userId, activityId, participantUserId) {
  await loadHostedActivity(userId, activityId)
  const request = await findRequestOrThrow(activityId, participantUserId)

  if (request.status !== 'pending') {
    throw new AppError(400, 'request_not_pending', 'This request is no longer waiting.')
  }

  const result = await withTransaction(async (client) => {
    const locked = await participation.lockActivity(activityId, client)
    const approvedCount = await participation.countApproved(activityId, client)

    if (approvedCount >= locked.max_participants) {
      throw new AppError(409, 'activity_full', 'This activity is already full.')
    }

    await participation.saveParticipation(activityId, participantUserId, 'approved', client)

    return { approvedCount: approvedCount + 1, maxParticipants: locked.max_participants }
  })

  return toJoinResponse(
    activityId,
    participantUserId,
    'approved',
    result.approvedCount,
    result.maxParticipants,
  )
}

export async function rejectRequest(userId, activityId, participantUserId) {
  const activity = await loadHostedActivity(userId, activityId)
  const request = await findRequestOrThrow(activityId, participantUserId)

  if (request.status !== 'pending') {
    throw new AppError(400, 'request_not_pending', 'This request is no longer waiting.')
  }

  await participation.saveParticipation(activityId, participantUserId, 'rejected')
  evictUserFromActivity(activityId, participantUserId, 'rejected')

  const approvedCount = await participation.countApproved(activityId)

  return toJoinResponse(
    activityId,
    participantUserId,
    'rejected',
    approvedCount,
    activity.max_participants,
  )
}

export async function removeParticipant(userId, activityId, participantUserId) {
  const activity = await loadHostedActivity(userId, activityId)
  const request = await findRequestOrThrow(activityId, participantUserId)

  if (request.status !== 'approved') {
    throw new AppError(400, 'not_approved', 'This person is not an approved participant.')
  }

  await participation.saveParticipation(activityId, participantUserId, 'removed')
  evictUserFromActivity(activityId, participantUserId, 'removed')

  const approvedCount = await participation.countApproved(activityId)

  return toJoinResponse(
    activityId,
    participantUserId,
    'removed',
    approvedCount,
    activity.max_participants,
  )
}

// The participant list is private. Only the host and approved participants
// can read it, which keeps the event and its members safe.
async function ensureCanViewParticipants(userId, activity) {
  if (activity.host_id === userId) {
    return
  }

  const request = await participation.findParticipation(activity.id, userId)

  if (request?.status !== 'approved') {
    throw new AppError(
      403,
      'participants_forbidden',
      'Only the host and approved participants can see this list.',
    )
  }
}

export async function listParticipants(userId, activityId) {
  const activity = await activities.findActivityById(activityId)

  if (!activity) {
    throw activityNotFound()
  }

  await ensureCanViewParticipants(userId, activity)

  const rows = await participation.findApprovedParticipants(activityId)
  return { participants: rows.map(toParticipantResponse) }
}

export async function listRequests(userId, activityId) {
  await loadHostedActivity(userId, activityId)

  const rows = await participation.findPendingRequests(activityId)
  return { requests: rows.map(toParticipantResponse) }
}

export async function getMyParticipation(userId, activityId) {
  const activity = await activities.findActivityById(activityId)

  if (!activity) {
    throw activityNotFound()
  }

  if (activity.host_id === userId) {
    return { activity_id: activityId, user_id: userId, status: 'host' }
  }

  const row = await participation.findParticipation(activityId, userId)
  const status = row?.status && ['approved', 'pending', 'rejected', 'cancelled', 'removed'].includes(row.status)
    ? row.status
    : null

  return { activity_id: activityId, user_id: userId, status }
}
