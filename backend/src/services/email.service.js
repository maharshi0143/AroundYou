import { config } from '../config/environment.js'

// When no email API key is configured (local development and tests), emails
// are printed to the console and kept here so tests can read the links.
export const outbox = []

function emailLink(path, token) {
  return `${config.appUrl}${path}?token=${encodeURIComponent(token)}`
}

export async function sendVerificationEmail({ to, token }) {
  const link = emailLink('/verify-email', token)

  return sendEmail({
    to,
    subject: 'Verify your Around You email',
    text: [
      'Welcome to Around You!',
      '',
      'Verify your email address by opening this link:',
      link,
      '',
      'This link expires in 30 minutes.',
      'If you did not create an account, you can ignore this email.',
    ].join('\n'),
  })
}

export async function sendPasswordResetEmail({ to, token }) {
  const link = emailLink('/reset-password', token)

  return sendEmail({
    to,
    subject: 'Reset your Around You password',
    text: [
      'Someone asked to reset the password for your Around You account.',
      '',
      'Reset your password by opening this link:',
      link,
      '',
      'This link expires in 1 hour.',
      'If this was not you, you can ignore this email.',
    ].join('\n'),
  })
}

async function sendEmail({ to, subject, text }) {
  // Tests never send real email. They read the links from the outbox instead.
  if (config.isTest || !config.email.apiKey) {
    if (config.isProduction) {
      throw new Error('EMAIL_API_KEY is not configured')
    }

    console.log(`[email:dev] to=${to} subject="${subject}"`)
    console.log(text)
    outbox.push({ to, subject, text })
    return
  }

  if (config.email.provider === 'brevo') {
    return sendWithBrevo({ to, subject, text })
  }

  return sendWithResend({ to, subject, text })
}

async function sendWithResend({ to, subject, text }) {
  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${config.email.apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from: config.email.from,
      to: [to],
      subject,
      text,
    }),
  })

  const body = await response.json().catch(() => ({}))

  if (!response.ok) {
    throw new Error(`Resend rejected the email (${response.status}): ${JSON.stringify(body)}`)
  }

  return { provider: 'resend', messageId: body.id || null }
}

async function sendWithBrevo({ to, subject, text }) {
  const response = await fetch('https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    headers: {
      'api-key': config.email.apiKey,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      sender: parseSender(config.email.from),
      to: [{ email: to }],
      subject,
      textContent: text,
    }),
  })

  const body = await response.json().catch(() => ({}))

  if (!response.ok) {
    throw new Error(`Brevo rejected the email (${response.status}): ${JSON.stringify(body)}`)
  }

  return { provider: 'brevo', messageId: body.messageId || null }
}

// Accepts either "Name <email@example.com>" or "email@example.com".
function parseSender(value) {
  const match = value.match(/^(.*)<(.+)>$/)

  if (match) {
    return { name: match[1].trim(), email: match[2].trim() }
  }

  return { email: value.trim() }
}
