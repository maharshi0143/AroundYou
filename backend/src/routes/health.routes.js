import { Router } from 'express'
import { checkDatabase } from '../config/database.js'

export const healthRouter = Router()

healthRouter.get('/', async (req, res) => {
  try {
    await checkDatabase()
    res.json({ success: true, data: { status: 'ok', database: 'up' } })
  } catch {
    res.status(503).json({
      success: false,
      error: { code: 'database_unavailable', message: 'Database is not reachable' },
    })
  }
})
