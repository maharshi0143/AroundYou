export function unwrap(response) {
  return response?.data?.data
}

export function normalizeError(error) {
  const status = error?.response?.status || 0
  const payload = error?.response?.data?.error
  const details = Array.isArray(payload?.details) ? payload.details : []
  const fields = {}
  for (const detail of details) {
    if (detail?.field && !fields[detail.field]) fields[detail.field] = detail.message
  }
  return {
    status,
    code: payload?.code || 'network_error',
    message: payload?.message || error?.message || 'Something went wrong. Please try again.',
    fields,
  }
}
