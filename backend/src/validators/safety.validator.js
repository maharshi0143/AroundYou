import { z } from 'zod'

export const REPORT_CATEGORIES = [
  'spam',
  'fake_activity',
  'harassment',
  'inappropriate_content',
  'unsafe_behavior',
  'other',
]

export const REPORT_STATUSES = ['open', 'reviewing', 'resolved', 'dismissed']

export const createReportSchema = z
  .object({
    reported_user_id: z.uuid('User id is not valid').optional(),
    activity_id: z.uuid('Activity id is not valid').optional(),
    message_id: z.uuid('Message id is not valid').optional(),
    report_category: z.enum(REPORT_CATEGORIES, 'Choose a valid report reason'),
    description: z
      .string()
      .trim()
      .max(1000, 'Description must be at most 1000 characters')
      .optional(),
  })
  .refine(
    (value) =>
      [value.reported_user_id, value.activity_id, value.message_id].filter(Boolean).length === 1,
    { message: 'Choose exactly one thing to report.' },
  )

export const reportListQuerySchema = z.object({
  status: z.enum(REPORT_STATUSES, 'Choose a valid report status').optional(),
  limit: z.coerce
    .number('Limit must be a number')
    .int('Limit must be a whole number')
    .min(1, 'Limit must be at least 1')
    .max(100, 'Limit must be at most 100')
    .default(30),
})

export const reportStatusSchema = z.object({
  status: z.enum(REPORT_STATUSES, 'Choose a valid report status'),
})

const reason = z
  .string()
  .trim()
  .max(500, 'Reason must be at most 500 characters')
  .optional()

export const adminUserStatusSchema = z.object({
  status: z.enum(['suspended', 'active'], 'Choose a valid account status'),
  reason,
})

export const moderationReasonSchema = z.object({
  reason,
})
