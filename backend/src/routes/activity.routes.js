import { Router } from 'express'
import * as activityController from '../controllers/activity.controller.js'
import * as participationController from '../controllers/participation.controller.js'
import * as chatController from '../controllers/chat.controller.js'
import {
  authenticate,
  optionalAuthenticate,
  requireVerifiedEmail,
} from '../middlewares/authenticate.js'
import { verifyTurnstile } from '../middlewares/turnstile.js'
import { createActivityLimiter } from '../middlewares/rateLimiter.js'
import { validateBody, validateParams, validateQuery, z } from '../middlewares/validate.js'
import {
  createActivitySchema,
  discoveryQuerySchema,
  updateActivitySchema,
} from '../validators/activity.validator.js'
import { messageHistoryQuerySchema } from '../validators/chat.validator.js'

export const activityRouter = Router()

const idParamsSchema = z.object({
  id: z.uuid('Activity id is not valid'),
})

const memberParamsSchema = z.object({
  id: z.uuid('Activity id is not valid'),
  userId: z.uuid('User id is not valid'),
})

const messageParamsSchema = z.object({
  id: z.uuid('Activity id is not valid'),
  messageId: z.uuid('Message id is not valid'),
})

// /mine is declared before /:id so "mine" is never treated as an id.
activityRouter.get('/', validateQuery(discoveryQuerySchema), activityController.list)

activityRouter.get('/mine', authenticate, activityController.listMine)

activityRouter.post(
  '/',
  authenticate,
  requireVerifiedEmail,
  createActivityLimiter,
  verifyTurnstile,
  validateBody(createActivitySchema),
  activityController.create,
)

activityRouter.get(
  '/:id',
  optionalAuthenticate,
  validateParams(idParamsSchema),
  activityController.getOne,
)

activityRouter.patch(
  '/:id',
  authenticate,
  validateParams(idParamsSchema),
  validateBody(updateActivitySchema),
  activityController.update,
)

activityRouter.post(
  '/:id/cancel',
  authenticate,
  validateParams(idParamsSchema),
  activityController.cancel,
)

activityRouter.post(
  '/:id/complete',
  authenticate,
  validateParams(idParamsSchema),
  activityController.complete,
)

activityRouter.delete(
  '/:id',
  authenticate,
  validateParams(idParamsSchema),
  activityController.remove,
)

activityRouter.get(
  '/:id/location',
  authenticate,
  validateParams(idParamsSchema),
  activityController.getLocation,
)

activityRouter.post(
  '/:id/join',
  authenticate,
  requireVerifiedEmail,
  validateParams(idParamsSchema),
  participationController.join,
)

activityRouter.post(
  '/:id/leave',
  authenticate,
  validateParams(idParamsSchema),
  participationController.leave,
)

activityRouter.get(
  '/:id/participation/me',
  authenticate,
  validateParams(idParamsSchema),
  participationController.getMine,
)

activityRouter.get(
  '/:id/participants',
  authenticate,
  validateParams(idParamsSchema),
  participationController.listParticipants,
)

activityRouter.get(
  '/:id/requests',
  authenticate,
  validateParams(idParamsSchema),
  participationController.listRequests,
)

activityRouter.post(
  '/:id/requests/:userId/approve',
  authenticate,
  validateParams(memberParamsSchema),
  participationController.approve,
)

activityRouter.post(
  '/:id/requests/:userId/reject',
  authenticate,
  validateParams(memberParamsSchema),
  participationController.reject,
)

activityRouter.delete(
  '/:id/participants/:userId',
  authenticate,
  validateParams(memberParamsSchema),
  participationController.remove,
)

activityRouter.get(
  '/:id/messages',
  authenticate,
  validateParams(idParamsSchema),
  validateQuery(messageHistoryQuerySchema),
  chatController.history,
)

activityRouter.delete(
  '/:id/messages/:messageId',
  authenticate,
  validateParams(messageParamsSchema),
  chatController.remove,
)
