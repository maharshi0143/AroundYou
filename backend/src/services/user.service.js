import { AppError } from '../utils/AppError.js'
import { withTransaction } from '../config/database.js'
import { toUserResponse } from './auth.service.js'
import * as users from '../repositories/user.repository.js'
import * as profiles from '../repositories/profile.repository.js'

export async function getMe(userId) {
  const user = await users.findUserById(userId)
  const profile = await profiles.findProfileByUserId(userId)
  const interests = await profiles.findInterests(userId)

  return { user: toUserResponse(user), profile, interests }
}

// Shared by the account owner and by other users. Never includes email or
// date of birth.
export async function getPublicProfile(userId) {
  const user = await users.findUserById(userId)

  if (!user || user.account_status === 'deleted') {
    throw new AppError(404, 'not_found', 'User not found.')
  }

  const profile = await profiles.findProfileByUserId(userId)

  if (!profile) {
    throw new AppError(404, 'not_found', 'User not found.')
  }

  const interests = await profiles.findInterests(userId)

  return {
    id: user.id,
    full_name: profile.full_name,
    gender: profile.gender,
    city: profile.city,
    bio: profile.bio,
    profile_image: profile.profile_image,
    interests,
    member_since: user.created_at,
  }
}

export async function updateProfile(userId, input) {
  const { interests, ...profileChanges } = input

  return withTransaction(async (client) => {
    if (Object.keys(profileChanges).length > 0) {
      await profiles.updateProfile(userId, profileChanges, client)
    }

    if (interests) {
      const uniqueInterests = [...new Set(interests)]
      const existingIds = await profiles.findExistingCategoryIds(uniqueInterests, client)

      if (existingIds.length !== uniqueInterests.length) {
        throw new AppError(400, 'invalid_interest', 'One or more selected interests do not exist.')
      }

      await profiles.replaceInterests(userId, uniqueInterests, client)
    }

    const profile = await profiles.findProfileByUserId(userId, client)
    const updatedInterests = await profiles.findInterests(userId, client)

    return { profile, interests: updatedInterests }
  })
}
