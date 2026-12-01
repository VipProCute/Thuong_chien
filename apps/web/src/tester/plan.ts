// Pure helpers for the tester panel (no React): labels, unit conversion, chart geometry.
import type { PlanRequest, PlanWeek } from '@tc/contracts'

export const bpsToPercent = (bps: number) => bps / 100
export const percentToBps = (percent: number) => Math.round(percent * 100)

export const formatBps = (bps: number) => `${(bps / 100).toLocaleString('vi-VN', { maximumFractionDigits: 2 })}%`

/** One-line plan summary used as the comparison label. Names are optional; ids are the fallback. */
export function planLabel(request: PlanRequest, names: { region?: string | undefined; category?: string | undefined } = {}): string {
  const { hire } = request
  const hires = hire.sales + hire.warehouse + hire.admin
  return [
    `${request.contentVersion} · ${request.weeks} tuần`,
    `${names.region ?? request.regionId} · ${names.category ?? request.categoryId}`,
    `giá ${bpsToPercent(request.priceIndexBps)}%`,
    `phủ ${request.coverDays} ngày`,
    request.deliveryLimitPerDay === null ? 'giao không giới hạn' : `giao ≤ ${request.deliveryLimitPerDay.toLocaleString('vi-VN')}/ngày`,
    hires ? `tuyển +${hires}` : 'không tuyển',
  ].join(' · ')
}

export type ChartGeometry = { line: string; band: string; zeroY: number; xs: number[]; ys: number[]; min: number; max: number }

/** Median-profit line and p10–p90 band in SVG coordinates; the range always includes 0 so the break-even line is visible. */
export function chartGeometry(weeks: PlanWeek[], width: number, height: number, padX = 36, padY = 16): ChartGeometry {
  const values = weeks.flatMap(week => [week.profit.p10, week.profit.p90])
  const min = Math.min(0, ...values)
  const max = Math.max(0, ...values)
  const x = (index: number) => weeks.length < 2 ? width / 2 : padX + (index / (weeks.length - 1)) * (width - 2 * padX)
  const y = (value: number) => padY + ((max - value) / (max - min || 1)) * (height - 2 * padY)
  const xs = weeks.map((_, index) => x(index))
  const point = (index: number, value: number) => `${xs[index]!.toFixed(1)} ${y(value).toFixed(1)}`
  const line = weeks.map((week, index) => `${index ? 'L' : 'M'}${point(index, week.profit.median)}`).join(' ')
  const upper = weeks.map((week, index) => `${index ? 'L' : 'M'}${point(index, week.profit.p90)}`)
  const lower = weeks.map((week, index) => `L${point(index, week.profit.p10)}`).reverse()
  return { line, band: weeks.length ? `${[...upper, ...lower].join(' ')} Z` : '', zeroY: y(0), xs, ys: weeks.map(week => y(week.profit.median)), min, max }
}
