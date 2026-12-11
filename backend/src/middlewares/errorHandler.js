import { AppError } from '../utils/AppError.js'

// Sentry is attached as an error middleware in src/app.js, so unexpected
// errors are reported there. This handler only builds the JSON response.
export function errorHandler(error, req, res, next) {
  if (res.headersSent) {
    return next(error)
  }

  if (error instanceof AppError) {
    return res.status(error.statusCode).json({
      success: false,
      error: {
        code: error.code,
        message: error.message,
        ...(error.details ? { details: error.details } : {}),
      },
    })
  }

  if (error.type === 'entity.parse.failed') {
    return res.status(400).json({
      success: false,
      error: { code: 'invalid_json', message: 'Request body must be valid JSON' },
    })
  }

  if (error.type === 'entity.too.large') {
    return res.status(413).json({
      success: false,
      error: { code: 'body_too_large', message: 'Request body is too large' },
    })
  }

  console.error('Unexpected error:', error)

  return res.status(500).json({
    success: false,
    error: { code: 'internal_error', message: 'Something went wrong. Please try again.' },
  })
}
