import type { RoomSeatView } from '@tc/contracts'

const touch = { minHeight: 'var(--tc-touch)' }

function timeLeft(secondsLeft: number) {
  const seconds = Number.isFinite(secondsLeft) ? Math.max(0, Math.ceil(secondsLeft)) : 0
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
}

function countReady(seats: RoomSeatView[]) {
  const connected = seats.filter(seat => seat.connected)
  return `${connected.filter(seat => seat.ready).length}/${connected.length}`
}

export function ReadyWaitPanel({ seats, phase, secondsLeft }: { seats: RoomSeatView[], phase: 'PREPARE' | 'RESOLVING', secondsLeft: number }) {
  return <section className="tc-card tc-card--primary" aria-label="Trạng thái người chơi">
    <div className="tc-card__body tc-stack">
      <div className="tc-row tc-row--between tc-row--wrap">
        <div><h2 className="tc-card__title">{phase === 'RESOLVING' ? 'Đang xử lý tuần…' : 'Đã sẵn sàng — chờ người chơi khác'}</h2>
          <p className="tc-card__sub" aria-live="polite">{countReady(seats)} người đang kết nối đã sẵn sàng{phase === 'PREPARE' && <> · còn {timeLeft(secondsLeft)}</>}</p></div>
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
        <h2 className="tc-card__title">{acknowledged ? 'Chờ người khác xem báo cáo…' : 'Báo cáo tuần đã sẵn sàng'}</h2>
        <p className="tc-card__sub" aria-live="polite">{countReady(seats)} người đã xem · tự sang tuần sau {timeLeft(secondsLeft)}</p>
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
