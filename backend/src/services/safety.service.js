import { AppError } from '../utils/AppError.js'
import { withTransaction } from '../config/database.js'
import * as users from '../repositories/user.repository.js'
import * as activities from '../repositories/activity.repository.js'
import * as messages from '../repositories/message.repository.js'
import * as sessions from '../repositories/session.repository.js'
import * as safety from '../repositories/safety.repository.js'
import { closeActivityChat } from '../realtime/socket.registry.js'

function cleanText(value) {
  if (typeof value !== 'string') {
    return null
  }

  const trimmed = value.trim()
  return trimmed.length > 0 ? trimmed : null
}

function reportNotFound() {
  return new AppError(404, 'not_found', 'Report not found.')
}

// Only the fields a moderator needs. Email is included so an admin can tell
// two accounts apart.
function toAdminUserResponse(user) {
  return {
    id: user.id,
    email: user.email,
    email_verified: user.email_verified,
    account_status: user.account_status,
  }
}

function toReportResponse(report) {
  return {
    id: report.id,
    reported_user_id: report.reported_user_id,
    activity_id: report.activity_id,
    message_id: report.message_id,
    report_category: report.report_category,
    description: report.description,
    status: report.status,
    created_at: report.created_at,
    updated_at: report.updated_at,
  }
}

async function ensureTargetExists(input, reporterId) {
  if (input.reported_user_id) {
    if (input.reported_user_id === reporterId) {
      throw new AppError(400, 'invalid_report', 'You cannot report yourself.')
    }

    const user = await users.findUserById(input.reported_user_id)
    if (!user || user.account_status === 'deleted') {
      throw new AppError(404, 'not_found', 'The user you tried to report was not found.')
    }
  }

  if (input.activity_id) {
    const activity = await activities.findActivityById(input.activity_id)
    if (!activity) {
      throw new AppError(404, 'not_found', 'The activity you tried to report was not found.')
    }
  }

  if (input.message_id) {
    const message = await messages.findMessageById(input.message_id)
    if (!message) {
      throw new AppError(404, 'not_found', 'The message you tried to report was not found.')
    }
  }
}

export async function createReport(reporterId, input) {
  await ensureTargetExists(input, reporterId)

  const report = await withTransaction(async (client) => {
    const duplicate = await safety.findRecentDuplicateReport(
      {
        reporterId,
        reportedUserId: input.reported_user_id,
        activityId: input.activity_id,
        messageId: input.message_id,
      },
      client,
    )

    if (duplicate) {
      throw new AppError(
        409,
        'duplicate_report',
        'You already reported this in the last 24 hours.',
      )
    }

    return safety.createReport(
      {
        reporterId,
        reportedUserId: input.reported_user_id,
        activityId: input.activity_id,
        messageId: input.message_id,
        reportCategory: input.report_category,
        description: cleanText(input.description),
      },
      client,
    )
  })

  return { report: toReportResponse(report) }
}

export async function listReports(query) {
  const rows = await safety.listReports({ status: query.status, limit: query.limit })
  return { reports: rows.map(toReportResponse) }
}

export async function updateReportStatus(adminUserId, reportId, status) {
  return withTransaction(async (client) => {
    const existing = await safety.findReportById(reportId, client)

    if (!existing) {
      throw reportNotFound()
    }

    const updated = await safety.updateReportStatus(reportId, status, client)

    await safety.createAuditLog(
      {
        actorId: adminUserId,
        action: 'report.status_changed',
        targetType: 'activity_report',
        targetId: reportId,
        metadata: {
          from_status: existing.status,
          to_status: updated.status,
          report_category: updated.report_category,
        },
      },
      client,
    )

    return { report: toReportResponse(updated) }
  })
}

export async function blockUser(blockerId, blockedId) {
  if (blockerId === blockedId) {
    throw new AppError(400, 'invalid_block', 'You cannot block yourself.')
  }

  const user = await users.findUserById(blockedId)
  if (!user || user.account_status === 'deleted') {
    throw new AppError(404, 'not_found', 'User not found.')
  }

  const { created } = await safety.createBlock(blockerId, blockedId)

  return {
    blocked_user_id: blockedId,
    blocked: true,
    already_blocked: !created,
  }
}

