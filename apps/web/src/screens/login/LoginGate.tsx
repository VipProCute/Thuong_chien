import { useCallback, useEffect, useLayoutEffect, useState } from 'react'
import { ApiError, confirmLogin, getMe, inspectLogin, readLoginResult, requestLogin } from '../../api/client.ts'
import LoginScreen, { type LoginScreenProps } from './LoginScreen.tsx'

const initialResult = () => readLoginResult(location.search)

export default function LoginGate() {
  const [result] = useState(initialResult)
  const [stage, setStage] = useState<LoginScreenProps['stage']>(result === 'expired' || result === 'used' ? 'expired' : result === 'ok' ? 'verifying' : 'start')
  const [email, setEmail] = useState<string>()
  const [resendIn, setResendIn] = useState(0)
  const [busy, setBusy] = useState(result === 'ok')
  const [error, setError] = useState<{ code: string } | undefined>(result === 'invalid' ? { code: 'INVALID_LINK' } : undefined)
  const [signedInEmail, setSignedInEmail] = useState<string>()
  const [token] = useState(() => new URLSearchParams(location.hash.slice(1)).get('confirm') ?? new URLSearchParams(location.search).get('confirm'))
  const [confirmStage, setConfirmStage] = useState<'loading' | 'confirm' | 'confirming' | 'wrong-browser' | 'expired' | 'error' | null>(token !== null ? 'loading' : null)
  const [maskedEmail, setMaskedEmail] = useState('')
  const [inspection, setInspection] = useState(0)

  useLayoutEffect(() => {
    const url = new URL(location.href)
    const fragment = new URLSearchParams(url.hash.slice(1))
    if (!url.searchParams.has('confirm') && !fragment.has('confirm')) return
    url.searchParams.delete('confirm')
    if (fragment.has('confirm')) {
      fragment.delete('confirm')
      url.hash = fragment.toString()
    }
    history.replaceState(history.state, '', url.pathname + url.search + url.hash)
  }, [])

  const confirmError = (cause: unknown) => {
    setConfirmStage(cause instanceof ApiError && cause.status === 403 ? 'wrong-browser' : cause instanceof ApiError && cause.status === 400 ? 'expired' : 'error')
  }

  useEffect(() => {
    if (token === null) return
    let active = true
    inspectLogin(token).then(result => {
      if (active) { setMaskedEmail(result.email); setConfirmStage('confirm') }
    }).catch(cause => { if (active) confirmError(cause) })
    return () => { active = false }
  }, [token, inspection])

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

  const confirm = async () => {
    if (token === null || confirmStage !== 'confirm') return
    setConfirmStage('confirming')
    try {
      await confirmLogin(token)
      const me = await getMe()
      if (!me) throw new Error('Session not available')
      setSignedInEmail(me.account.email)
    } catch (cause) { confirmError(cause) }
  }

  if (signedInEmail) return <main className="tc-page" style={{ width: '100%', maxWidth: 520, minHeight: '100%', justifyContent: 'center' }}>
    <section className="tc-card"><div className="tc-card__body tc-stack"><h1 className="tc-card__title">Đã đăng nhập: {signedInEmail}</h1><nav className="tc-row"><a className="tc-btn tc-btn--primary" href="/">Chơi với máy</a><a className="tc-btn tc-btn--secondary" href="/?pvp=1">Chơi nhiều người</a></nav></div></section>
  </main>

  if (confirmStage) return <main className="tc-page" style={{ width: '100%', maxWidth: 520, minHeight: '100%', justifyContent: 'center' }}>
    <section className="tc-card tc-card--primary"><div className="tc-card__body tc-stack tc-stack--lg" aria-live="polite">
      {(confirmStage === 'loading' || confirmStage === 'confirming') && <div role="status" aria-busy="true"><span className="tc-spinner" aria-hidden="true" /> {confirmStage === 'loading' ? 'Đang kiểm tra liên kết…' : 'Đang đăng nhập…'}</div>}
      {confirmStage === 'confirm' && <><h1 className="tc-card__title">Đăng nhập Thương Chiến Online với {maskedEmail}?</h1><button type="button" className="tc-btn tc-btn--primary tc-btn--block" style={{ minHeight: 'var(--tc-touch)' }} onClick={() => { void confirm() }}>Xác nhận đăng nhập</button></>}
      {confirmStage === 'wrong-browser' && <><h1 className="tc-card__title">Không thể đăng nhập</h1><p>Mở liên kết trên đúng trình duyệt đã yêu cầu đăng nhập</p></>}
      {confirmStage === 'expired' && <><h1 className="tc-card__title">Liên kết không còn hiệu lực</h1><p>Liên kết không hợp lệ, đã hết hạn hoặc đã được sử dụng.</p></>}
      {confirmStage === 'error' && <><h1 className="tc-card__title">Không thể kiểm tra liên kết</h1><p>Không thể kết nối. Vui lòng thử lại.</p><button type="button" className="tc-btn tc-btn--secondary tc-btn--block" onClick={() => { setConfirmStage('loading'); setInspection(value => value + 1) }}>Thử lại</button></>}
      {(confirmStage === 'wrong-browser' || confirmStage === 'expired') && <button type="button" className="tc-btn tc-btn--primary tc-btn--block" style={{ minHeight: 'var(--tc-touch)' }} onClick={() => { setConfirmStage(null); setStage('start'); setError(undefined) }}>Gửi liên kết mới</button>}
      <a className="tc-btn tc-btn--ghost" href="/">Về trang chủ</a>
    </div></section>
  </main>

  const tokenError = result === 'expired' ? 'TOKEN_EXPIRED' : result === 'used' ? 'TOKEN_USED' : undefined
  return <div className="tc-stack"><div className="tc-sr-only" role="status" aria-live="polite" aria-atomic="true">{stage === 'sent' ? 'Đã gửi liên kết đăng nhập. Kiểm tra hộp thư và thư mục spam.' : ''}</div><a className="tc-btn tc-btn--ghost" href="/">Về trang chủ</a><LoginScreen stage={stage} email={email} resendIn={resendIn} busy={busy} error={tokenError ? { code: tokenError } : error} onSend={onSend} onResend={onResend} onChangeEmail={onChangeEmail} /></div>
}
