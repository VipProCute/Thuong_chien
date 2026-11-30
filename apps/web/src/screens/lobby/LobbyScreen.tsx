import { useState, type FormEvent } from 'react'
import type { RoomView } from '@tc/contracts'

export interface LobbyScreenProps {
  room?: RoomView
  busy: boolean
  error?: { code: string }
  onCreate(name: string): void
  onJoin(name: string, code: string): void
  onStart(): void
  onCopyCode(): void
  copyStatus?: string
}

const messages: Record<string, string> = {
  ROOM_NOT_FOUND: 'Không tìm thấy phòng. Vui lòng kiểm tra mã mời.',
  ROOM_FULL: 'Phòng đã đủ 8 người.',
  ROOM_CLOSED: 'Phòng đã đóng, không thể tham gia.',
  JOIN_LIMIT: 'Bạn đã thử quá nhiều lần. Vui lòng thử lại sau.',
  NOT_HOST: 'Chỉ chủ phòng mới có thể bắt đầu.',
}
const networkMessage = 'Không thể kết nối. Vui lòng thử lại.'
const controlStyle = { minHeight: 'var(--tc-touch)' }
const codeStyle = { fontFamily: 'monospace', letterSpacing: '0.12em' }
const invitePattern = /^[A-HJ-NP-Z2-9]{8}$/

export function submitCreate(name: string, callback: LobbyScreenProps['onCreate']) {
  const trimmed = name.trim()
  if (trimmed) callback(trimmed)
}

export function submitJoin(name: string, code: string, callback: LobbyScreenProps['onJoin']) {
  const trimmed = name.trim()
  const invite = code.trim()
  if (trimmed && invitePattern.test(invite)) callback(trimmed, invite)
}

