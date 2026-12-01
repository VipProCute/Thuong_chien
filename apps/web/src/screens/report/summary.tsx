import { useEffect, useState } from 'react'
import type { OwnerMatchState, WeeklyReport } from '@tc/contracts'
import { DataTable, EmptyState, ErrorState, LoadingState, Money, type DataColumn } from '@tc/ui'
import { getReport } from '../../api/client.ts'
import { matchWeeks } from '../../shell/duration.ts'
import FinalStandings from '../season-52/standings.tsx'
import { matchTotals, moneyTone } from './selectors.ts'

export function RankedMatchSummary({ state, report, onViewReport }: { state: OwnerMatchState; report: WeeklyReport | null; onViewReport: (week: number) => void }) {
  const weeks = matchWeeks(state)
  const [attempt, setAttempt] = useState(0)
  const [loaded, setLoaded] = useState<WeeklyReport | null>(null)
  const [error, setError] = useState<unknown>(null)
  const finalReport = report?.matchId === state.matchId && report.companyId === state.company.id && report.round === weeks ? report : null
  const finalResult = state.finalResult ?? finalReport?.finalResult
  const finished = state.phase === 'FINISHED'
  useEffect(() => {
    if (!finished || finalResult) return
    let active = true
    setLoaded(null)
    setError(null)
    getReport(state.matchId, weeks).then(value => {
      if (!value.report.finalResult) throw new Error('Máy chủ chưa trả bảng xếp hạng cuối trận. Vui lòng thử lại.')
      if (active) setLoaded(value.report)
    }).catch(cause => { if (active) setError(cause) })
    return () => { active = false }
  }, [state.matchId, weeks, finished, finalResult, attempt])
  if (!finished) return <div className="tc-page"><EmptyState title="Trận đấu chưa kết thúc." text={`Tổng kết hiện sau khi tuần ${weeks} kết thúc.`} /></div>
  const result = finalResult ?? loaded?.finalResult
  const names = Object.fromEntries([...(loaded?.competitors ?? []), ...(finalReport?.competitors ?? []), ...state.competitors].map(row => [row.companyId, row.name]))
  names[state.company.id] = state.company.name
  return <div className="tc-page season52">
    <div className="tc-page__head"><div><h1 className="tc-page__title">Tổng kết {weeks} tuần</h1><p className="tc-page__sub">{weeks} tuần đã kết thúc. Kết quả đã chốt không đổi khi tải lại.</p></div>{result && <span className="tc-badge tc-badge--ok">Đã chốt</span>}</div>
    {result ? <FinalStandings result={result} playerCompanyId={state.company.id} names={names} onViewReport={onViewReport} />
      : error ? <ErrorState title="Không thể tải tổng kết trận đấu" text={error instanceof Error ? error.message : 'Vui lòng thử lại.'} onRetry={() => { setError(null); setAttempt(value => value + 1) }} />
      : <LoadingState title="Đang tải bảng xếp hạng cuối trận…" />}
  </div>
}

const share = (value: number | null) => value === null ? '—' : `${(value / 100).toLocaleString('vi-VN', { maximumFractionDigits: 2 })}%`

const columns: DataColumn<WeeklyReport>[] = [
  { key: 'round', header: 'Tuần', render: row => row.round },
  { key: 'kpi', header: 'Lợi nhuận', align: 'right', render: row => <Money value={row.kpi.profitLastWeek} signed /> },
  { key: 'revenue', header: 'Tiền mặt', align: 'right', render: row => <Money value={row.kpi.cash} /> },
  { key: 'shelfValueSold', header: 'Thị phần', align: 'right', render: row => share(row.kpi.marketShareBps) },
  { key: 'alerts', header: 'Số cảnh báo', align: 'right', render: row => row.alerts.length },
]

export default function MatchSummary({ matchId, startingCash, weeks }: { matchId: string; startingCash: number; weeks: number }) {
  const [attempt, setAttempt] = useState(0)
  const [result, setResult] = useState<{ reports: WeeklyReport[]; totals: ReturnType<typeof matchTotals> } | null>(null)
  const [error, setError] = useState<unknown>(null)

  useEffect(() => {
    let active = true
    setResult(null)
    setError(null)
    Promise.all(Array.from({ length: weeks }, (_, index) => getReport(matchId, index + 1)))
      .then(values => {
        const reports = values.map(value => value.report)
        const totals = matchTotals(reports, startingCash)
        if (active) setResult({ reports, totals })
      })
      .catch(cause => { if (active) setError(cause) })
    return () => { active = false }
  }, [matchId, startingCash, weeks, attempt])

  return <div className="tc-page">
    <div className="tc-page__head"><div><h1 className="tc-page__title">Tổng kết trận đấu</h1><p className="tc-page__sub">{weeks} tuần đã kết thúc. Đây là kết quả toàn trận đã chốt.</p></div><span className="tc-badge tc-badge--ok">Đã chốt · không đổi khi tải lại</span></div>
    {error ? <ErrorState title="Không thể tải tổng kết trận đấu" text={error instanceof Error ? error.message : 'Vui lòng thử lại.'} onRetry={() => { setError(null); setResult(null); setAttempt(value => value + 1) }} /> : !result ? <LoadingState title={`Đang tải báo cáo ${weeks} tuần…`} /> : <>
      <div className="tc-grid tc-grid--3">
        <div className={`tc-kpi tc-kpi--lg tc-kpi--${moneyTone(result.totals.profit)}`}><span className="tc-kpi__label">Tổng lợi nhuận {weeks} tuần</span><span className={`tc-kpi__value ${result.totals.profit < 0 ? 'tc-delta--bad' : ''}`}><Money value={result.totals.profit} signed /></span></div>
        <div className="tc-kpi tc-kpi--lg"><span className="tc-kpi__label">Tiền mặt cuối trận</span><span className="tc-kpi__value"><Money value={result.totals.last!.kpi.cash} /></span><span className={`tc-delta tc-delta--${result.totals.cashDelta < 0 ? 'bad' : result.totals.cashDelta > 0 ? 'good' : 'neutral'}`}><Money value={result.totals.cashDelta} signed /> so với tiền mặt ban đầu</span></div>
        <div className="tc-kpi tc-kpi--lg"><span className="tc-kpi__label">Thị phần tuần cuối</span><span className="tc-kpi__value">{share(result.totals.last!.kpi.marketShareBps)}</span></div>
      </div>
      <section className="tc-card" aria-labelledby="match-weeks-title"><header className="tc-card__head"><h2 className="tc-card__title" id="match-weeks-title">Kết quả từng tuần</h2></header><div className="tc-card__body tc-card__body--flush"><DataTable columns={columns} rows={result.reports} rowKey={row => String(row.round)} caption="Kết quả từng tuần trong trận đấu" /></div></section>
    </>}
  </div>
}
