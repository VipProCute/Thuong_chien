import { Icon } from '../../icons.tsx'
import { formatVnd } from '../../primitives/Money.tsx'
import { TimerRing } from './TimerRing.tsx'

type Delta = { text: string; tone: 'good' | 'bad' | 'flat'; direction: 'up' | 'down' | 'flat' }
function HudDelta({ delta }: { delta?: Delta }) {
  return delta && <span className={`tc-hud-kpi__delta tc-delta tc-delta--${delta.tone} tc-delta--${delta.direction}`}><span className="tc-sr-only">{delta.direction === 'up' ? 'tăng ' : delta.direction === 'down' ? 'giảm ' : ''}</span>{delta.text}</span>
}
export type HudProps = { week: number; totalWeeks?: number; phase: string; secondsLeft: number | null; totalSeconds?: number; cash: number; profit: number; profitDelta?: Delta; marketShare: number; marketShareDelta?: Delta; stockDays: number; alertCount: number; onAlerts?: () => void }
export function Hud({ week, totalWeeks = 12, phase, secondsLeft, totalSeconds = 30, cash, profit, profitDelta, marketShare, marketShareDelta, stockDays, alertCount, onAlerts }: HudProps) {
  const fraction = secondsLeft === null || totalSeconds <= 0 ? 0 : Math.max(0, Math.min(1, secondsLeft / totalSeconds))
  const state = secondsLeft !== null && secondsLeft < 5 ? 'crit' : secondsLeft !== null && secondsLeft < 10 ? 'warn' : ''
  return <header className="tc-hud" aria-label="Thanh chỉ số"><div className="tc-hud__row">
    <div className="tc-hud__brand" aria-label="Thương Chiến Online"><span className="tc-hud__logo" aria-hidden="true">TC</span><span className="tc-hud__brand-name">Thương Chiến<br/>Online</span></div>
    <div className="tc-hud__week"><span className="tc-hud__week-label">Tuần {week}<span className="tc-hud__week-total">/{totalWeeks}</span></span><span className="tc-badge tc-badge--phase">{phase}</span></div>
    <TimerRing secondsLeft={secondsLeft} total={totalSeconds}/>
    <dl className="tc-hud__kpis"><div className="tc-hud-kpi"><dt className="tc-hud-kpi__label">Tiền mặt</dt><dd className="tc-hud-kpi__value">{formatVnd(cash)}</dd></div><div className="tc-hud-kpi"><dt className="tc-hud-kpi__label">Lợi nhuận<span className="tc-hide-phone"> tuần trước</span></dt><dd className="tc-hud-kpi__value">{formatVnd(profit, true)}<HudDelta delta={profitDelta}/></dd></div><div className="tc-hud-kpi"><dt className="tc-hud-kpi__label">Thị phần</dt><dd className="tc-hud-kpi__value">{marketShare.toLocaleString('vi-VN', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%<HudDelta delta={marketShareDelta}/></dd></div><div className="tc-hud-kpi"><dt className="tc-hud-kpi__label">Tồn kho</dt><dd className="tc-hud-kpi__value">{stockDays.toLocaleString('vi-VN', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} ngày</dd></div></dl>
    <button type="button" className="tc-hud__alerts" onClick={onAlerts} aria-label={`${alertCount} cảnh báo ưu tiên`}><Icon name="bell"/><span className="tc-hud__alerts-label">Cảnh báo</span><span className="tc-hud__alerts-count">{alertCount}</span></button>
  </div><div className="tc-hud__bar" aria-hidden="true"><span className={`tc-hud__bar-fill${state ? ` tc-hud__bar-fill--${state}` : ''}`} style={{ width: `${fraction * 100}%` }}/></div></header>
}
