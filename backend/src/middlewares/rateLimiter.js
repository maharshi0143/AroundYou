import rateLimit from 'express-rate-limit'
import { config } from '../config/environment.js'

const HOUR = 60 * 60 * 1000

function createRateLimiter({ windowMs, max }) {
  // Tests check behavior, not limiter timing.
  if (config.isTest) {
    return (req, res, next) => next()
  }

  return rateLimit({
    windowMs,
    max,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    handler: (req, res) => {
      res.status(429).json({
        success: false,
        error: {
          code: 'rate_limited',
          message: 'Too many attempts. Please wait a while and try again.',
        },
      })
    },
  })
}

export const loginLimiter = createRateLimiter({ windowMs: 15 * 60 * 1000, max: 10 })
export const registerLimiter = createRateLimiter({ windowMs: HOUR, max: 5 })
export const emailLimiter = createRateLimiter({ windowMs: HOUR, max: 10 })
export const refreshLimiter = createRateLimiter({ windowMs: 15 * 60 * 1000, max: 60 })
export const reportLimiter = createRateLimiter({ windowMs: 60 * 60 * 1000, max: 20 })
export const createActivityLimiter = createRateLimiter({ windowMs: 60 * 60 * 1000, max: 20 })
