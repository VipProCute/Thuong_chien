import { useEffect, useRef, useState } from 'react'

export type TimerRingProps = { secondsLeft: number | null; total?: number }

export function TimerRing({ secondsLeft, total = 30 }: TimerRingProps) {
  const previous = useRef(secondsLeft)
  const [announcement, setAnnouncement] = useState('')
  useEffect(() => {
    const before = previous.current
    if (secondsLeft !== null && before !== null && secondsLeft < before) {
      if (before > 5 && secondsLeft <= 5) setAnnouncement('Còn 5 giây')
      else if (before > 10 && secondsLeft <= 10) setAnnouncement('Còn 10 giây')
    }
    if (secondsLeft === null || (before !== null && secondsLeft > before)) setAnnouncement('')
    previous.current = secondsLeft
  }, [secondsLeft])
  const seconds = secondsLeft === null ? null : Math.max(0, Math.ceil(secondsLeft))
  const state = seconds === null ? 'idle' : seconds < 5 ? 'crit' : seconds < 10 ? 'warn' : 'ok'
  const fraction = seconds === null || total <= 0 ? 0 : Math.min(1, seconds / total)
  return <>
    <div className={`tc-timer tc-timer--${state}`} role="timer" aria-label={seconds === null ? 'Chưa tính giờ' : `Còn ${seconds} giây`}>
      <svg className="tc-timer__ring" viewBox="0 0 44 44" aria-hidden="true"><circle className="tc-timer__track" cx="22" cy="22" r="18"/><circle className="tc-timer__arc" cx="22" cy="22" r="18" strokeDasharray="113.1" strokeDashoffset={113.1 * (1 - fraction)}/></svg>
      <span className="tc-timer__text"><span className="tc-timer__value">{seconds === null ? '—' : `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`}</span><span className="tc-timer__label">{seconds === null ? 'chưa tính giờ' : 'còn lại'}</span></span>
    </div><span className="tc-sr-only" aria-live="polite">{announcement}</span>
  </>
}
