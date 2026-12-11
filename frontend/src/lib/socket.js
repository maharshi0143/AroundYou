import { io } from 'socket.io-client'
import { env } from '../config/env.js'
import { useAuthStore } from '../stores/auth.store.js'

let socket = null

export function getSocket() {
  const token = useAuthStore.getState().accessToken
  if (!token) return null
  if (socket && socket.auth?.token === token) return socket
  if (socket) {
    socket.disconnect()
    socket = null
  }
  socket = io(env.socketUrl || undefined, {
    auth: { token },
    transports: ['websocket', 'polling'],
    withCredentials: true,
    autoConnect: true,
  })
  return socket
}

export function disconnectSocket() {
  if (socket) {
    socket.disconnect()
    socket = null
  }
}
