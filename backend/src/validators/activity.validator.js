import { z } from 'zod'
import { isValidTimeZone } from '../utils/time.js'

export const JOINING_METHODS = ['instant', 'host_approval']
export const ACTIVITY_STATUSES = ['draft', 'published', 'cancelled', 'completed']
export const EDITABLE_STATUSES = ['draft', 'published']

const locationSchema = z.object({
  place_name: z.string().trim().min(2, 'Place name is too short').max(200, 'Place name is too long'),
  address: z.string().trim().min(5, 'Address is too short').max(500, 'Address is too long'),
  latitude: z.coerce
    .number('Latitude must be a number')
    .min(-90, 'Latitude must be between -90 and 90')
    .max(90, 'Latitude must be between -90 and 90'),
  longitude: z.coerce
    .number('Longitude must be a number')
    .min(-180, 'Longitude must be between -180 and 180')
    .max(180, 'Longitude must be between -180 and 180'),
  location_instructions: z
    .string()
    .trim()
    .max(500, 'Location instructions must be at most 500 characters')
    .nullable()
    .optional(),
})

// Shared by create and update. Every field is described once so both
// endpoints accept exactly the same values.
const activityFields = {
  category_id: z.uuid('Choose a valid category'),
  title: z.string().trim().min(3, 'Title is too short').max(150, 'Title is too long'),
  description: z
    .string()
    .trim()
    .min(10, 'Description is too short')
    .max(2000, 'Description is too long'),
  activity_image: z.url('Activity image must be a valid URL').nullable().optional(),
  city: z.string().trim().min(2, 'City is too short').max(100, 'City is too long'),
  start_time: z.iso.datetime({ offset: true, error: 'Start time must include a date, time and offset' }),
  end_time: z.iso
    .datetime({ offset: true, error: 'End time must include a date, time and offset' })
    .nullable()
    .optional(),
  timezone: z
    .string()
    .trim()
    .refine(isValidTimeZone, 'Choose a valid timezone')
    .optional(),
  max_participants: z.coerce
    .number('Max participants must be a number')
    .int('Max participants must be a whole number')
    .min(1, 'Choose at least 1 participant')
    .max(200, 'Choose at most 200 participants'),
  joining_method: z.enum(JOINING_METHODS, 'Choose a valid joining method'),
}

function hasValidTimeRange(value) {
  if (!value.start_time || !value.end_time) {
    return true
  }
  return new Date(value.end_time) > new Date(value.start_time)
}

export const createActivitySchema = z
  .object({
    ...activityFields,
    status: z.enum(EDITABLE_STATUSES, 'Choose draft or published').optional(),
    location: locationSchema,
  })
  .refine(hasValidTimeRange, {
    message: 'End time must be after the start time',
    path: ['end_time'],
  })

export const updateActivitySchema = z
  .object({
    category_id: activityFields.category_id.optional(),
    title: activityFields.title.optional(),
    description: activityFields.description.optional(),
    activity_image: activityFields.activity_image,
    city: activityFields.city.optional(),
    start_time: activityFields.start_time.optional(),
    end_time: activityFields.end_time,
    timezone: activityFields.timezone,
    max_participants: activityFields.max_participants.optional(),
    joining_method: activityFields.joining_method.optional(),
    status: z.enum(EDITABLE_STATUSES, 'Choose draft or published').optional(),
    location: locationSchema.optional(),
  })
  .refine((value) => Object.keys(value).length > 0, 'Provide at least one field to update')
  .refine(hasValidTimeRange, {
    message: 'End time must be after the start time',
    path: ['end_time'],
  })

export const discoveryQuerySchema = z.object({
  city: z.string().trim().min(1, 'City is too short').max(100, 'City is too long').optional(),
  category_id: z.uuid('Choose a valid category').optional(),
  date: z.iso.date('Use a date like 2026-12-31').optional(),
  search: z.string().trim().min(1, 'Search is too short').max(100, 'Search is too long').optional(),
  available_only: z.enum(['true', 'false'], 'Use true or false').optional(),
  cursor: z.string().max(200, 'Cursor is too long').optional(),
  limit: z.coerce
    .number('Limit must be a number')
    .int('Limit must be a whole number')
    .min(1, 'Limit must be at least 1')
    .max(50, 'Limit must be at most 50')
    .default(20),
})
