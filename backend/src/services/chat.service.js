import { AppError } from '../utils/AppError.js'
import * as activities from '../repositories/activity.repository.js'
import * as messages from '../repositories/message.repository.js'
import * as participation from '../repositories/participation.repository.js'
import { broadcastMessageDeleted } from '../realtime/socket.registry.js'

const CHAT_OPEN_STATUS = 'published'
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

function activityNotFound() {
  return new AppError(404, 'not_found', 'Activity not found.')
}

export function toMessageResponse(row) {
  return {
    id: row.id,
    activity_id: row.activity_id,
    sender: {
      id: row.sender_id,
      full_name: row.sender_name,
      profile_image: row.sender_image,
    },
    message: row.is_deleted ? null : row.message,
    is_deleted: row.is_deleted,
    created_at: row.created_at,
  }
}

function encodeCursor(row) {
  return Buffer.from(`${row.created_at.toISOString()}|${row.id}`).toString('base64url')
}

function decodeCursor(cursor) {
  const text = Buffer.from(cursor, 'base64url').toString('utf8')
  const [createdAt, id] = text.split('|')
  const createdDate = new Date(createdAt)

  if (!createdAt || !id || Number.isNaN(createdDate.getTime()) || !UUID_PATTERN.test(id)) {
    throw new AppError(400, 'invalid_cursor', 'This page link is not valid. Start from the first page.')
  }

  return { createdAt: createdDate.toISOString(), id }
}

async function loadActivity(activityId) {
  const activity = await activities.findActivityById(activityId)

  if (!activity) {
    throw activityNotFound()
  }

  return activity
}

// The chat is private to the host and approved participants. This check runs
// on every socket event and every history request, so a person who was removed
// loses access right away even if their socket is still open.
export async function ensureChatMember(userId, activityId) {
  const activity = await loadActivity(activityId)

  const blocked = await participation.areUsersBlocked(userId, activity.host_id)
  if (blocked) {
    throw new AppError(403, 'blocked', 'You cannot use this chat because a block exists between you and the host.')
  }

  if (activity.host_id === userId) {
    return activity
  }

  const participantStatus = await activities.findParticipantStatus(activityId, userId)

  if (participantStatus !== 'approved') {
    throw new AppError(
      403,
      'chat_forbidden',
      'Only the host and approved participants can use this chat.',
    )
  }

  return activity
}

export async function getHistory(userId, activityId, query) {
  await ensureChatMember(userId, activityId)

  const cursor = query.cursor ? decodeCursor(query.cursor) : null
  const rows = await messages.listMessages({
    activityId,
    cursor,
    limit: query.limit,
  })

  const hasNextPage = rows.length > query.limit
  const page = hasNextPage ? rows.slice(0, query.limit) : rows

  return {
    messages: page.map(toMessageResponse),
    next_cursor: hasNextPage ? encodeCursor(page[page.length - 1]) : null,
  }
}

export async function sendMessage(userId, activityId, text) {
  const activity = await ensureChatMember(userId, activityId)

  if (activity.status !== CHAT_OPEN_STATUS) {
    throw new AppError(
      409,
      'chat_closed',
      'This chat is read-only because the activity is closed.',
    )
  }

  const row = await messages.createMessage({ activityId, senderId: userId, message: text })
  return toMessageResponse(row)
}

export async function deleteMessage(userId, activityId, messageId) {
  const activity = await ensureChatMember(userId, activityId)
  const message = await messages.findMessageById(messageId)

  if (!message || message.activity_id !== activityId) {
    throw new AppError(404, 'message_not_found', 'This message was not found.')
  }

  if (message.sender_id !== userId && activity.host_id !== userId) {
    throw new AppError(
      403,
      'cannot_delete_message',
      'Only the sender or the host can delete this message.',
    )
  }

  const deleted = await messages.softDeleteMessage(messageId)

  if (!deleted) {
    throw new AppError(404, 'message_not_found', 'This message was already deleted.')
  }

  broadcastMessageDeleted(activityId, messageId)
  return { activity_id: activityId, message_id: messageId }
}
