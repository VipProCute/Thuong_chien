import { useCallback, useEffect, useRef, useState } from 'react'
import { Icon } from '../../icons.tsx'

export type Toast = { title: string; text?: string; tone?: 'ok' | 'warn' | 'danger'; action?: { label: string; onClick: () => void } }
export type ToastEntry = Toast & { id: number }
export function useToast() {
  const [toasts, setToasts] = useState<ToastEntry[]>([])
  const nextId = useRef(0)
  const dismiss = useCallback((id: number) => setToasts(current => current.filter(toast => toast.id !== id)), [])
  const show = useCallback((toast: Toast) => { const id = ++nextId.current; setToasts(current => [...current, { ...toast, id }]); return id }, [])
  return { toasts, show, dismiss }
}
function ToastItem({ toast, dismiss }: { toast: ToastEntry; dismiss: (id: number) => void }) {
  useEffect(() => { const timer = window.setTimeout(() => dismiss(toast.id), 4000); return () => window.clearTimeout(timer) }, [toast.id, dismiss])
  return <div className={`tc-toast tc-toast--${toast.tone ?? 'ok'}`} role="status"><Icon name={toast.tone === 'warn' || toast.tone === 'danger' ? 'alert' : 'check'}/><div className="tc-toast__body"><strong>{toast.title}</strong>{toast.text && <span>{toast.text}</span>}</div>{toast.action && <button type="button" className="tc-toast__action" onClick={() => { toast.action?.onClick(); dismiss(toast.id) }}>{toast.action.label}</button>}</div>
}
export function ToastRegion({ toasts, dismiss }: { toasts: ToastEntry[]; dismiss: (id: number) => void }) {
  return <div className="tc-toast-region" style={{ maxHeight: 'calc(100% - var(--tc-hud-h) - var(--tc-bottom-h, 0px) - 48px)', overflowY: 'auto' }}>{toasts.map(toast => <ToastItem key={toast.id} toast={toast} dismiss={dismiss}/>)}</div>
}
