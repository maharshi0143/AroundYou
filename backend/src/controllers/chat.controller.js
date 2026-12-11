import * as chatService from '../services/chat.service.js'

export async function history(req, res) {
  const result = await chatService.getHistory(req.user.id, req.params.id, req.validatedQuery)
  res.json({ success: true, data: result })
}

export async function remove(req, res) {
  const result = await chatService.deleteMessage(
    req.user.id,
    req.params.id,
    req.params.messageId,
  )
  res.json({ success: true, data: result })
}
