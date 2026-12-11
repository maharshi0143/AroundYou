import { z } from 'zod'

export const sendMessageSchema = z.object({
  activity_id: z.uuid('Activity id is not valid'),
  message: z
    .string()
    .trim()
    .min(1, 'Write a message first')
    .max(1000, 'Messages can be at most 1000 characters'),
})

export const deleteMessageSchema = z.object({
  activity_id: z.uuid('Activity id is not valid'),
  message_id: z.uuid('Message id is not valid'),
})

export const messageHistoryQuerySchema = z.object({
  cursor: z.string().max(200, 'Cursor is too long').optional(),
  limit: z.coerce
    .number('Limit must be a number')
    .int('Limit must be a whole number')
    .min(1, 'Limit must be at least 1')
    .max(100, 'Limit must be at most 100')
    .default(30),
})
