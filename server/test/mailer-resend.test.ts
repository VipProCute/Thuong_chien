import { afterEach, describe, expect, it, vi } from 'vitest'
import { mailerFromEnv, resendMailer } from '../src/mailer-resend.ts'

afterEach(() => vi.restoreAllMocks())

describe('resend mailer', () => {
  it('sends the message through Resend', async () => {
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(new Response(null, { status: 202 }))
    await resendMailer({ apiKey: 'secret', from: 'sender@example.com', fetchImpl })
      .send('user@example.com', 'Subject', 'Message')
    expect(fetchImpl).toHaveBeenCalledOnce()
    const [url, options] = fetchImpl.mock.calls[0]!
    expect(url).toBe('https://api.resend.com/emails')
    expect(options).toMatchObject({
      method: 'POST',
      headers: { Authorization: 'Bearer secret', 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: 'sender@example.com', to: ['user@example.com'], subject: 'Subject', text: 'Message' }),
      signal: expect.any(AbortSignal),
    })
  })

  it.each(['response', 'network'])('hides secrets on %s failure', async (failure) => {
    const fetchImpl = vi.fn<typeof fetch>()
    if (failure === 'response') fetchImpl.mockResolvedValue(new Response('secret body', { status: 500 }))
    else fetchImpl.mockRejectedValue(new Error('secret body'))
    await expect(resendMailer({ apiKey: 'secret', from: 'sender', fetchImpl })
      .send('user@example.com', 'Subject', 'body')).rejects.toThrow(/^MAIL_FAILED$/)
  })

  it('aborts a timed-out request', async () => {
    let signal: AbortSignal | null | undefined
    const fetchImpl = vi.fn<typeof fetch>((_url, options) => new Promise((_resolve, reject) => {
      signal = options?.signal
      signal?.addEventListener('abort', () => reject(signal?.reason))
    }))
    const send = resendMailer({ apiKey: 'secret', from: 'sender', fetchImpl, timeoutMs: 5 })
      .send('user@example.com', 'Subject', 'body')
    await expect(send).rejects.toThrow(/^MAIL_FAILED$/)
    expect(signal?.aborted).toBe(true)
  })
})

describe('mailerFromEnv', () => {
  it('uses Resend when the key and sender are configured', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(null, { status: 200 }))
    await mailerFromEnv({ RESEND_API_KEY: 'key', MAIL_FROM: 'sender' }).send('to', 'subject', 'text')
    expect(fetchMock).toHaveBeenCalledOnce()
  })

  it('logs only the masked recipient and link in development', async () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => {})
    await mailerFromEnv({ NODE_ENV: 'development' }).send('user@example.com', 'subject', 'Private text\nhttps://example.com/login?token=abc\nMore private text')
    expect(log).toHaveBeenCalledExactlyOnceWith('login link for ***@example.com: https://example.com/login?token=abc')
  })

  it.each([{}, { RESEND_API_KEY: 'key' }, { MAIL_FROM: 'sender' }])('rejects incomplete production configuration', (env) => {
    expect(() => mailerFromEnv({ NODE_ENV: 'production', ...env })).toThrow('MAIL_NOT_CONFIGURED')
  })
})
