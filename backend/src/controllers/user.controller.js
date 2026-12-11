import * as userService from '../services/user.service.js'

export async function getMe(req, res) {
  const result = await userService.getMe(req.user.id)
  res.json({ success: true, data: result })
}

export async function updateMe(req, res) {
  const result = await userService.updateProfile(req.user.id, req.body)
  res.json({ success: true, data: result })
}

export async function getPublicProfile(req, res) {
  const result = await userService.getPublicProfile(req.params.id)
  res.json({ success: true, data: result })
}
