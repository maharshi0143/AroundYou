import { Router } from 'express'
import * as safetyController from '../controllers/safety.controller.js'
import { authenticate } from '../middlewares/authenticate.js'
import { reportLimiter } from '../middlewares/rateLimiter.js'
import { validateBody } from '../middlewares/validate.js'
import { createReportSchema } from '../validators/safety.validator.js'

export const reportRouter = Router()

reportRouter.post(
  '/',
  authenticate,
  reportLimiter,
  validateBody(createReportSchema),
  safetyController.createReport,
)
