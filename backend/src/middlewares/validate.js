import { z } from 'zod'
import { AppError } from '../utils/AppError.js'

// Turns a Zod schema into an Express middleware. On success the cleaned
// values replace req.body, so controllers only see validated data.
export function validateBody(schema) {
  return (req, res, next) => {
    const result = schema.safeParse(req.body ?? {})

    if (!result.success) {
      const details = result.error.issues.map((issue) => ({
        field: issue.path.join('.') || 'body',
        message: issue.message,
      }))

      return next(new AppError(400, 'validation_error', 'Some fields are invalid', details))
    }

    req.body = result.data
    next()
  }
}

// Validates query string filters. The cleaned values are stored on
// req.validatedQuery because Express owns req.query.
export function validateQuery(schema) {
  return (req, res, next) => {
    const result = schema.safeParse(req.query)

    if (!result.success) {
      const details = result.error.issues.map((issue) => ({
        field: issue.path.join('.') || 'query',
        message: issue.message,
      }))

      return next(new AppError(400, 'validation_error', 'Some filters are invalid', details))
    }

    req.validatedQuery = result.data
    next()
  }
}

// Validates route parameters such as /users/:id.
export function validateParams(schema) {
  return (req, res, next) => {
    const result = schema.safeParse(req.params)

    if (!result.success) {
      const details = result.error.issues.map((issue) => ({
        field: issue.path.join('.') || 'param',
        message: issue.message,
      }))

      return next(new AppError(400, 'validation_error', 'This address is not valid', details))
    }

    req.params = result.data
    next()
  }
}

export { z }
