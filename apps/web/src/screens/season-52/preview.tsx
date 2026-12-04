// Dev-only visual harness: ?state=ready|loading|error|unfinished|empty|blocked|late  &dialog=1  &w=26  &scoring=v2
import { useState } from 'react'
import { createRoot } from 'react-dom/client'
import { IconSprite } from '@tc/ui'
import '@tc/ui/styles.css'
import type { RankedCompany } from '@tc/contracts'
import Season52, { type Season52Props } from './index.tsx'

const q = new URLSearchParams(location.search), st = q.get('state') ?? 'ready'
const ranked = (companyId: string, rank: number, o: Partial<RankedCompany> = {}): RankedCompany => ({ companyId, rank, insolvent: false, equityVnd: 1120000000, technologyLiquidationVnd: 0, cumulativeProfitVnd: 206500000,
  lastFourWeekShareBps: 2140, mandatoryOpex4WeeksVnd: 20000000, operatingCashFlow4WeeksVnd: 30000000, debtServiceDue4WeeksVnd: 0, cashCoverageBps: 10000, debtServiceBps: 10000,
  componentsBps: { equity: 10000, profit: 10000, marketShare: 10000, resilience: 10000 }, weightedPartsBps: { equity: 4500, profit: 3000, marketShare: 1500, resilience: 1000 }, scoreBps: 10000, tieBreakReason: null, ...o })
