import * as authService from '../services/auth.service.js'
import { REFRESH_COOKIE, setRefreshCookie, clearRefreshCookie } from '../utils/cookies.js'

export async function register(req, res) {
  const result = await authService.register(req.body)
  res.status(201).json({ success: true, data: result })
}

export async function verifyEmail(req, res) {
  const result = await authService.verifyEmail(req.body.token)
  res.json({ success: true, data: result })
}

export async function resendVerification(req, res) {
  const result = await authService.resendVerification(req.user)
  res.json({ success: true, data: result })
}

export async function login(req, res) {
  const result = await authService.login(req.body)

  setRefreshCookie(res, result.refreshToken)

  res.json({
    success: true,
    data: {
      user: result.user,
      profile: result.profile,
      access_token: result.accessToken,
    },
  })
}

export async function refresh(req, res) {
  const result = await authService.refresh(req.cookies[REFRESH_COOKIE])

  setRefreshCookie(res, result.refreshToken)

  res.json({
    success: true,
    data: {
      user: result.user,
      access_token: result.accessToken,
    },
  })
}

export async function logout(req, res) {
  const result = await authService.logout(req.cookies[REFRESH_COOKIE])

  clearRefreshCookie(res)

  res.json({ success: true, data: result })
}

export async function logoutAll(req, res) {
  const result = await authService.logoutAll(req.user.id)

  clearRefreshCookie(res)

  res.json({ success: true, data: result })
}

export async function changePassword(req, res) {
  const result = await authService.changePassword(req.user.id, req.body)

  clearRefreshCookie(res)

  res.json({ success: true, data: result })
}

export async function changeEmail(req, res) {
  const result = await authService.changeEmail(req.user.id, req.body)

  clearRefreshCookie(res)

  res.json({ success: true, data: result })
}

export async function deleteAccount(req, res) {
  const result = await authService.deleteAccount(req.user.id, req.body)

  clearRefreshCookie(res)

  res.json({ success: true, data: result })
}

export async function forgotPassword(req, res) {
  const result = await authService.forgotPassword(req.body.email)
  res.json({ success: true, data: result })
}

export async function resetPassword(req, res) {
  const result = await authService.resetPassword(req.body)
  res.json({ success: true, data: result })
}
