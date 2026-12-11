import * as participationService from '../services/participation.service.js'

export async function join(req, res) {
  const result = await participationService.joinActivity(req.user.id, req.params.id)
  res.status(201).json({ success: true, data: result })
}

export async function leave(req, res) {
  const result = await participationService.leaveActivity(req.user.id, req.params.id)
  res.json({ success: true, data: result })
}

export async function listParticipants(req, res) {
  const result = await participationService.listParticipants(req.user.id, req.params.id)
  res.json({ success: true, data: result })
}

export async function listRequests(req, res) {
  const result = await participationService.listRequests(req.user.id, req.params.id)
  res.json({ success: true, data: result })
}

export async function approve(req, res) {
  const result = await participationService.approveRequest(
    req.user.id,
    req.params.id,
    req.params.userId,
  )
  res.json({ success: true, data: result })
}

export async function reject(req, res) {
  const result = await participationService.rejectRequest(
    req.user.id,
    req.params.id,
    req.params.userId,
  )
  res.json({ success: true, data: result })
}

export async function remove(req, res) {
  const result = await participationService.removeParticipant(
    req.user.id,
    req.params.id,
    req.params.userId,
  )
  res.json({ success: true, data: result })
}

export async function getMine(req, res) {
  const result = await participationService.getMyParticipation(req.user.id, req.params.id)
  res.json({ success: true, data: result })
}
