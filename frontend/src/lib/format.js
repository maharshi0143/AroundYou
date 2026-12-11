export function formatDateTime(value, timeZone) {
  if (!value) return 'Time TBD'
  const date = new Date(value)
  return new Intl.DateTimeFormat('en-IN', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: timeZone || 'Asia/Kolkata',
  }).format(date)
}

export function formatDate(value) {
  if (!value) return ''
  const date = new Date(value)
  return new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium' }).format(date)
}

export function isPast(value) {
  if (!value) return false
  return new Date(value).getTime() < Date.now()
}

export function shortCity(value) {
  return value || 'Your city'
}

export function clampText(value, max = 120) {
  if (!value) return ''
  return value.length > max ? `${value.slice(0, max).trim()}…` : value
}
