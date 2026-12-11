// Load Sentry before anything else so it can capture early errors.
import './instrument.js'
import { createServer } from 'node:http'
import { config } from './config/environment.js'

const { app } = await import('./app.js')
const { pool } = await import('./config/database.js')
const { createSocketServer } = await import('./realtime/socket.js')

const server = createServer(app)
createSocketServer(server)

server.listen(config.port, () => {
  console.log(`Around You API listening on http://localhost:${config.port} (${config.nodeEnv})`)
})

async function shutdown(signal) {
  console.log(`${signal} received. Shutting down.`)
  server.close(async () => {
    await pool.end()
    process.exit(0)
  })
}

process.on('SIGINT', () => shutdown('SIGINT'))
process.on('SIGTERM', () => shutdown('SIGTERM'))
