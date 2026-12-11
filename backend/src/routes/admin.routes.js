import { Router } from 'express'
import * as safetyController from '../controllers/safety.controller.js'
import { authenticate } from '../middlewares/authenticate.js'
import { requireAdmin } from '../middlewares/requireAdmin.js'
import { validateBody, validateParams, validateQuery, z } from '../middlewares/validate.js'
import {
  reportListQuerySchema,
  reportStatusSchema,
  adminUserStatusSchema,
  moderationReasonSchema,
} from '../validators/safety.validator.js'

export const adminRouter = Router()

const reportIdSchema = z.object({
  id: z.uuid('Report id is not valid'),
})

const userIdSchema = z.object({
  id: z.uuid('User id is not valid'),
})

const activityIdSchema = z.object({
  id: z.uuid('Activity id is not valid'),
})

const messageIdSchema = z.object({
  id: z.uuid('Message id is not valid'),
})

adminRouter.get(
  '/reports',
  authenticate,
  requireAdmin,
  validateQuery(reportListQuerySchema),
  safetyController.listReports,
)

adminRouter.patch(
  '/reports/:id',
  authenticate,
  requireAdmin,
  validateParams(reportIdSchema),
  validateBody(reportStatusSchema),
  safetyController.updateReportStatus,
)

adminRouter.patch(
  '/users/:id/status',
  authenticate,
  requireAdmin,
  validateParams(userIdSchema),
  validateBody(adminUserStatusSchema),
  safetyController.changeUserStatus,
)

adminRouter.post(
  '/activities/:id/take-down',
  authenticate,
  requireAdmin,
  validateParams(activityIdSchema),
  validateBody(moderationReasonSchema),
  safetyController.takeDownActivity,
)

adminRouter.post(
  '/messages/:id/take-down',
  authenticate,
  requireAdmin,
  validateParams(messageIdSchema),
  validateBody(moderationReasonSchema),
  safetyController.takeDownMessage,
)
