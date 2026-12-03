import { useState } from 'react'
import './chart.css'

export type HistoryChartProps = {
  windowWeeks: 0 | 1 | 4 | 12 | 52
  throughRound: number
  rows: Array<{ round: number; packsSold: number }>
  forecast: Array<{ round: number; packsSold: number; lowerPacks: number; upperPacks: number }>
}

const number = new Intl.NumberFormat('vi-VN')
const compact = new Intl.NumberFormat('vi-VN', { notation: 'compact', maximumFractionDigits: 1 })
const axisLabel = (value: number) => number.format(value).length > 7 ? compact.format(value) : number.format(value)

function scaleTicks(values: number[]) {
  const min = values.length ? Math.min(...values) : 0
  const max = values.length ? Math.max(...values) : 0
  const span = Math.max(max - min, max * 0.1, 2)
  const magnitude = 10 ** Math.floor(Math.log10(span / 2))
  for (const multiple of [1, 2, 5, 10, 20]) {
    const step = Math.max(1, multiple * magnitude)
    const bottom = Math.floor(min / step) * step
    if (bottom + step * 2 >= max) return [bottom, bottom + step, bottom + step * 2]
  }
  return [0, max, max * 2]
}

export default function HistoryChart({ windowWeeks, throughRound, rows, forecast }: HistoryChartProps) {
  const [hoverRound, setHoverRound] = useState<number | null>(null)
  const [focusRound, setFocusRound] = useState<number | null>(null)
  const start = throughRound - Math.max(1, windowWeeks) + 1
  const history = new Map(rows.filter(row => row.round >= start && row.round <= throughRound).map(row => [row.round, row]))
  const future = new Map(forecast.filter(row => row.round > throughRound).map(row => [row.round, row]))
  const end = Math.max(throughRound, ...future.keys())
  const rounds = Array.from({ length: end - start + 1 }, (_, index) => start + index)
  const ticks = scaleTicks([...history.values()].map(row => row.packsSold).concat(
    [...future.values()].flatMap(row => [row.lowerPacks, row.upperPacks, row.packsSold]),
  ))
  const gaps: number[][] = []
  for (const round of rounds) {
    if (history.has(round) || future.has(round)) continue
    const previous = gaps.at(-1)
    if (previous && previous.at(-1) === round - 1) previous.push(round)
    else gaps.push([round])
  }
  const active = hoverRound ?? focusRound
  const selected = active !== null && rounds.includes(active) ? active : null
  const actual = selected === null ? undefined : history.get(selected)
  const prediction = selected === null ? undefined : future.get(selected)
  const weekLabel = (round: number) => round > 0 ? `Tuần ${round}` : 'Trước tuần 1'
  const describe = (round: number) => {
    const row = history.get(round)
    const projected = future.get(round)
    return `${weekLabel(round)}: ${row ? `${number.format(row.packsSold)} gói, đã xảy ra` : projected
      ? `${number.format(projected.packsSold)} gói, dự báo; khoảng ${number.format(projected.lowerPacks)} đến ${number.format(projected.upperPacks)} gói`
      : 'chưa có dữ liệu'}`
  }

  const renderPlot = (phone: boolean) => {
    const width = phone ? 340 : 720
    const height = phone ? 280 : 300
    const left = Math.max(phone ? 42 : 52, ...ticks.map(value => axisLabel(value).length * 6.5 + 8))
    const right = width - 12
    const top = 14
    const bottom = height - 44
    const step = (right - left) / Math.max(1, rounds.length - 1)
    const x = (round: number) => rounds.length === 1 ? (left + right) / 2 : left + (round - start) * step
    const y = (value: number) => bottom - (value - ticks[0]) / (ticks[2] - ticks[0]) * (bottom - top)
    const slotLeft = (round: number) => round === start ? left - 4 : x(round) - step / 2
    const slotRight = (round: number) => round === end ? right + 4 : x(round) + step / 2
    const points = (series: Map<number, { packsSold: number }>) => rounds.map(round => {
      const row = series.get(round)
      return row ? `${series.has(round - 1) ? 'L' : 'M'}${x(round)},${y(row.packsSold)}` : ''
    }).join(' ')
    const projected = new Map<number, { packsSold: number; lowerPacks: number; upperPacks: number }>(future)
    const anchor = history.get(throughRound)
    if (anchor && future.has(throughRound + 1)) projected.set(throughRound, {
      ...anchor, lowerPacks: anchor.packsSold, upperPacks: anchor.packsSold,
    })
    const bands: number[][] = []
    for (const round of rounds) {
      if (!projected.has(round)) continue
      const previous = bands.at(-1)
      if (previous && previous.at(-1) === round - 1) previous.push(round)
      else bands.push([round])
    }
    const labels: number[] = []
    const separation = phone ? 28 : 30
    for (const round of [end, throughRound, Math.max(1, start), ...rounds]) {
      if (round < Math.max(1, start) || round > end || labels.some(label => Math.abs(x(label) - x(round)) < separation)) continue
      labels.push(round)
    }
    const now = future.size ? (x(throughRound) + x(throughRound + 1)) / 2 : slotRight(throughRound)
    const nowLabelOnLeft = right - now < 66
    return <div className={`tc-chart-box tc-chart-box--${phone ? 'phone' : 'desktop'}`} key={phone ? 'phone' : 'desktop'}>
      <svg className="tc-chart" viewBox={`0 0 ${width} ${height}`} role="group"
        aria-label={future.size ? 'Lượng bán của bạn theo tuần và dự báo kèm khoảng dự báo. Số liệu chi tiết nằm ở bảng bên dưới.' : 'Lượng bán của bạn theo các tuần đã đóng. Số liệu chi tiết nằm ở bảng bên dưới.'}
        onPointerMove={event => {
          const bounds = event.currentTarget.getBoundingClientRect()
          if (!bounds.width) return
          const pointerX = (event.clientX - bounds.left) * width / bounds.width
          const index = Math.max(0, Math.min(rounds.length - 1, Math.round((pointerX - left) / step)))
          setHoverRound(rounds[index])
        }} onPointerLeave={() => setHoverRound(null)}>
        <g aria-hidden="true">
          {ticks.map(value => <g key={value}>
            <line className="tc-chart__grid" x1={left} x2={right} y1={y(value)} y2={y(value)} />
            <text x={left - 6} y={y(value) + 4} textAnchor="end">{axisLabel(value)}</text>
          </g>)}
          {gaps.map(gap => {
            const gapLeft = slotLeft(gap[0])
            const gapWidth = slotRight(gap[gap.length - 1]) - gapLeft
            return <g key={gap[0]}>
              <rect className="tc-chart__gap" x={gapLeft} y={top} width={gapWidth} height={bottom - top} />
              {gapWidth > (phone ? 58 : 150) && <text x={gapLeft + gapWidth / 2} y={top + 18} textAnchor="middle">
                {phone ? 'Chưa có' : `Chưa có dữ liệu (${gap.length} tuần)`}
              </text>}
            </g>
          })}
          {bands.map(band => band.length === 1 ? <rect className="tc-chart__band" key={band[0]}
            x={x(band[0]) - 4} y={y(projected.get(band[0])!.upperPacks)} width="8"
            height={y(projected.get(band[0])!.lowerPacks) - y(projected.get(band[0])!.upperPacks)} />
            : <polygon className="tc-chart__band" key={band[0]}
              points={band.map(round => `${x(round)},${y(projected.get(round)!.upperPacks)}`).concat(
                [...band].reverse().map(round => `${x(round)},${y(projected.get(round)!.lowerPacks)}`),
              ).join(' ')} />)}
          <line className="tc-chart__now" x1={now} x2={now} y1={top} y2={bottom} />
          <text x={now + (nowLabelOnLeft ? -4 : 4)} y={top + 12} textAnchor={nowLabelOnLeft ? 'end' : 'start'}>{future.size ? 'Hiện tại' : 'Đã đóng'}</text>
          <path className="tc-chart__line" d={points(history)} />
          <path className="tc-chart__fc" d={points(projected)} />
          {[...history.values()].map(row => <circle className="tc-chart__dot" key={row.round} cx={x(row.round)} cy={y(row.packsSold)} r="4" />)}
          {[...future.values()].map(row => <rect className="tc-chart__fdot" key={row.round}
            x={x(row.round) - 4} y={y(row.packsSold) - 4} width="8" height="8"
            transform={`rotate(45 ${x(row.round)} ${y(row.packsSold)})`} />)}
          {labels.sort((a, b) => a - b).map(round => <text key={round} x={x(round)} y={bottom + 18} textAnchor="middle">{round}</text>)}
          <text x={(left + right) / 2} y={height - 6} textAnchor="middle">Tuần</text>
          {selected !== null && <line className="tc-chart__crosshair" x1={x(selected)} x2={x(selected)} y1={top} y2={bottom} />}
        </g>
        {rounds.map(round => <rect className="tc-chart__hit" key={round} x={slotLeft(round)} y={top}
          width={slotRight(round) - slotLeft(round)} height={bottom - top} tabIndex={0} role="img"
          aria-label={describe(round)} onFocus={() => { setHoverRound(null); setFocusRound(round) }}
          onBlur={() => setFocusRound(null)}
          onKeyDown={event => {
            const index = rounds.indexOf(round)
            const next = event.key === 'ArrowRight' ? index + 1 : event.key === 'ArrowLeft' ? index - 1
              : event.key === 'Home' ? 0 : event.key === 'End' ? rounds.length - 1 : null
            if (next === null) return
            event.preventDefault()
            const zones = event.currentTarget.parentElement?.querySelectorAll<SVGRectElement>('.tc-chart__hit')
            zones?.[Math.max(0, Math.min(rounds.length - 1, next))]?.focus()
          }} />)}
      </svg>
    </div>
  }

  return <div className="tc-history-chart">
    {renderPlot(false)}
    {renderPlot(true)}
    <div className="tc-chart__readout" aria-live="polite" aria-atomic="true">
      {selected === null ? <span>Trỏ hoặc dùng phím Tab, ← → để xem số liệu từng tuần.</span> : <>
        <span>{weekLabel(selected)}</span>
        {actual ? <><span className="tc-chart__readout-key tc-chart__readout-key--actual" aria-hidden="true" /><strong>{number.format(actual.packsSold)} gói</strong><span>Đã xảy ra</span></>
          : prediction ? <><span className="tc-chart__readout-key tc-chart__readout-key--forecast" aria-hidden="true" /><strong>{number.format(prediction.packsSold)} gói</strong><span>Dự báo · {number.format(prediction.lowerPacks)} – {number.format(prediction.upperPacks)} gói</span></>
            : <strong>Chưa có dữ liệu</strong>}
      </>}
    </div>
  </div>
}
