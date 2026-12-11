import { Router } from 'express'
import * as publicController from '../controllers/public.controller.js'

export const publicRouter = Router()

publicRouter.get('/stats', publicController.getStats)
