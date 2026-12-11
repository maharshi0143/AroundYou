import * as publicService from '../services/public.service.js'

export async function getStats(req, res) {
  const stats = await publicService.getPublicStats()
  res.json({ success: true, data: stats })
}
