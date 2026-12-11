import { AppError } from '../utils/AppError.js'
import { isAdmin } from '../services/safety.service.js'

export async function requireAdmin(req, res, next) {
  if (!req.user) {
    return next(new AppError(401, 'unauthorized', 'Please log in.'))
  }

  const allowed = await isAdmin(req.user.id)

  if (!allowed) {
    return next(new AppError(403, 'forbidden', 'You do not have access to this.'))
  }

  next()
}
