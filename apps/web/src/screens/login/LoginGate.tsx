import { useRef, useState } from 'react'
import { ApiError, startGoogleLogin } from '../../api/client.ts'
import LoginScreen from './LoginScreen.tsx'

export default function LoginGate() {
  const pending = useRef(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<{ code: string } | undefined>(() => new URLSearchParams(location.search).get('auth') === 'error' ? { code: 'GOOGLE_ERROR' } : undefined)

  const signIn = async () => {
    if (pending.current) return
    pending.current = true
    setBusy(true)
    setError(undefined)
    try {
      const { url } = await startGoogleLogin()
      location.assign(url)
    } catch (cause) {
      setError({ code: cause instanceof ApiError && cause.status === 503 ? 'LOGIN_UNAVAILABLE' : 'NETWORK' })
      pending.current = false
      setBusy(false)
    }
  }

  return <div className="tc-stack"><a className="tc-btn tc-btn--ghost" href="/">Về trang chủ</a><LoginScreen busy={busy} error={error} onSignIn={() => { void signIn() }} /></div>
}
