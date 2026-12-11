import 'dotenv/config'

function required(name) {
  const value = process.env[name]
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`)
  }
  return value
}

// Tests must never run against the development database.
function requiredTestDatabaseUrl() {
  const value = process.env.TEST_DATABASE_URL
  if (!value) {
    throw new Error(
      'TEST_DATABASE_URL is required for tests. Point it at a dedicated test ' +
        'database (never the development database).',
    )
  }
  return value
}

function readBoolean(value) {
  return String(value).toLowerCase() === 'true'
}

const nodeEnv = process.env.NODE_ENV || 'development'
const isTest = nodeEnv === 'test'
const isProduction = nodeEnv === 'production'

const turnstileEnabled = readBoolean(process.env.TURNSTILE_ENABLED) && !isTest
const turnstileSecretKey = process.env.TURNSTILE_SECRET_KEY || ''

if (turnstileEnabled && !turnstileSecretKey) {
  throw new Error('TURNSTILE_SECRET_KEY is required when TURNSTILE_ENABLED=true')
}

const emailProvider = process.env.EMAIL_PROVIDER || 'resend'
if (!['resend', 'brevo'].includes(emailProvider)) {
  throw new Error('EMAIL_PROVIDER must be "resend" or "brevo"')
}

if (isProduction && !process.env.EMAIL_API_KEY) {
  throw new Error('EMAIL_API_KEY is required in production')
}

if (isProduction && !process.env.JWT_ACCESS_SECRET) {
  throw new Error('JWT_ACCESS_SECRET is required in production')
}

function parseCorsOrigins(value) {
  const raw = value || 'http://localhost:5173'
  const origins = raw
    .split(',')
    .map((s) => s.trim().replace(/\/+$/, ''))
    .filter(Boolean)
  return origins.length === 1 ? origins[0] : origins
}

export const config = {
  nodeEnv,
  isTest,
  isProduction,
  port: Number(process.env.PORT) || 4000,
  trustProxy: readBoolean(process.env.TRUST_PROXY),
  databaseUrl: isTest ? requiredTestDatabaseUrl() : required('DATABASE_URL'),
  // Supports a single origin or a comma-separated list (useful for Vercel previews).
  corsOrigin: parseCorsOrigins(process.env.CORS_ORIGIN),

  // Used to build links inside emails.
  appUrl: (process.env.APP_URL || 'http://localhost:5173').replace(/\/+$/, ''),

  jwtAccessSecret: required('JWT_ACCESS_SECRET'),
  accessTokenMinutes: 15,
  refreshTokenDays: 30,

  // bcrypt is deliberately slow. Tests use fewer rounds to stay fast.
  bcryptRounds: Number(process.env.BCRYPT_ROUNDS) || (isTest ? 4 : 12),

  email: {
    provider: emailProvider,
    apiKey: process.env.EMAIL_API_KEY || '',
    from: process.env.EMAIL_FROM || 'Around You <no-reply@aroundyou.local>',
  },

  // Cloudflare Turnstile is checked on the server. It stays off in local dev
  // and tests unless you turn it on and provide a secret key.
  turnstile: {
    enabled: turnstileEnabled,
    secretKey: turnstileSecretKey,
    verifyUrl:
      process.env.TURNSTILE_VERIFY_URL ||
      'https://challenges.cloudflare.com/turnstile/v0/siteverify',
  },

  sentry: {
    dsn: process.env.SENTRY_DSN || '',
  },
}
