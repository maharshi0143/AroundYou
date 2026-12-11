// Sentry must start before the rest of the app so it can capture errors from
// the very first request. This file is imported first by src/server.js.
// It only turns on in production and only when SENTRY_DSN is set, so local
// development and tests never send anything.
import * as Sentry from '@sentry/node'
import { config } from './config/environment.js'

export const sentryEnabled = Boolean(config.sentry.dsn) && config.isProduction

if (sentryEnabled) {
  Sentry.init({
    dsn: config.sentry.dsn,
    environment: config.nodeEnv,
    // Do not attach IP addresses, cookies or request bodies automatically.
    sendDefaultPii: false,
  })
}
