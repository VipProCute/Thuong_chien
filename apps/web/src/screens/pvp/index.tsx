import { useEffect, useRef, useState } from 'react'
import type { RoomSeatView } from '@tc/contracts'

const touch = { minHeight: 'var(--tc-touch)' }

export function TakeoverNotice({ seconds }: { seconds: number }) {
  const [dismissed, setDismissed] = useState(false)
  const [returnedLate, setReturnedLate] = useState(false)
  const hiddenAt = useRef<number | null>(null)
  const reported = useRef(false)

  useEffect(() => {
    if (typeof document === 'undefined') return
    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        hiddenAt.current = Date.now()
      } else if (hiddenAt.current !== null) {
        if (!reported.current && Date.now() - hiddenAt.current > seconds * 1000) {
          reported.current = true
          setReturnedLate(true)
        }
        hiddenAt.current = null
      }
    }
    document.addEventListener('visibilitychange', onVisibilityChange)
    return () => document.removeEventListener('visibilitychange', onVisibilityChange)
  }, [seconds])

  return <div className="tc-stack tc-stack--sm">
    {!dismissed && <div className="tc-suggest tc-row tc-row--between"><svg className="tc-icon" aria-hidden="true"><use href="#i-info" /></svg><span className="tc-grow">Giữ tab này mở: rời tab quá 10 giây, NPC sẽ tạm chơi thay bạn.</span><button type="button" className="tc-btn tc-btn--plain" aria-label="Đóng thông tin" onClick={() => setDismissed(true)}>×</button></div>}
    {returnedLate && <div className="tc-alert tc-alert--p2" role="alert">Bạn đã rời tab — tuần này có thể đã do NPC chơi thay.</div>}
  </div>
}

function timeLeft(secondsLeft: number) {
  const seconds = Number.isFinite(secondsLeft) ? Math.max(0, Math.ceil(secondsLeft)) : 0
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
}

function deadlineNotice(secondsLeft: number) {
  if (secondsLeft <= 0) return 'Đã hết thời gian.'
  if (secondsLeft <= 5) return 'Còn không quá 5 giây.'
  if (secondsLeft <= 10) return 'Còn không quá 10 giây.'
  return ''
}

function countReady(seats: RoomSeatView[]) {
  const connected = seats.filter(seat => seat.connected)
  return `${connected.filter(seat => seat.ready).length}/${connected.length}`
}

export function ReadyWaitPanel({ seats, phase, secondsLeft }: { seats: RoomSeatView[], phase: 'PREPARE' | 'RESOLVING', secondsLeft: number }) {
  return <section className="tc-card tc-card--primary" aria-label="Trạng thái người chơi">
    <div className="tc-card__body tc-stack">
      <div className="tc-row tc-row--between tc-row--wrap">
        <div><strong className="tc-card__title">{phase === 'RESOLVING' ? 'Đang xử lý tuần…' : 'Đã sẵn sàng — chờ người chơi khác'}</strong>
          <p className="tc-card__sub"><span aria-live="polite" aria-atomic="true">{countReady(seats)} người đang kết nối đã sẵn sàng</span>{phase === 'PREPARE' && <> · còn <span>{timeLeft(secondsLeft)}</span></>}</p>
          <span className="tc-sr-only" aria-live="polite" aria-atomic="true">{phase === 'PREPARE' ? deadlineNotice(secondsLeft) : ''}</span></div>
        {phase === 'RESOLVING' && <span className="tc-spinner" aria-hidden="true" />}
      </div>
      <ul className="tc-row tc-row--wrap" aria-label="Trạng thái ghế">
        {seats.map((seat, index) => <li className="tc-chip" key={index} style={{ maxWidth: '100%', height: 'auto', whiteSpace: 'normal', overflowWrap: 'anywhere' }}>
          <strong>{seat.you ? `Bạn · ${seat.name}` : seat.name}</strong> · {seat.connected ? (seat.ready ? '✓ Sẵn sàng' : '… Đang quyết định') : '⚠ Mất kết nối — NPC tạm chơi'}
        </li>)}
      </ul>
    </div>
  </section>
}

export function ReportAckBar({ seats, acknowledged, secondsLeft, busy, onAck }: { seats: RoomSeatView[], acknowledged: boolean, secondsLeft: number, busy: boolean, onAck(): void }) {
  return <section className="tc-card tc-card--primary" aria-label="Xác nhận báo cáo">
    <div className="tc-card__body tc-row tc-row--between tc-row--wrap">
      <div className="tc-grow">
        <strong className="tc-card__title">{acknowledged ? 'Chờ người khác xem báo cáo…' : 'Báo cáo tuần đã sẵn sàng'}</strong>
        <p className="tc-card__sub"><span aria-live="polite" aria-atomic="true">{countReady(seats)} người đã xem</span> · tự sang tuần sau <span>{timeLeft(secondsLeft)}</span></p>
        <span className="tc-sr-only" aria-live="polite" aria-atomic="true">{deadlineNotice(secondsLeft)}</span>
      </div>
      {!acknowledged && <button type="button" className="tc-btn tc-btn--primary" style={touch} disabled={busy} onClick={onAck}>{busy ? 'Đang xác nhận…' : 'Đã xem xong'}</button>}
    </div>
  </section>
}

export function ConnectionAlert({ retrying, onRetry }: { retrying: boolean, onRetry(): void }) {
  return <div className="tc-card tc-card--accent" role="alert">
    <div className="tc-card__body tc-row tc-row--between tc-row--wrap">
      <strong className="tc-grow">⚠ Mất kết nối, đang thử lại…</strong>
      <button type="button" className="tc-btn" style={touch} disabled={retrying} onClick={onRetry}>{retrying ? 'Đang thử lại…' : 'Thử lại'}</button>
    </div>
  </div>
}
