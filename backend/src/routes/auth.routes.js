import { Router } from 'express'
import * as authController from '../controllers/auth.controller.js'
import { authenticate } from '../middlewares/authenticate.js'
import { verifyTurnstile } from '../middlewares/turnstile.js'
import {
  loginLimiter,
  registerLimiter,
  emailLimiter,
  refreshLimiter,
} from '../middlewares/rateLimiter.js'
import { validateBody } from '../middlewares/validate.js'
import {
  registerSchema,
  loginSchema,
  verifyEmailSchema,
  forgotPasswordSchema,
  resetPasswordSchema,
  changePasswordSchema,
  changeEmailSchema,
  deleteAccountSchema,
} from '../validators/auth.validator.js'

export const authRouter = Router()

authRouter.post(
  '/register',
  registerLimiter,
  verifyTurnstile,
  validateBody(registerSchema),
  authController.register,
)

authRouter.post(
  '/verify-email',
  emailLimiter,
  validateBody(verifyEmailSchema),
  authController.verifyEmail,
)

authRouter.post('/resend-verification', authenticate, emailLimiter, authController.resendVerification)

authRouter.post('/login', loginLimiter, validateBody(loginSchema), authController.login)

authRouter.post('/refresh', refreshLimiter, authController.refresh)

authRouter.post('/logout', authController.logout)

authRouter.post('/logout-all', authenticate, authController.logoutAll)

authRouter.post(
  '/forgot-password',
  emailLimiter,
  verifyTurnstile,
  validateBody(forgotPasswordSchema),
  authController.forgotPassword,
)

authRouter.post(
  '/reset-password',
  emailLimiter,
  validateBody(resetPasswordSchema),
  authController.resetPassword,
)

authRouter.post(
  '/change-password',
  authenticate,
  loginLimiter,
  validateBody(changePasswordSchema),
  authController.changePassword,
)

authRouter.post(
  '/change-email',
  authenticate,
  emailLimiter,
  validateBody(changeEmailSchema),
  authController.changeEmail,
)

authRouter.delete(
  '/account',
  authenticate,
  loginLimiter,
  validateBody(deleteAccountSchema),
  authController.deleteAccount,
)
