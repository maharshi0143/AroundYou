import { z } from 'zod'

export const GENDERS = ['male', 'female', 'non_binary', 'prefer_not_to_say', 'other']

// Emails are stored lowercase, so normalise before validating.
const email = z.preprocess(
  (value) => (typeof value === 'string' ? value.trim().toLowerCase() : value),
  z.email('Enter a valid email address'),
)

const password = z
  .string('Enter a password')
  .min(8, 'Password must be at least 8 characters')
  .max(72, 'Password must be at most 72 characters')

export function isRealDate(value) {
  const date = new Date(`${value}T00:00:00Z`)
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value)
}

const dateOfBirth = z
  .string('Enter your date of birth')
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Date of birth must use the format YYYY-MM-DD')
  .refine(isRealDate, 'Enter a real date of birth')

export const registerSchema = z.object({
  email,
  password,
  full_name: z.string('Enter your full name').trim().min(2, 'Full name is too short').max(100, 'Full name is too long'),
  date_of_birth: dateOfBirth,
  gender: z.enum(GENDERS, 'Choose a valid gender option'),
  city: z.string('Enter your city').trim().min(2, 'City is too short').max(100, 'City is too long'),
})

export const loginSchema = z.object({
  email,
  password: z.string('Enter your password').min(1, 'Enter your password'),
})

export const verifyEmailSchema = z.object({
  token: z.string('Verification token is required').min(10, 'This verification link is not valid'),
})

export const forgotPasswordSchema = z.object({ email })

export const resetPasswordSchema = z.object({
  token: z.string('Reset token is required').min(10, 'This reset link is not valid'),
  password,
})

const currentPassword = z.string('Enter your current password').min(1, 'Enter your current password')

export const changePasswordSchema = z.object({
  current_password: currentPassword,
  new_password: password,
})

export const changeEmailSchema = z.object({
  new_email: email,
  password: currentPassword,
})

export const deleteAccountSchema = z.object({
  password: currentPassword,
})
