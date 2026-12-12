import { AppError } from '../utils/AppError.js'
import { withTransaction } from '../config/database.js'
import * as categories from '../repositories/category.repository.js'
import * as activities from '../repositories/activity.repository.js'
import * as participation from '../repositories/participation.repository.js'
import { closeActivityChat } from '../realtime/socket.registry.js'

const DEFAULT_TIMEZONE = 'Asia/Kolkata'
const EDITABLE_STATUSES = ['draft', 'published']
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

function activityNotFound() {
  return new AppError(404, 'not_found', 'Activity not found.')
}

function roundCoordinate(value) {
  return Math.round(Number(value) * 100) / 100
}

// Keeps the shape sent to the browser in one place. Dates and numbers are
// already plain values by the time they reach here.
function toActivityResponse(activity, location) {
  const response = {
    id: activity.id,
    host: {
      id: activity.host_id,
      full_name: activity.host_name,
      city: activity.host_city,
      profile_image: activity.host_image,
    },
    category: {
      id: activity.category_id,
      name: activity.category_name,
    },
    title: activity.title,
    description: activity.description,
    activity_image: activity.activity_image,
    city: activity.city,
    start_time: activity.start_time,
    end_time: activity.end_time,
    timezone: activity.timezone,
    max_participants: activity.max_participants,
    joining_method: activity.joining_method,
    status: activity.status,
    approved_count: activity.approved_count,
    seats_left: Math.max(0, activity.max_participants - activity.approved_count),
    created_at: activity.created_at,
  }

  // Public pages show only a coarse area. The exact address and coordinates
  // are returned by GET /activities/:id/location to allowed users.
  if (location) {
    response.coarse_location = {
      latitude: roundCoordinate(location.latitude),
      longitude: roundCoordinate(location.longitude),
    }
  }

  return response
}

function toExactLocationResponse(location) {
  const latitude = Number(location.latitude)
  const longitude = Number(location.longitude)

  return {
    place_name: location.place_name,
    address: location.address,
    latitude,
    longitude,
    location_instructions: location.location_instructions,
    directions_url: `https://www.google.com/maps/dir/?api=1&destination=${latitude},${longitude}`,
  }
}

// The API receives field names like place_name, while the repository works
// with camelCase values. This keeps the two layers easy to read.
function toLocationValues(location) {
  return {
    placeName: location.place_name,
    address: location.address,
    latitude: location.latitude,
    longitude: location.longitude,
    locationInstructions: location.location_instructions,
  }
}

function encodeCursor(activity) {
  return Buffer.from(`${activity.start_time.toISOString()}|${activity.id}`).toString('base64url')
}

function decodeCursor(cursor) {
  const text = Buffer.from(cursor, 'base64url').toString('utf8')
  const [startTime, id] = text.split('|')
  const startDate = new Date(startTime)

  if (!startTime || !id || Number.isNaN(startDate.getTime()) || !UUID_PATTERN.test(id)) {
    throw new AppError(400, 'invalid_cursor', 'This page link is not valid. Start from the first page.')
  }

  return { startTime: startDate.toISOString(), id }
}

async function ensureCategoryExists(categoryId, client) {
  const category = await categories.findCategoryById(categoryId, client)

  if (!category) {
    throw new AppError(400, 'invalid_category', 'Choose a valid category.')
  }
}

async function ensureHostCanEdit(activity, userId) {
  if (activity.host_id !== userId) {
    throw new AppError(403, 'not_activity_host', 'Only the host can change this activity.')
  }

  if (!EDITABLE_STATUSES.includes(activity.status)) {
    throw new AppError(400, 'activity_closed', 'This activity can no longer be edited.')
  }

  if (new Date(activity.start_time) <= new Date()) {
    throw new AppError(400, 'activity_started', 'This activity has already started.')
  }
}

export async function createActivity(hostId, input) {
  if (new Date(input.start_time) <= new Date()) {
    throw new AppError(400, 'start_time_in_past', 'Start time must be in the future.')
  }

  if (input.end_time && new Date(input.end_time) <= new Date(input.start_time)) {
    throw new AppError(400, 'invalid_time_range', 'End time must be after the start time.')
  }

  const result = await withTransaction(async (client) => {
    await ensureCategoryExists(input.category_id, client)

    const created = await activities.createActivity(
      {
        hostId,
        categoryId: input.category_id,
        title: input.title,
        description: input.description,
        activityImage: input.activity_image,
        city: input.city,
        startTime: input.start_time,
        endTime: input.end_time,
        timezone: input.timezone ?? DEFAULT_TIMEZONE,
        maxParticipants: input.max_participants,
        joiningMethod: input.joining_method,
        status: input.status ?? 'published',
      },
      client,
    )

    await activities.createLocation(
      { activityId: created.id, ...toLocationValues(input.location) },
      client,
    )
    const location = await activities.findLocationByActivityId(created.id, client)

    return { activity: created, location }
  })

  return toActivityResponse(result.activity, result.location)
}

