export interface LoginScreenProps {
  busy: boolean
  error?: { code: string }
  onSignIn(): void
}

const messages: Record<string, string> = {
  GOOGLE_ERROR: 'Đăng nhập Google không thành công. Vui lòng thử lại.',
  LOGIN_UNAVAILABLE: 'Đăng nhập Google chưa được bật trên máy chủ này.',
}
const networkMessage = 'Không thể kết nối. Vui lòng thử lại.'

export default function LoginScreen({ busy, error, onSignIn }: LoginScreenProps) {
  const errorMessage = error && (Object.hasOwn(messages, error.code) ? messages[error.code] : networkMessage)
  return <main className="tc-page" style={{ width: '100%', maxWidth: 520, minHeight: '100%', justifyContent: 'center' }}>
    <section className="tc-card tc-card--primary">
      <header className="tc-card__head"><div><h1 className="tc-card__title">Đăng nhập</h1><p className="tc-card__sub">Tiếp tục tới Thương Chiến Online</p></div></header>
      <div className="tc-card__body tc-stack tc-stack--lg">
        <div role="status" aria-live="polite" aria-atomic="true">{errorMessage && <div className="tc-alert tc-alert--p1"><span className="tc-alert__prio">Không thể thực hiện</span><span className="tc-alert__text">{errorMessage}</span></div>}</div>
        <button type="button" className="tc-btn tc-btn--primary tc-btn--block" disabled={busy} aria-busy={busy || undefined} onClick={onSignIn} style={{ minHeight: 'var(--tc-touch)' }}>Đăng nhập bằng Google</button>
        <span className="tc-sr-only" role="status" aria-live="polite" aria-atomic="true">{busy ? 'Đang chuyển tới Google…' : ''}</span>
      </div>
    </section>
  </main>
}
