import { useState, type FormEvent } from 'react'

export interface LoginScreenProps {
  stage: 'start' | 'sent' | 'verifying' | 'expired'
  email?: string
  resendIn: number
  busy: boolean
  error?: { code: string }
  onSend(email: string): void
  onResend(): void
  onChangeEmail(): void
}

const messages: Record<string, string> = {
  BAD_EMAIL: 'Vui lòng nhập địa chỉ email hợp lệ.',
  LOGIN_LIMIT: 'Bạn đã yêu cầu quá nhiều lần. Vui lòng thử lại sau.',
  TOKEN_EXPIRED: 'Liên kết đăng nhập đã hết hạn. Hãy gửi một liên kết mới để tiếp tục.',
  TOKEN_USED: 'Liên kết đăng nhập đã được sử dụng. Hãy gửi một liên kết mới để tiếp tục.',
}
const networkMessage = 'Không thể kết nối. Vui lòng thử lại.'
const controlStyle = { minHeight: 'var(--tc-touch)' }

export function maskEmail(email: string): string {
  const at = email.lastIndexOf('@')
  if (at <= 0) return email
  return `${email[0]}${'*'.repeat(Math.max(2, at - 1))}${email.slice(at)}`
}

export function submitEmail(email: string, callback: LoginScreenProps['onSend']): void {
  const trimmed = email.trim()
  if (trimmed) callback(trimmed)
}

function errorMessage(code: string): string {
  return Object.hasOwn(messages, code) ? messages[code] : networkMessage
}

export default function LoginScreen({ stage, email, resendIn, busy, error, onSend, onResend, onChangeEmail }: LoginScreenProps) {
  const [inputEmail, setInputEmail] = useState(email ?? '')
  const send = (event: FormEvent) => {
    event.preventDefault()
    if (!busy) submitEmail(inputEmail, onSend)
  }
  const statusError = error && <div className="tc-alert tc-alert--p1"><span className="tc-alert__prio">Không thể thực hiện</span><span className="tc-alert__text">{errorMessage(error.code)}</span></div>

  return <main className="tc-page" style={{ width: '100%', maxWidth: 520, minHeight: '100%', justifyContent: 'center' }}>
    {stage === 'start' && <section className="tc-card tc-card--primary">
      <header className="tc-card__head"><div><h1 className="tc-card__title">Đăng nhập</h1><p className="tc-card__sub">Tiếp tục tới Thương Chiến Online</p></div></header>
      <form className="tc-card__body tc-stack tc-stack--lg" onSubmit={send}>
        <label className="tc-field"><span className="tc-field__label">Địa chỉ email</span><input className="tc-input" type="email" autoComplete="email" value={inputEmail} onChange={event => setInputEmail(event.target.value)} aria-invalid={error?.code === 'BAD_EMAIL' || undefined} disabled={busy} required style={controlStyle} /></label>
        <p className="tc-field__hint">Không cần mật khẩu. Liên kết hết hạn sau 15 phút.</p>
        <div aria-live="polite">{statusError}</div>
        <button type="submit" className="tc-btn tc-btn--primary tc-btn--block" disabled={busy} aria-busy={busy || undefined} style={controlStyle}>Gửi liên kết đăng nhập</button>
      </form>
    </section>}

    {stage === 'sent' && <section className="tc-card">
      <header className="tc-card__head"><div><h1 className="tc-card__title">Kiểm tra hộp thư</h1><p className="tc-card__sub">Chúng tôi đã gửi liên kết tới {email ? maskEmail(email) : 'địa chỉ email của bạn'}.</p></div></header>
      <div className="tc-card__body tc-stack tc-stack--lg">
        <p>Liên kết có hiệu lực trong 15 phút. Hãy kiểm tra cả thư mục spam.</p>
        <div aria-live="polite">{statusError}</div>
        <button type="button" className="tc-btn tc-btn--primary tc-btn--block" disabled={busy || resendIn > 0} onClick={onResend} style={controlStyle}>{resendIn > 0 ? `Gửi lại sau ${resendIn} giây` : 'Gửi lại'}</button>
        <button type="button" className="tc-btn tc-btn--ghost tc-btn--block" disabled={busy} onClick={onChangeEmail} style={controlStyle}>Đổi email</button>
      </div>
    </section>}

    {stage === 'verifying' && <section className="tc-card"><div className="tc-card__body tc-row" role="status" aria-live="polite" aria-busy={busy}>
      {busy && <span className="tc-spinner" aria-hidden="true" />}<strong>Đang đăng nhập…</strong>
    </div>{statusError && <div className="tc-card__body" aria-live="polite">{statusError}</div>}</section>}

    {stage === 'expired' && <section className="tc-card tc-card--accent"><div className="tc-card__body tc-stack tc-stack--lg" aria-live="polite">
      <h1 className="tc-card__title">Liên kết không còn hiệu lực</h1>
      <p>{error?.code === 'TOKEN_USED' ? messages.TOKEN_USED : messages.TOKEN_EXPIRED}</p>
      {error?.code !== 'TOKEN_USED' && error?.code !== 'TOKEN_EXPIRED' && statusError}
      <button type="button" className="tc-btn tc-btn--primary tc-btn--block" disabled={busy || !email} onClick={() => email && onSend(email)} style={controlStyle}>Gửi liên kết mới</button>
    </div></section>}
  </main>
}
