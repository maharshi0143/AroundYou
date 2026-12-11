import * as safetyService from '../services/safety.service.js'

export async function createReport(req, res) {
  const result = await safetyService.createReport(req.user.id, req.body)
  res.status(201).json({ success: true, data: result })
}

export async function listReports(req, res) {
  const result = await safetyService.listReports(req.validatedQuery)
  res.json({ success: true, data: result })
}

export async function updateReportStatus(req, res) {
  const result = await safetyService.updateReportStatus(
    req.user.id,
    req.params.id,
    req.body.status,
  )
  res.json({ success: true, data: result })
}

export async function blockUser(req, res) {
  const result = await safetyService.blockUser(req.user.id, req.params.id)
  res.status(201).json({ success: true, data: result })
}

export async function unblockUser(req, res) {
  const result = await safetyService.unblockUser(req.user.id, req.params.id)
  res.json({ success: true, data: result })
}

export async function changeUserStatus(req, res) {
  const result = await safetyService.changeUserStatus(req.user.id, req.params.id, req.body)
  res.json({ success: true, data: result })
}

export async function takeDownActivity(req, res) {
  const result = await safetyService.takeDownActivity(req.user.id, req.params.id, req.body)
  res.json({ success: true, data: result })
}

export async function takeDownMessage(req, res) {
  const result = await safetyService.takeDownMessage(req.user.id, req.params.id, req.body)
  res.json({ success: true, data: result })
}