const noop = () => {}
function Harness() {
  const [dialogOpen, setDialog] = useState(q.get('dialog') === '1'), [sel, setSel] = useState<string | null>('c2')
  const blocked = st === 'blocked'
  const p: Season52Props = {
    week: st === 'late' ? 50 : st === 'unfinished' ? 23 : Number(q.get('week') ?? 23), weeksTotal: Number(q.get('w') ?? 52) as 52, startWeekOfYear: 1,
    seasons: [{ id: 'hot', name: 'Nắng nóng', fromWeek: 17, toWeek: 24, scope: {}, effects: [{ target: 'demand', bps: 11000 }] }] as Season52Props['seasons'],
    events: [{ news: { kind: 'EVENT', id: 'storm', name: 'Bão', text: 'Tuyến Ven Đô có thể kẹt.', regionIds: [], categoryIds: [], weeksLeft: 3 }, fromWeek: 30, toWeek: 32 },
      { news: { kind: 'EVENT', id: 'moon', name: 'Trung thu', text: 'Bánh kẹo, trà tăng.', regionIds: [], categoryIds: [], weeksLeft: 1 }, fromWeek: 36, toWeek: 36 }],
    summary: { state: st === 'loading' ? 'loading' : st === 'error' ? 'error' : st === 'unfinished' ? 'unfinished' : 'ready',
      result: st === 'empty' ? null : { round: 52, rankings: [ranked('b', 1, { scoreBps: 15800, weightedPartsBps: { equity: 6800, profit: 4600, marketShare: 2600, resilience: 1800 } }), ranked('a', 2, { scoreBps: 14100, weightedPartsBps: { equity: 6100, profit: 4000, marketShare: 2400, resilience: 1600 } }),
        ...Array.from({ length: 5 }, (_, i) => ranked(`n${i}`, i + 3, { scoreBps: 12000 - i * 1500, weightedPartsBps: { equity: 5000 - i * 500, profit: 3400 - i * 300, marketShare: 2000 - i * 200, resilience: 1600 - i * 200 } })), ranked('out', 8, { insolvent: true, scoreBps: 3000, weightedPartsBps: { equity: 1000, profit: 800, marketShare: 700, resilience: 500 } })] },
      playerCompanyId: 'a', names: { a: 'Vạn Tín', b: 'Lục Hà', out: 'Kim Ngân', ...Object.fromEntries(Array.from({ length: 5 }, (_, i) => [`n${i}`, `Đối thủ ${i + 1}`])) }, initialEquityVnd: 500000000,
      quarterlyProfit: [{ quarter: 'Q1', profitVnd: 38400000, medianVnd: 30000000, note: 'Bán hết hàng quà' }, { quarter: 'Q2', profitVnd: 71200000, medianVnd: 52000000, note: 'Chuyển ngành' }, { quarter: 'Q3', profitVnd: -12100000, medianVnd: 41000000, note: 'Bão làm kẹt tuyến' }, { quarter: 'Q4', profitVnd: 109000000, medianVnd: 64000000, note: 'Mở cửa hàng' }],
      moments: [{ week: 8, title: 'Bán hết hàng quà', text: 'Dự báo đúng nhu cầu.', tone: 'good' }, { week: 17, title: 'Chuyển ngành', text: 'Chuẩn bị ngành mới.', tone: 'info' }, { week: 31, title: 'Bão', text: 'Kẹt tuyến Ven Đô.', tone: 'bad' }, { week: 49, title: 'Lên hạng 2', text: 'Nợ về 0.', tone: 'good' }] },
    sector: { state: st === 'sloading' ? 'loading' : st === 'serror' ? 'error' : 'ready', dialogOpen, selectedCategoryId: sel, cashVnd: 286000000, stayProfitVnd: 14200000, paybackWeeks: 17, names: { c1: 'Mì ăn liền', c2: 'Sữa chua', c3: 'Nước uống' },
      lockedReason: undefined, descriptions: { c2: 'Chỉ bán ở điểm có bảo quản lạnh' },
      view: { matchId: 'm', companyId: 'a', day: 161, sector: { companyId: 'a', currentCategoryId: 'c1', activeProject: null, lastCompletedDay: blocked ? 155 : null, recognition: [{ categoryId: 'c1', recognitionBps: 1000, lastActiveDay: 161, evaluatedDay: 161 }] },
        quotes: [{ fromCategoryId: 'c1', toCategoryId: 'c2', kind: 'FAR', switchFeeVnd: 24000000, refitVnd: 18000000, storageVnd: 3600000, openingStockVnd: 31500000, twoWeekOperatingVnd: 6200000, twoWeekCashRequiredVnd: blocked ? 300000000 : 83300000, readyDay: 175, blockers: blocked ? ['COOLDOWN', 'INSUFFICIENT_CASH'] : [] },
          { fromCategoryId: 'c1', toCategoryId: 'c3', kind: 'NEAR', switchFeeVnd: 12000000, refitVnd: 0, storageVnd: 0, openingStockVnd: 0, twoWeekOperatingVnd: 0, twoWeekCashRequiredVnd: 12000000, readyDay: 168, blockers: [] }] } as never,
      estimate: { netGainVnd: 49400000, lines: [{ label: 'Lợi nhuận tăng thêm', valueVnd: 129600000 }, { label: 'Hai tuần chuẩn bị', valueVnd: -28400000 }, { label: 'Phí và chi phí khác', valueVnd: -51800000 }], note: 'Ước tính theo số liệu ERP.' },
      impacts: [{ label: 'Tồn kho mì', text: 'Kệ cũ vẫn bán nốt.', icon: 'box', status: 'Bán nốt', tone: 'warn' }, { label: 'Đơn đặt hàng (PO)', text: 'PO đã ký vẫn nhận và thanh toán.', icon: 'truck', status: 'Giữ nguyên', tone: 'ok' }, { label: 'Công nợ và phải thu', text: 'Không xóa nợ.', icon: 'cash', status: 'Giữ nguyên', tone: 'ok' }, { label: 'Điểm bán, kho', text: 'Chỉ bán ở điểm có năng lực bảo quản phù hợp.', icon: 'store', status: 'Cần xử lý', tone: 'warn' }, { label: 'Nhân sự', text: 'Không đổi.', icon: 'users', status: 'Giữ nguyên', tone: 'ok' }, { label: 'Uy tín', text: 'Tối đa 15%.', icon: 'trend', status: 'Giảm', tone: 'info' }] },
    onRetrySummary: noop, onViewCalendar: noop, onViewReport: noop, onNewMatch: noop, onSelectSector: setSel, onOpenSwitch: () => setDialog(true), onCloseSwitch: () => setDialog(false),
    onRetrySwitch: noop, onConfirmSwitch: () => setDialog(false), onUndoSwitch: noop, onViewSwitchDetails: noop, onStaySector: noop, onOpenDms: noop, onOpenErp: noop,
  }
  if (q.get('scoring') === 'v2' && p.summary.result) {
    const tiers = ['S', 'A', 'B', 'C', 'D'] as const
    p.summary.result.rankings = p.summary.result.rankings.map((row, i) => {
      const score = [11200, 10500, 10000, 9500, 8900, 8500, 8000, 0][i]!
      return { ...row, scoreBps: score, cumulativeProfitVnd: score * 20000,
        v2: { tier: tiers[Math.min(i, 4)]!, parProfitVnd: 200000000, profitVsParBps: score, seatShareBps: 5000, evaVnd: 180000000,
          componentsBps: { profitVsPar: score, seatShare: score, capital: score, resilience: score },
          weightedPartsBps: { profitVsPar: score * .5, seatShare: score * .2, capital: score * .15, resilience: score * .15 } },
      }
    })
  }
  return <Season52 {...p} />
}
createRoot(document.getElementById('root')!).render(<><IconSprite /><Harness /></>)
