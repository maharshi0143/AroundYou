export const env = {
  apiUrl: import.meta.env.VITE_API_URL || '/api/v1',
  socketUrl: import.meta.env.VITE_SOCKET_URL || '',
  appName: import.meta.env.VITE_APP_NAME || 'Around You',
  turnstileSiteKey: import.meta.env.VITE_TURNSTILE_SITE_KEY || '',
}

export const CITIES = ['Bengaluru', 'Hyderabad', 'Vijayawada', 'Mumbai', 'Chennai']

export const GENDERS = [
  { value: 'male', label: 'Male' },
  { value: 'female', label: 'Female' },
  { value: 'non_binary', label: 'Non-binary' },
  { value: 'prefer_not_to_say', label: 'Prefer not to say' },
  { value: 'other', label: 'Other' },
]

export const JOINING_METHODS = [
  { value: 'instant', label: 'Instant join' },
  { value: 'host_approval', label: 'Host approval' },
]
