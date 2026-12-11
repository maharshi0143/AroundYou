import express from 'express'
import cors from 'cors'
import helmet from 'helmet'
import cookieParser from 'cookie-parser'
import * as Sentry from '@sentry/node'
import { config } from './config/environment.js'
import { apiRouter } from './routes/index.js'
import { notFound } from './middlewares/notFound.js'
import { errorHandler } from './middlewares/errorHandler.js'

export const app = express()

if (config.trustProxy) {
  // Needed when the app sits behind Cloudflare or another proxy so rate
  // limiting and IP checks use the real client address.
  app.set('trust proxy', 1)
}

app.disable('x-powered-by')
app.use(helmet())
app.use(cors({ origin: config.corsOrigin, credentials: true }))
app.use(express.json({ limit: '100kb' }))
app.use(cookieParser())

app.use('/api/v1', apiRouter)

app.use(notFound)

if (config.sentry.dsn && config.isProduction) {
  Sentry.setupExpressErrorHandler(app)
}

app.use(errorHandler)
