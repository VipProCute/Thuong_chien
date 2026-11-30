import { useCallback, useEffect, useState } from 'react'
import { ApiError, getMe, readLoginResult, requestLogin } from '../../api/client.ts'
import LoginScreen, { type LoginScreenProps } from './LoginScreen.tsx'

const initialResult = () => readLoginResult(location.search)

export default function LoginGate() {
  const result = initialResult()
  const [stage, setStage] = useState<LoginScreenProps['stage']>(result === 'expired' || result === 'used' ? 'expired' : result === 'ok' ? 'verifying' : 'start')
  const [email, setEmail] = useState<string>()
  const [resendIn, setResendIn] = useState(0)
  const [busy, setBusy] = useState(result === 'ok')
  const [error, setError] = useState<{ code: string } | undefined>(result === 'invalid' ? { code: 'INVALID_LINK' } : undefined)
  const [signedInEmail, setSignedInEmail] = useState<string>()

  useEffect(() => {
    if (result !== 'ok') return
    let active = true
    getMe().then(me => {
      if (!active) return
      if (me) setSignedInEmail(me.account.email)
      else { setStage('start'); setError({ code: 'INVALID_LINK' }) }
    }).catch(cause => {
      if (active) { setStage('start'); setError({ code: cause instanceof ApiError ? cause.code : 'NETWORK' }) }
    }).finally(() => { if (active) setBusy(false) })
    return () => { active = false }
  }, [result])

  useEffect(() => {
    if (stage !== 'sent' || resendIn <= 0) return
    const timer = window.setInterval(() => setResendIn(seconds => Math.max(0, seconds - 1)), 1000)
    return () => window.clearInterval(timer)
  }, [stage, resendIn > 0])

  const send = useCallback(async (value: string) => {
    if (busy) return
    setBusy(true)
    setError(undefined)
    setEmail(value)
    try {
      await requestLogin(value)
      setStage('sent')
      setResendIn(60)
    } catch (cause) {
      setError({ code: cause instanceof ApiError ? cause.code : 'NETWORK' })
    } finally { setBusy(false) }
  }, [busy])

  const onSend: LoginScreenProps['onSend'] = value => { void send(value) }
  const onResend = () => { if (email) void send(email) }
  const onChangeEmail = () => { setStage('start'); setResendIn(0); setError(undefined) }

  if (signedInEmail) return <main className="tc-page" style={{ width: '100%', maxWidth: 520, minHeight: '100%', justifyContent: 'center' }}>
    <section className="tc-card"><div className="tc-card__body tc-stack"><h1 className="tc-card__title">Đã đăng nhập: {signedInEmail}</h1><nav className="tc-row"><a className="tc-btn tc-btn--primary" href="/">Chơi với máy</a><a className="tc-btn tc-btn--secondary" href="/?pvp=1">Chơi nhiều người</a></nav></div></section>
  </main>

  const tokenError = result === 'expired' ? 'TOKEN_EXPIRED' : result === 'used' ? 'TOKEN_USED' : undefined
  return <div className="tc-stack"><a className="tc-btn tc-btn--ghost" href="/">Về trang chủ</a><LoginScreen stage={stage} email={email} resendIn={resendIn} busy={busy} error={tokenError ? { code: tokenError } : error} onSend={onSend} onResend={onResend} onChangeEmail={onChangeEmail} /></div>
}
