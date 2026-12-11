// The realtime server registers itself here so normal request handlers
// (leave, remove, cancel, REST delete) can notify connected sockets without
// importing Socket.IO everywhere.
let io = null

export function setSocketServer(server) {
  io = server
}

export function activityRoom(activityId) {
  return `activity:${activityId}`
}

export function evictUserFromActivity(activityId, userId, reason = 'removed') {
  if (!io) return

  const room = activityRoom(activityId)

  for (const socket of io.sockets.sockets.values()) {
    if (socket.data.user?.id === userId && socket.rooms.has(room)) {
      socket.emit('chat:evicted', { activity_id: activityId, reason })
      socket.leave(room)
    }
  }
}

export function closeActivityChat(activityId, reason) {
  if (!io) return

  const room = activityRoom(activityId)
  io.to(room).emit('chat:closed', { activity_id: activityId, reason })
  io.in(room).socketsLeave(room)
}

export function broadcastMessage(activityId, message) {
  if (!io) return
  io.to(activityRoom(activityId)).emit('message:new', message)
}

export function broadcastMessageDeleted(activityId, messageId) {
  if (!io) return
  io.to(activityRoom(activityId)).emit('message:deleted', {
    activity_id: activityId,
    message_id: messageId,
  })
}
