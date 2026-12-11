import { Server } from 'socket.io'
import jwt from 'jsonwebtoken'
import { config } from '../config/environment.js'
import { AppError } from '../utils/AppError.js'
import { findUserById } from '../repositories/user.repository.js'
import * as chat from '../services/chat.service.js'
import { deleteMessageSchema, sendMessageSchema } from '../validators/chat.validator.js'
import {
  activityRoom,
  broadcastMessage,
  setSocketServer,
} from './socket.registry.js'

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const MESSAGE_WINDOW_MS = 10_000
const MESSAGE_LIMIT = 10

function reply(ack, result) {
  if (typeof ack === 'function') {
    ack(result)
  }
}

function success(ack, data) {
  reply(ack, { ok: true, data })
}

function failure(ack, error) {
  if (error instanceof AppError) {
    return reply(ack, {
      ok: false,
      error: {
        code: error.code,
        message: error.message,
        ...(error.details ? { details: error.details } : {}),
      },
    })
  }

  console.error('Socket error:', error)
  reply(ack, {
    ok: false,
    error: { code: 'internal_error', message: 'Something went wrong. Please try again.' },
  })
}

function toValidationError(result) {
  const details = result.error.issues.map((issue) => ({
    field: issue.path.join('.') || 'body',
    message: issue.message,
  }))

  return new AppError(400, 'validation_error', 'Some fields are invalid', details)
}

function readActivityId(payload) {
  const activityId = payload?.activity_id

  if (typeof activityId !== 'string' || !UUID_PATTERN.test(activityId)) {
    throw new AppError(400, 'validation_error', 'Activity id is not valid')
  }

  return activityId
}

// A simple per-socket limit. Ten messages in ten seconds is plenty for a
// friendly group chat and stops accidental floods.
function isRateLimited(socket) {
  const now = Date.now()
  const recent = (socket.data.messageTimes ?? []).filter(
    (time) => now - time < MESSAGE_WINDOW_MS,
  )

  if (recent.length >= MESSAGE_LIMIT) {
    socket.data.messageTimes = recent
    return true
  }

  recent.push(now)
  socket.data.messageTimes = recent
  return false
}

export function createSocketServer(httpServer) {
  const io = new Server(httpServer, {
    cors: { origin: config.corsOrigin, credentials: true },
  })

  setSocketServer(io)

  // The access token is sent in the connection handshake, never in the URL.
  io.use(async (socket, next) => {
    const token = socket.handshake.auth?.token

    if (!token) {
      return next(new Error('unauthorized'))
    }

    let payload

    try {
      payload = jwt.verify(token, config.jwtAccessSecret)
    } catch {
      return next(new Error('unauthorized'))
    }

    const user = await findUserById(payload.sub)

    if (!user || user.account_status === 'deleted' || user.account_status === 'suspended') {
      return next(new Error('unauthorized'))
    }

    socket.data.user = user
    socket.data.messageTimes = []
    next()
  })

  io.on('connection', (socket) => {
    socket.on('chat:join', async (payload, ack) => {
      try {
        const activityId = readActivityId(payload)
        await chat.ensureChatMember(socket.data.user.id, activityId)
        await socket.join(activityRoom(activityId))
        success(ack, { activity_id: activityId })
      } catch (error) {
        failure(ack, error)
      }
    })

    socket.on('chat:leave', (payload, ack) => {
      const activityId = payload?.activity_id
      if (typeof activityId === 'string') {
        socket.leave(activityRoom(activityId))
      }
      success(ack, { activity_id: activityId ?? null })
    })

    socket.on('message:send', async (payload, ack) => {
      try {
        const result = sendMessageSchema.safeParse(payload)

        if (!result.success) {
          throw toValidationError(result)
        }

        if (isRateLimited(socket)) {
          throw new AppError(
            429,
            'rate_limited',
            'Please slow down and try again in a few seconds.',
          )
        }

        // The membership and activity status are checked again inside
        // sendMessage, so each message is authorised on its own.
        const saved = await chat.sendMessage(
          socket.data.user.id,
          result.data.activity_id,
          result.data.message,
        )

        broadcastMessage(result.data.activity_id, saved)
        success(ack, saved)
      } catch (error) {
        failure(ack, error)
      }
    })

    socket.on('message:delete', async (payload, ack) => {
      try {
        const result = deleteMessageSchema.safeParse(payload)

        if (!result.success) {
          throw toValidationError(result)
        }

        const deleted = await chat.deleteMessage(
          socket.data.user.id,
          result.data.activity_id,
          result.data.message_id,
        )

        success(ack, deleted)
      } catch (error) {
        failure(ack, error)
      }
    })
  })

  return io
}
