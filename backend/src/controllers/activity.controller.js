import * as activityService from '../services/activity.service.js'

export async function create(req, res) {
  const result = await activityService.createActivity(req.user.id, req.body)
  res.status(201).json({ success: true, data: result })
}

export async function list(req, res) {
  const result = await activityService.listActivities(req.validatedQuery)
  res.json({ success: true, data: result })
}

export async function listMine(req, res) {
  const result = await activityService.listMyActivities(req.user.id)
  res.json({ success: true, data: result })
}

export async function getOne(req, res) {
  const result = await activityService.getActivity(req.params.id, req.user)
  res.json({ success: true, data: result })
}

export async function update(req, res) {
  const result = await activityService.updateActivity(req.user.id, req.params.id, req.body)
  res.json({ success: true, data: result })
}

export async function cancel(req, res) {
  const result = await activityService.cancelActivity(req.user.id, req.params.id)
  res.json({ success: true, data: result })
}

export async function complete(req, res) {
  const result = await activityService.completeActivity(req.user.id, req.params.id)
  res.json({ success: true, data: result })
}

export async function remove(req, res) {
  const result = await activityService.deleteActivity(req.user.id, req.params.id)
  res.json({ success: true, data: result })
}

export async function getLocation(req, res) {
  const result = await activityService.getExactLocation(req.user.id, req.params.id)
  res.json({ success: true, data: result })
}
