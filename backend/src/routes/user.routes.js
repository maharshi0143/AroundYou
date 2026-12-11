import { Router } from 'express'
import * as userController from '../controllers/user.controller.js'
import * as safetyController from '../controllers/safety.controller.js'
import { authenticate } from '../middlewares/authenticate.js'
import { validateBody, validateParams, z } from '../middlewares/validate.js'
import { updateProfileSchema } from '../validators/profile.validator.js'

export const userRouter = Router()

const idParamsSchema = z.object({
  id: z.uuid('User id is not valid'),
})

// /me is declared before /:id so "me" is never treated as an id.
userRouter.get('/me', authenticate, userController.getMe)

userRouter.patch('/me', authenticate, validateBody(updateProfileSchema), userController.updateMe)

userRouter.get('/:id', validateParams(idParamsSchema), userController.getPublicProfile)

userRouter.post('/:id/block', authenticate, validateParams(idParamsSchema), safetyController.blockUser)

userRouter.delete('/:id/block', authenticate, validateParams(idParamsSchema), safetyController.unblockUser)
