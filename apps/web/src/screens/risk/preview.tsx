// Dev-only: preview-risk.html?state=picker&w=390; every fixture is available in the selector.
import { useState } from 'react'
import { createRoot } from 'react-dom/client'
import '@tc/ui/styles.css'
import RiskScreen from './index.tsx'
import { riskFixtures } from './fixtures.ts'
import { money } from './presentation.tsx'
import type { RiskScreenProps } from './types.ts'

const fixtures = riskFixtures()
function Preview() {
  const params = new URLSearchParams(location.search)
  const [state, setState] = useState(params.get('state') ?? 'cards')
  const [draft, setDraft] = useState<Pick<RiskScreenProps, 'draftCard' | 'draftInsuranceEnabled'>>({})
  const [peace, setPeace] = useState<boolean | null>(null)
  const [message, setMessage] = useState('')
  const base = fixtures[state] ?? fixtures.cards!
  const props: RiskScreenProps = { ...base, ...draft,
    owner: base.owner && peace !== null ? { ...base.owner, settings: { ...base.owner.settings, peace } } : base.owner,
    onCommand: command => {
      if (command.type === 'PLAY_DISRUPTION_CARD') setDraft(previous => ({ ...previous, draftCard: command }))
      else setDraft(previous => ({ ...previous, draftInsuranceEnabled: command.enabled }))
      setMessage(JSON.stringify(command))
    },
    onUndoCard: () => { setDraft(previous => ({ ...previous, draftCard: null })); setMessage('Đã hoàn tác thẻ (fixture)') },
    onPeaceChange: value => setPeace(value),
    onRetry: () => setMessage('Yêu cầu tải lại (fixture, không có mạng)'),
    onRetryTargets: id => setMessage(`Yêu cầu tải lại mục tiêu: ${id}`),
    onBack: () => setMessage('Về điều hành (chưa nối App)'),
    onViewDraft: () => setMessage(JSON.stringify(draft)),
    onOpenChannels: () => setMessage('Mở DMS Kênh bán (chưa nối App)'),
  }
  const cost = props.draftCard && props.draftCard !== base.draftCard ? props.content.cards.find(card => card.id === props.draftCard!.cardId)!.costVnd : 0
  props.draftCashVnd = base.draftCashVnd - cost
  const width = Number(params.get('w'))
  return <div style={{ width: width > 0 ? width : undefined, margin: '0 auto', height: '100dvh' }}><div className="tc-viewport"><div className="tc-app">
    <header className="tc-hud" aria-label="Thanh chỉ số xem trước"><div className="tc-hud__row"><strong>TC · Fixture W05</strong><span>Tuần {props.owner?.asOfRound ?? '—'}/52</span><span>Tiền mặt nháp {money(props.draftCashVnd)}</span><span>Không nối máy chủ</span></div></header>
    <div className="tc-subbar"><label className="tc-field">Trạng thái <select aria-label="Trạng thái xem trước" className="tc-select" value={state} onChange={event => { setState(event.currentTarget.value); setDraft({}); setPeace(null); setMessage('') }}>{Object.keys(fixtures).map(key => <option key={key}>{key}</option>)}</select></label></div>
    <main className="tc-main"><div className="tc-page"><RiskScreen key={state} {...props} /><p role="status">{message}</p></div></main><footer className="tc-bottom"><div className="tc-dock">Xem trước · lệnh chỉ thay đổi fixture</div></footer>
  </div></div></div>
}
createRoot(document.getElementById('root')!).render(<Preview />)
