import { z } from 'zod'
import { GENDERS } from './auth.validator.js'

// Every field is optional, but at least one must be provided.
export const updateProfileSchema = z
  .object({
    full_name: z.string().trim().min(2, 'Full name is too short').max(100, 'Full name is too long').optional(),
    gender: z.enum(GENDERS, 'Choose a valid gender option').optional(),
    city: z.string().trim().min(2, 'City is too short').max(100, 'City is too long').optional(),
    bio: z.string().trim().max(500, 'Bio must be at most 500 characters').nullable().optional(),
    profile_image: z.url('Profile image must be a valid URL').nullable().optional(),
    interests: z.array(z.uuid('Interests must be category ids')).max(20, 'Choose at most 20 interests').optional(),
  })
  .refine((value) => Object.keys(value).length > 0, 'Provide at least one field to update')
