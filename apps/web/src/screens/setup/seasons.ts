import type { Effect, Season } from '@tc/contracts'

export function effectPhrase(effect: Effect, categoryNames: string[] = []): string {
  const targets: Record<Effect['target'], string> = {
    demand: `Nhu cầu${categoryNames.length ? ` ${categoryNames.join(', ')}` : ''}`,
    budget: 'Ngân sách hộ', sensitivity: 'Độ nhạy giá', supplierCost: 'Giá nhập hàng',
    leadTime: 'Thời gian giao hàng', deliveryCapacity: 'Năng lực giao hàng', logistics: 'Chi phí vận chuyển',
  }
  return `${targets[effect.target]} ${effect.bps > 10000 ? 'tăng' : effect.bps < 10000 ? 'giảm' : 'không đổi'}`
}

export function seasonBands(seasons: Season[], startWeekOfYear?: number, weeks = 12) {
  if (startWeekOfYear === undefined) return []
  return seasons.flatMap(season => {
    const bands: { season: Season; start: number; end: number }[] = []
    for (let index = 0; index < weeks; index++) {
      const week = (startWeekOfYear - 1 + index) % 52 + 1
      const active = season.fromWeek <= season.toWeek
        ? week >= season.fromWeek && week <= season.toWeek
        : week >= season.fromWeek || week <= season.toWeek
      if (active) {
        const last = bands[bands.length - 1]
        if (last && last.end === index) last.end = index + 1
        else bands.push({ season, start: index + 1, end: index + 1 })
      }
    }
    return bands
  })
}

/** One strip row per season name: repeated windows (e.g. every pay week) share a row. */
export function seasonRows(bands: ReturnType<typeof seasonBands>) {
  const rows = new Map<string, typeof bands>()
  for (const band of bands) rows.set(band.season.name, [...(rows.get(band.season.name) ?? []), band])
  return [...rows].map(([name, group]) => ({ name, season: group[0]!.season, bands: group }))
}
