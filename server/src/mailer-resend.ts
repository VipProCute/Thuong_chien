import type { Mailer } from './auth.ts'

export function resendMailer({
  apiKey, from, fetchImpl = fetch, timeoutMs = 10_000,
}: { apiKey: string; from: string; fetchImpl?: typeof fetch; timeoutMs?: number }): Mailer {
  return {
    async send(to, subject, text) {
      try {
        const response = await fetchImpl('https://api.resend.com/emails', {
          method: 'POST',
          headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ from, to: [to], subject, text }),
          signal: AbortSignal.timeout(timeoutMs),
        })
        if (!response.ok) throw new Error('MAIL_FAILED')
      } catch {
        throw new Error('MAIL_FAILED')
      }
    },
  }
}

export function mailerFromEnv(env: NodeJS.ProcessEnv = process.env): Mailer {
  if (env.RESEND_API_KEY && env.MAIL_FROM) {
    return resendMailer({ apiKey: env.RESEND_API_KEY, from: env.MAIL_FROM })
  }
  if (env.NODE_ENV === 'production') throw new Error('MAIL_NOT_CONFIGURED')
  return {
    async send(to, _subject, text) {
      const domain = to.split('@')[1]
      const link = text.match(/https?:\/\/[^\s]+/)?.[0] ?? ''
      console.log(`login link for ${domain ? `***@${domain}` : '***'}: ${link}`)
    },
  }
}