export async function updateActivity(userId, activityId, input) {
  const current = await activities.findActivityById(activityId)

  if (!current) {
    throw activityNotFound()
  }

  await ensureHostCanEdit(current, userId)

  const nextStart = input.start_time ? new Date(input.start_time) : new Date(current.start_time)
  const nextEnd =
    input.end_time !== undefined
      ? input.end_time
        ? new Date(input.end_time)
        : null
      : current.end_time
        ? new Date(current.end_time)
        : null

  if (input.start_time && nextStart <= new Date()) {
    throw new AppError(400, 'start_time_in_past', 'Start time must be in the future.')
  }

  if (nextEnd && nextEnd <= nextStart) {
    throw new AppError(400, 'invalid_time_range', 'End time must be after the start time.')
  }

  // Only listed fields can be changed. The repository also filters this list
  // again before building SQL.
  const changes = {}
  const fields = [
    'category_id',
    'title',
    'description',
    'activity_image',
    'city',
    'start_time',
    'end_time',
    'timezone',
    'max_participants',
    'joining_method',
    'status',
  ]

  for (const field of fields) {
    if (input[field] !== undefined) {
      changes[field] = input[field]
    }
  }

  const result = await withTransaction(async (client) => {
    if (changes.category_id) {
      await ensureCategoryExists(changes.category_id, client)
    }

    const updated = await activities.updateActivity(activityId, changes, client)

    if (input.location) {
      await activities.updateLocation(activityId, toLocationValues(input.location), client)
    }

    const location = await activities.findLocationByActivityId(activityId, client)
    return { activity: updated, location }
  })

  return toActivityResponse(result.activity, result.location)
}

export async function cancelActivity(userId, activityId) {
  const current = await activities.findActivityById(activityId)

  if (!current) {
    throw activityNotFound()
  }

  if (current.host_id !== userId) {
    throw new AppError(403, 'not_activity_host', 'Only the host can cancel this activity.')
  }

  if (!EDITABLE_STATUSES.includes(current.status)) {
    throw new AppError(400, 'cannot_cancel', 'This activity cannot be cancelled.')
  }

  const updated = await activities.setActivityStatus(activityId, 'cancelled')
  closeActivityChat(activityId, 'cancelled')
  const location = await activities.findLocationByActivityId(activityId)

  return toActivityResponse(updated, location)
}

export async function completeActivity(userId, activityId) {
  const current = await activities.findActivityById(activityId)

  if (!current) {
    throw activityNotFound()
  }

  if (current.host_id !== userId) {
    throw new AppError(403, 'not_activity_host', 'Only the host can complete this activity.')
  }

  if (current.status !== 'published') {
    throw new AppError(400, 'cannot_complete', 'Only a published activity can be completed.')
  }

  const updated = await activities.setActivityStatus(activityId, 'completed')
  closeActivityChat(activityId, 'completed')
  const location = await activities.findLocationByActivityId(activityId)

  return toActivityResponse(updated, location)
}

export async function deleteActivity(userId, activityId) {
  const current = await activities.findActivityById(activityId)

  if (!current) {
    throw activityNotFound()
  }

  if (current.host_id !== userId) {
    throw new AppError(403, 'not_activity_host', 'Only the host can delete this activity.')
  }

  // Close active chat sockets before removing the activity record.
  closeActivityChat(activityId, 'deleted')

  await withTransaction(async (client) => {
    const deleted = await activities.deleteActivity(activityId, client)
    if (!deleted) {
      throw activityNotFound()
    }
  })

  return { id: activityId, deleted: true }
}

export async function listActivities(query) {
  const cursor = query.cursor ? decodeCursor(query.cursor) : null

  const rows = await activities.findActivities({
    city: query.city,
    categoryId: query.category_id,
    date: query.date,
    search: query.search,
    availableOnly: query.available_only === 'true',
    cursor,
    limit: query.limit,
  })

  const hasNextPage = rows.length > query.limit
  const page = hasNextPage ? rows.slice(0, query.limit) : rows

  return {
    activities: page.map((activity) => toActivityResponse(activity)),
    next_cursor: hasNextPage ? encodeCursor(page[page.length - 1]) : null,
  }
}

export async function listMyActivities(userId) {
  const rows = await activities.findActivitiesByHost(userId)
  return { activities: rows.map((activity) => toActivityResponse(activity)) }
}

export async function getActivity(activityId, viewer) {
  const activity = await activities.findActivityById(activityId)

  if (!activity) {
    throw activityNotFound()
  }

  // Draft and cancelled activities stay visible to the host and to people who
  // asked to join, but they are not public.
  if (activity.status !== 'published') {
    const isHost = viewer && viewer.id === activity.host_id
    const participantStatus = viewer
      ? await activities.findParticipantStatus(activityId, viewer.id)
      : null
    const isParticipant = participantStatus === 'pending' || participantStatus === 'approved'

    if (!isHost && !isParticipant) {
      throw activityNotFound()
    }
  }

  const location = await activities.findLocationByActivityId(activityId)
  return toActivityResponse(activity, location)
}

export async function getExactLocation(userId, activityId) {
  const activity = await activities.findActivityById(activityId)

  if (!activity) {
    throw activityNotFound()
  }

  if (activity.host_id !== userId) {
    const blocked = await participation.areUsersBlocked(userId, activity.host_id)
    if (blocked) {
      throw new AppError(
        403,
        'blocked',
        'You cannot access this activity because a block exists between you and the host.',
      )
    }

    const participantStatus = await activities.findParticipantStatus(activityId, userId)

    if (participantStatus !== 'approved') {
      throw new AppError(
        403,
        'location_forbidden',
        'Only the host and approved participants can see the exact location.',
      )
    }
  }

  const location = await activities.findLocationByActivityId(activityId)

  if (!location) {
    throw new AppError(404, 'not_found', 'This activity has no location yet.')
  }

  return toExactLocationResponse(location)
}
