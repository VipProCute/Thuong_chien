import { registerHooks } from 'node:module'
import { parseArgs } from 'node:util'

// Source packages use emitted .js specifiers; plain Node runs their .ts sources here.
registerHooks({
  resolve(specifier, context, nextResolve) {
    try { return nextResolve(specifier, context) }
    catch (error) {
      if (error instanceof Error && 'code' in error && error.code === 'ERR_MODULE_NOT_FOUND'
        && specifier.startsWith('.') && specifier.endsWith('.js')) {
        return nextResolve(`${specifier.slice(0, -3)}.ts`, context)
      }
      throw error
    }
  },
})

const number = (flag: string, value: string | undefined) => {
  if (value === undefined) return undefined
  if (!/^\d+(\.\d+)?$/.test(value)) throw new Error(`--${flag}: cần một số không âm, nhận được "${value}"`)
  return Number(value)
}
const vnd = (value: number) => value.toLocaleString('vi-VN')
const pct = (bps: number) => (bps / 100).toFixed(1)

try {
  const { values } = parseArgs({ allowPositionals: false, options: {
    region: { type: 'string' }, category: { type: 'string' }, price: { type: 'string' }, cover: { type: 'string' }, limit: { type: 'string' },
    'hire-sales': { type: 'string' }, 'hire-warehouse': { type: 'string' }, 'hire-admin': { type: 'string' },
    seeds: { type: 'string' }, weeks: { type: 'string' }, 'first-seed': { type: 'string' }, json: { type: 'boolean' },
  } })
  const { PlanRequestSchema } = await import('@tc/contracts')
  const { loadContent } = await import('@tc/content')
  const { runPlan } = await import('./plan.ts')
  const price = number('price', values.price)
  const parsed = PlanRequestSchema.safeParse({
    contentVersion: 'an-phu-m1', regionId: values.region ?? 'industrial', categoryId: values.category ?? 'C07',
    priceIndexBps: price === undefined ? undefined : Math.round(price * 100),
    coverDays: number('cover', values.cover), deliveryLimitPerDay: number('limit', values.limit) ?? null,
    hire: { sales: number('hire-sales', values['hire-sales']), warehouse: number('hire-warehouse', values['hire-warehouse']), admin: number('hire-admin', values['hire-admin']) },
    firstSeed: number('first-seed', values['first-seed']), seeds: number('seeds', values.seeds), weeks: number('weeks', values.weeks),
  })
  if (!parsed.success) throw new Error(parsed.error.issues.map(issue => `${issue.path.join('.')}: ${issue.message}`).join('\n'))
  const result = runPlan(parsed.data, loadContent('an-phu-m1'))
  if (values.json) console.log(JSON.stringify(result))
  else {
    const { request: r, summary: s } = result
    console.log(`Kế hoạch: vùng ${r.regionId} · ngành ${r.categoryId} · giá ${pct(r.priceIndexBps)}% · tồn ${r.coverDays} ngày · giới hạn giao ${r.deliveryLimitPerDay ?? 'không'} · thuê ${r.hire.sales}/${r.hire.warehouse}/${r.hire.admin} (bán/kho/hành chính) · seed ${r.firstSeed}..${r.firstSeed + r.seeds - 1}`)
    console.log('Tuần | Lãi (trung vị) | Tiền mặt (trung vị) | Thị phần % | Cảnh báo | Ngày hết hàng | Thị phần đối thủ %')
    for (const w of result.weeks) {
      console.log([`T${String(w.week).padStart(2, '0')}`, vnd(w.profit.median), vnd(w.cash.median), pct(w.shareBps.median), w.alerts.median, w.stockoutDays.median,
        Object.entries(w.npcShareBps).map(([id, bps]) => `${id} ${pct(bps)}`).join(', ')].join(' | '))
    }
    const range = (x: { p10: number; median: number; p90: number }) => `p10 ${vnd(x.p10)} / trung vị ${vnd(x.median)} / p90 ${vnd(x.p90)}`
    console.log(`Tổng lãi: ${range(s.totalProfit)}`)
    console.log(`Tiền mặt cuối: ${range(s.finalCash)} · seed thiếu tiền trả lương: ${s.cashCrisisSeeds}/${r.seeds} · vi phạm bất biến: ${s.invariantViolations}`)
    console.log(`Seed tốt nhất: ${s.bestSeed} · tệ nhất: ${s.worstSeed} · thời gian: ${result.elapsedMs} ms`)
  }
} catch (error) {
  console.error(`Lỗi: ${error instanceof Error ? error.message : String(error)}`)
  process.exitCode = 1
}
