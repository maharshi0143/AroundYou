import { Router } from 'express'
import { healthRouter } from './health.routes.js'
import { authRouter } from './auth.routes.js'
import { userRouter } from './user.routes.js'
import { activityRouter } from './activity.routes.js'
import { categoryRouter } from './category.routes.js'
import { reportRouter } from './report.routes.js'
import { adminRouter } from './admin.routes.js'
import { publicRouter } from './public.routes.js'

export const apiRouter = Router()

apiRouter.use('/health', healthRouter)
apiRouter.use('/public', publicRouter)
apiRouter.use('/auth', authRouter)
apiRouter.use('/users', userRouter)
apiRouter.use('/activities', activityRouter)
apiRouter.use('/categories', categoryRouter)
apiRouter.use('/reports', reportRouter)
apiRouter.use('/admin', adminRouter)
