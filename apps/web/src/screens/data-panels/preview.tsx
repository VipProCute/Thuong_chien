import { useState } from 'react'
import { createRoot } from 'react-dom/client'
import { IconSprite } from '@tc/ui'
import '@tc/ui/styles.css'
import DataPanels, { type HistoryWindow } from './index.tsx'
import { dataPanelsFixture, dataPanelsStates, historyFixture } from './fixtures.ts'

// Dev-only: preview-data-panels.html?state=forecast-wait&w=390 (see selector for all states).
const params = new URLSearchParams(location.search)
const state = params.get('state') ?? 'ready'
const base = { ...dataPanelsFixture(), ...dataPanelsStates()[state] }
function Preview() {
  const [window, setWindow] = useState<HistoryWindow>(base.selectedWindow)
  const [message, setMessage] = useState('Số liệu minh họa · chưa kết nối máy chủ')
  const requestedWidth = Number(params.get('w'))
  const width = requestedWidth >= 320 ? requestedWidth : undefined
  return <><div style={{ padding: 12, display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'center', fontFamily: 'sans-serif' }}><label>Trạng thái <select style={{ minHeight: 44 }} value={state} onChange={event => { const url = new URL(location.href); url.searchParams.set('state', event.target.value); location.href = url.href }}>{Object.keys(dataPanelsStates()).map(name => <option key={name}>{name}</option>)}</select></label><p role="status">{message}</p></div><div style={{ width, maxWidth: '100%', margin: '0 auto' }}><div className="tc-viewport"><div className="tc-app" style={{ display: 'block', minHeight: '100dvh' }}><main className="tc-main"><div className="tc-page"><DataPanels {...base} selectedWindow={window} history={window === base.selectedWindow ? base.history : historyFixture(window)} summary={window === base.selectedWindow ? base.summary : undefined} onWindowChange={setWindow} onRetry={panel => setMessage(`Thử tải lại: ${panel} (bản xem trước)`)} onOpenShop={() => setMessage('Mở Shop công nghệ (callback)')} onDiagnosisAction={action => setMessage(`${action.diagnosisId} → ${action.target}`)} onAnalyze={() => setMessage('Phân tích sâu nguyên nhân (callback)')} onOpenEffects={() => setMessage('Xem tác động từng công nghệ (callback)')} onHistoryTableToggle={open => setMessage(`Bảng số liệu: ${open ? 'mở' : 'đóng'}`)} /></div></main></div></div></div></>
}
createRoot(document.getElementById('root')!).render(<><IconSprite /><Preview /></>)