export async function unblockUser(blockerId, blockedId) {
  const removed = await safety.deleteBlock(blockerId, blockedId)

  if (!removed) {
    throw new AppError(404, 'not_found', 'This user is not blocked.')
  }

  return {
    blocked_user_id: blockedId,
    blocked: false,
  }
}

export async function isAdmin(userId) {
  return safety.userHasRole(userId, 'admin')
}

// Admin moderation: suspend or restore an account.
export async function changeUserStatus(adminUserId, userId, { status, reason }) {
  if (adminUserId === userId) {
    throw new AppError(400, 'cannot_moderate_self', 'You cannot change your own account status.')
  }

  return withTransaction(async (client) => {
    const user = await users.findUserById(userId, client)

    if (!user || user.account_status === 'deleted') {
      throw new AppError(404, 'not_found', 'User not found.')
    }

    // A restored account is only active again when its email is verified.
    const nextStatus =
      status === 'active' ? (user.email_verified ? 'active' : 'unverified') : 'suspended'

    if (user.account_status === nextStatus) {
      return { user: toAdminUserResponse(user), changed: false }
    }

    const updated = await users.setAccountStatus(userId, nextStatus, client)

    // A suspended user must not keep a working session.
    if (nextStatus === 'suspended') {
      await sessions.revokeAllSessions(userId, client)
    }

    await safety.createAuditLog(
      {
        actorId: adminUserId,
        action: nextStatus === 'suspended' ? 'user.suspended' : 'user.unsuspended',
        targetType: 'user',
        targetId: userId,
        metadata: {
          from_status: user.account_status,
          to_status: nextStatus,
          reason: cleanText(reason),
        },
      },
      client,
    )

    return { user: toAdminUserResponse(updated), changed: true }
  })
}

// Admin moderation: take a reported activity down by cancelling it.
export async function takeDownActivity(adminUserId, activityId, { reason }) {
  const result = await withTransaction(async (client) => {
    const activity = await activities.findActivityById(activityId, client)

    if (!activity) {
      throw new AppError(404, 'not_found', 'Activity not found.')
    }

    if (activity.status === 'cancelled') {
      return {
        activity: { id: activity.id, status: activity.status },
        already_taken_down: true,
      }
    }

    const updated = await activities.setActivityStatus(activityId, 'cancelled', client)

    await safety.createAuditLog(
      {
        actorId: adminUserId,
        action: 'activity.taken_down',
        targetType: 'activity',
        targetId: activityId,
        metadata: {
          from_status: activity.status,
          to_status: updated.status,
          reason: cleanText(reason),
        },
      },
      client,
    )

    return {
      activity: { id: updated.id, status: updated.status },
      already_taken_down: false,
    }
  })

  if (!result.already_taken_down) {
    closeActivityChat(activityId, 'cancelled')
  }

  return result
}

// Admin moderation: hide a reported message. The row stays in the table so
// the conversation order does not change.
export async function takeDownMessage(adminUserId, messageId, { reason }) {
  return withTransaction(async (client) => {
    const message = await messages.findMessageById(messageId, client)

    if (!message) {
      throw new AppError(404, 'not_found', 'Message not found.')
    }

    if (message.is_deleted) {
      return {
        message: {
          id: message.id,
          activity_id: message.activity_id,
          is_deleted: true,
        },
        already_taken_down: true,
      }
    }

    await messages.softDeleteMessage(messageId, client)

    await safety.createAuditLog(
      {
        actorId: adminUserId,
        action: 'message.taken_down',
        targetType: 'activity_message',
        targetId: messageId,
        metadata: {
          activity_id: message.activity_id,
          sender_id: message.sender_id,
          reason: cleanText(reason),
        },
      },
      client,
    )

    return {
      message: {
        id: message.id,
        activity_id: message.activity_id,
        is_deleted: true,
      },
      already_taken_down: false,
    }
  })
}