export default function LobbyScreen({ room, busy, error, onCreate, onJoin, onStart, onCopyCode, copyStatus }: LobbyScreenProps) {
  const [createName, setCreateName] = useState('')
  const [joinName, setJoinName] = useState('')
  const [code, setCode] = useState('')
  const [createSubmitted, setCreateSubmitted] = useState(false)
  const [joinSubmitted, setJoinSubmitted] = useState(false)
  const createNameInvalid = createSubmitted && !createName.trim()
  const joinNameInvalid = joinSubmitted && !joinName.trim()
  const codeInvalid = joinSubmitted && !invitePattern.test(code.trim())
  const create = (event: FormEvent) => { event.preventDefault(); if (!busy) { setCreateSubmitted(true); submitCreate(createName, onCreate) } }
  const join = (event: FormEvent) => { event.preventDefault(); if (!busy) { setJoinSubmitted(true); submitJoin(joinName, code, onJoin) } }

  return <div className="tc-page" style={{ width: '100%', maxWidth: 960 }}>
    {!room && <a className="tc-btn tc-btn--ghost" href="/">Về trang chủ</a>}
    <div className="tc-page__head"><div><h1 className="tc-page__title">Phòng chơi</h1><p className="tc-page__sub">Mời bạn bè cùng tham gia. Ghế trống sẽ do NPC đảm nhận.</p></div></div>
    <div aria-live="polite">{error && <div className="tc-alert tc-alert--p1"><span className="tc-alert__prio">Không thể thực hiện</span><span className="tc-alert__text">{Object.hasOwn(messages, error.code) ? messages[error.code] : networkMessage}</span></div>}</div>
    {busy && <div className="tc-card"><div className="tc-card__body tc-stack" role="status" aria-busy="true"><span>Đang xử lý…</span><span className="tc-skeleton tc-skeleton--short" /><span className="tc-skeleton" /></div></div>}
    {!room ? <div className="tc-grid tc-grid--2">
      <section className="tc-card tc-card--primary"><header className="tc-card__head"><div><h2 className="tc-card__title">Tạo phòng</h2><p className="tc-card__sub">Bạn sẽ là chủ phòng.</p></div></header>
        <form className="tc-card__body tc-stack tc-stack--lg" noValidate onSubmit={create}>
          <label className="tc-field"><span className="tc-field__label">Tên hiển thị</span><input className="tc-input" style={controlStyle} value={createName} onChange={event => setCreateName(event.target.value)} maxLength={40} autoComplete="nickname" placeholder="Nhập tên của bạn" required aria-invalid={createNameInvalid || undefined} aria-describedby={createNameInvalid ? 'create-name-error' : undefined} />{createNameInvalid && <span id="create-name-error" className="tc-field__hint" role="alert">Vui lòng nhập tên, không chỉ khoảng trắng.</span>}</label>
          <button className="tc-btn tc-btn--primary tc-btn--block" style={controlStyle} disabled={busy} type="submit">Tạo phòng</button>
        </form>
      </section>
      <section className="tc-card"><header className="tc-card__head"><div><h2 className="tc-card__title">Vào phòng</h2><p className="tc-card__sub">Nhập mã mời từ chủ phòng.</p></div></header>
        <form className="tc-card__body tc-stack tc-stack--lg" noValidate onSubmit={join}>
          <label className="tc-field"><span className="tc-field__label">Tên hiển thị</span><input className="tc-input" style={controlStyle} value={joinName} onChange={event => setJoinName(event.target.value)} maxLength={40} autoComplete="nickname" placeholder="Nhập tên của bạn" required aria-invalid={joinNameInvalid || undefined} aria-describedby={joinNameInvalid ? 'join-name-error' : undefined} />{joinNameInvalid && <span id="join-name-error" className="tc-field__hint" role="alert">Vui lòng nhập tên, không chỉ khoảng trắng.</span>}</label>
          <label className="tc-field"><span className="tc-field__label">Mã mời</span><input className="tc-input" style={{ ...controlStyle, ...codeStyle }} value={code} onChange={event => setCode(event.target.value.toUpperCase().replace(/[^A-HJ-NP-Z2-9]/g, '').slice(0, 8))} maxLength={8} autoCapitalize="characters" autoComplete="off" spellCheck={false} placeholder="8 KÝ TỰ" required aria-invalid={codeInvalid || undefined} aria-describedby={codeInvalid ? 'join-code-error' : 'join-code-hint'} /><span id="join-code-hint" className="tc-field__hint">Mã gồm 8 ký tự.</span>{codeInvalid && <span id="join-code-error" className="tc-field__hint" role="alert">Vui lòng nhập đủ 8 ký tự mã mời hợp lệ.</span>}</label>
          <button className="tc-btn tc-btn--primary tc-btn--block" style={controlStyle} disabled={busy} type="submit">Vào phòng</button>
        </form>
      </section>
    </div> : <div className="tc-stack tc-stack--lg">
      {room.isHost && room.inviteCode && <section className="tc-card tc-card--primary"><header className="tc-card__head"><div><h2 className="tc-card__title">Mã mời</h2><p className="tc-card__sub">Chia sẻ mã này với bạn bè.</p></div></header><div className="tc-card__body tc-row tc-row--between tc-row--wrap"><strong style={{ ...codeStyle, fontSize: 'var(--tc-text-2xl)', overflowWrap: 'anywhere' }}>{room.inviteCode}</strong><button type="button" className="tc-btn" style={controlStyle} disabled={busy} onClick={onCopyCode}>Sao chép mã</button><span className="tc-sr-only" role="status" aria-live="polite" aria-atomic="true">{copyStatus}</span>{copyStatus && <p className="tc-card__sub">{copyStatus}</p>}</div></section>}
      <section className="tc-card"><header className="tc-card__head"><div><h2 className="tc-card__title">Người chơi</h2><p className="tc-card__sub">{room.seats.length}/8 ghế đã có người</p></div><span className="tc-badge tc-badge--primary">Phòng chờ</span></header>
        <ol className="tc-card__body tc-stack tc-stack--sm" aria-live="polite" aria-label="Danh sách ghế">{Array.from({ length: 8 }, (_, index) => {
          const seat = room.seats[index]
          return <li className="tc-draft__item tc-row--wrap" key={index}><span className="tc-row tc-row--wrap"><span className="tc-badge">{index + 1}</span>{seat ? <><strong style={{ overflowWrap: 'anywhere' }}>{seat.name}</strong>{seat.you && <span className="tc-badge tc-badge--me">Bạn</span>}</> : <span className="tc-muted">Ghế trống — NPC sẽ chơi</span>}</span>{seat && <span className={`tc-badge ${seat.connected ? 'tc-badge--ok' : 'tc-badge--warn'}`}><span className="tc-legend__swatch" style={{ width: 8, height: 8, background: 'currentColor' }} aria-hidden="true" />{seat.connected ? 'Đang kết nối' : 'Mất kết nối'}</span>}</li>
        })}</ol>
        <footer className="tc-card__foot tc-row--wrap">{room.isHost ? <><span className="tc-card__sub">{room.seats.length} người · {8 - room.seats.length} NPC</span><button type="button" className="tc-btn tc-btn--primary" style={controlStyle} disabled={busy || room.status !== 'LOBBY'} onClick={onStart}>Bắt đầu</button></> : <span className="tc-muted">Chờ chủ phòng bắt đầu…</span>}</footer>
      </section>
    </div>}
  </div>
}
