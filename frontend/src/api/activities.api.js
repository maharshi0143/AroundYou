import { http } from '../lib/http.js'
import { unwrap } from './contract.js'

export async function listActivities(params = {}) {
  const res = await http.get('/activities', { params })
  return unwrap(res)
}

export async function getActivity(id) {
  const res = await http.get(`/activities/${id}`)
  return unwrap(res)
}

export async function createActivity(payload) {
  const res = await http.post('/activities', payload)
  return unwrap(res)
}

export async function updateActivity(id, payload) {
  const res = await http.patch(`/activities/${id}`, payload)
  return unwrap(res)
}

export async function cancelActivity(id) {
  const res = await http.post(`/activities/${id}/cancel`)
  return unwrap(res)
}

export async function completeActivity(id) {
  const res = await http.post(`/activities/${id}/complete`)
  return unwrap(res)
}

export async function deleteActivity(id) {
  const res = await http.delete(`/activities/${id}`)
  return unwrap(res)
}

export async function getMine() {
  const res = await http.get('/activities/mine')
  return unwrap(res)
}

export async function joinActivity(id) {
  const res = await http.post(`/activities/${id}/join`)
  return unwrap(res)
}

export async function leaveActivity(id) {
  const res = await http.post(`/activities/${id}/leave`)
  return unwrap(res)
}

export async function listParticipants(id) {
  const res = await http.get(`/activities/${id}/participants`)
  return unwrap(res)
}

export async function listRequests(id) {
  const res = await http.get(`/activities/${id}/requests`)
  return unwrap(res)
}

export async function approveRequest(activityId, userId) {
  const res = await http.post(`/activities/${activityId}/requests/${userId}/approve`)
  return unwrap(res)
}

export async function rejectRequest(activityId, userId) {
  const res = await http.post(`/activities/${activityId}/requests/${userId}/reject`)
  return unwrap(res)
}

export async function removeParticipant(activityId, userId) {
  const res = await http.delete(`/activities/${activityId}/participants/${userId}`)
  return unwrap(res)
}

export async function getActivityLocation(id) {
  const res = await http.get(`/activities/${id}/location`)
  return unwrap(res)
}

export async function getMyParticipation(id) {
  const res = await http.get(`/activities/${id}/participation/me`)
  return unwrap(res)
}

export async function listCategories() {
  const res = await http.get('/categories')
  return unwrap(res)
}

export async function getMessages(activityId, params = {}) {
  const res = await http.get(`/activities/${activityId}/messages`, { params })
  return unwrap(res)
}

export async function deleteMessage(activityId, messageId) {
  const res = await http.delete(`/activities/${activityId}/messages/${messageId}`)
  return unwrap(res)
}
