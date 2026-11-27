/**
 * G2, events off, logit-v2, paired seeds, all open region/category seats.
 * Capacity: reference reachable units / arithmetic mean standardUnits; shelves turn
 * once/week and shelf/credit are apportioned by regional reachable pack demand mix.
 * Chilled categories use chilled outlets only; local capacity is packs/SKU/day × SKUs × 7.
 * Fill: per seed, weeks 4–12 sum(shelfSold × demandServedBps)/sum(shelfSold), then median.
 * Profit: default price 100/cover 14; positive weekly medians W6–12, at most one
 * seat may start W8. Margin: max plan median(total profit / total revenue), not ratio
 * of medians. Optimum: unique best median profit at 100 or 105, cover 14.
 * Wins: highest ledger profit across all four companies, tied winners split one win;
 * denominator = all default-plan seed × seat matches (not only NPC wins).
 * Diagnostics: default-plan totals, W12 value share, fill and midpoint packs elasticity.
 */
import type { Content } from '@tc/contracts'
import { loadContent } from '@tc/content'
import { median, type Experiment, type Row } from '../experiment.ts'
import { playerCommands, runMatch } from '../match.ts'
import { arcElasticity } from './price-response.ts'

export const prices = [95, 100, 105, 110]
export const covers = [7, 14, 21]
export const seats = (content: Content) => content.regions.filter(region => region.open).flatMap(region =>
  content.categories.map(category => ({ regionId: region.id, categoryId: category.id, id: `${region.id}-${category.id}` })))

export function capacityCheck(content: Content) {
  return seats(content).map(seat => {
    const demand = content.categories.map(category => {
      const skus = content.skus.filter(sku => sku.categoryId === category.id)
      const meanUnits = skus.reduce((sum, sku) => sum + sku.pack.standardUnits, 0) / skus.length
      const weight = content.market?.categories.find(row => row.categoryId === category.id)?.noBuyWeightBps ?? 0
      return { categoryId: category.id, packs: content.cohorts.filter(cohort => cohort.regionId === seat.regionId)
        .reduce((sum, cohort) => sum + cohort.count * cohort.weeklyDemandUnits[category.id], 0) / meanUnits / (1 + weight / 10_000) }
    })
    const reachable = demand.find(row => row.categoryId === seat.categoryId)!.packs
    const mix = reachable / demand.reduce((sum, row) => sum + row.packs, 0)
    const skus = content.skus.filter(sku => sku.categoryId === seat.categoryId)
    const meanWholesale = skus.reduce((sum, sku) => sum + sku.wholesalePriceVnd, 0) / skus.length
    const clusters = content.clusters.filter(cluster => cluster.regionId === seat.regionId).map(cluster => cluster.id)
    const storage = content.categories.find(category => category.id === seat.categoryId)!.storage
    const channel = content.outlets.filter(outlet => clusters.includes(outlet.clusterId) && (storage !== 'chilled' || outlet.storage === 'chilled'))
      .reduce((sum, outlet) => sum + Math.min(outlet.shelfCapacityPacks * mix,
        outlet.creditLimitVnd * mix / meanWholesale * 7 / outlet.receivableDays), 0)
    const local = (content.market?.localSupply ?? []).filter(row => clusters.includes(row.clusterId) && row.categoryId === seat.categoryId)
      .reduce((sum, row) => sum + row.dailyPacksPerSku * skus.length * 7, 0)
    return { seat: seat.id, reachable, capacity: channel + local, ratio: (channel + local) / reachable }
  })
}

export function evaluate(rows: Row[], content: Content, seeds: number[]) {
  const checks = [true, true, true, true, true, true]
  const lines: string[] = []
  const fills: number[] = [], margins: number[] = [], optima: string[] = [], elasticities: number[] = []
  const wins: Record<string, number> = { COST_LEADER: 0, COVERAGE_BUILDER: 0, DIGITAL_OPTIMIZER: 0 }
  const capacity = capacityCheck(content)
  checks[0] = capacity.every(row => row.ratio >= 1.2)
  let lateSeats = 0
  for (const seat of seats(content)) {
    const plans = prices.flatMap(price => covers.map(cover => {
      const arm = `${seat.id}-p${price}-c${cover}`
      const totals = seeds.map(seed => {
        const selected = rows.filter(row => row.arm === arm && row.seed === seed && row.profile === 'PLAYER')
        if (selected.length !== 12) throw new Error(`ERROR G2-missing-${arm} seed=${seed} week=1..12`)
        return { profit: selected.reduce((sum, row) => sum + Number(row.profitVnd), 0),
          revenue: selected.reduce((sum, row) => sum + Number(row.revenueVnd), 0), packs: selected.reduce((sum, row) => sum + row.packsSold, 0) }
      })
      return { price, cover, profit: median(totals.map(row => row.profit)), packs: median(totals.map(row => row.packs)),
        margin: median(totals.map(row => row.revenue > 0 ? row.profit / row.revenue : Infinity)) }
    }))
    const defaults = seeds.map(seed => {
      const match = runMatch({ seed, weeks: 12, content, model: 'logit-v2', player: { ...seat, policy: (state, data, previous) => [
        ...(state.round === 1 ? [{ type: 'SET_PRICE_INDEX' as const, indexBps: 10_000 }] : []), ...playerCommands(state, data, previous, 14),
      ] } })
      const account = (companyId: string, accounts: string[]) => match.ledger.filter(entry => entry.companyId === companyId)
        .flatMap(entry => entry.lines).filter(line => accounts.includes(line.account)).reduce((sum, line) => sum + line.credit - line.debit, 0)
      const profits = match.states[0].companies.map(company => ({ profile: company.profile,
        profit: account(company.id, ['revenue', 'cogs', 'wages', 'logistics', 'rent', 'spoilage', 'hiring', 'severance']) }))
      const best = Math.max(...profits.map(row => row.profit)), winners = profits.filter(row => row.profit === best)
      for (const winner of winners) if (winner.profile !== 'PLAYER') wins[winner.profile] += 1 / winners.length
      const fillRows = match.reports.slice(3).flatMap(report => report.clusterSku).filter(row => row.demandServedBps != null)
      const packs = fillRows.reduce((sum, row) => sum + row.shelfSold, 0)
      return { profit: account('player', ['revenue', 'cogs', 'wages', 'logistics', 'rent', 'spoilage', 'hiring', 'severance']),
        revenue: account('player', ['revenue']), gross: account('player', ['revenue', 'cogs']),
        costs: -account('player', ['wages', 'rent', 'logistics']),
        packs: match.reports.reduce((sum, report) => sum + report.clusterSku.reduce((n, row) => n + row.shelfSold, 0), 0),
        share: match.reports.at(-1)!.kpi.marketShareBps ?? 0,
        localShare: 10_000 - match.states.at(-1)!.publicSignals.filter(signal => signal.regionId === seat.regionId && signal.categoryId === seat.categoryId)
          .reduce((sum, signal) => sum + (signal.marketShareBps ?? 0), 0),
        fill: packs ? fillRows.reduce((sum, row) => sum + row.shelfSold * row.demandServedBps!, 0) / packs / 10_000 : 0,
        weekly: match.reports.map(report => report.kpi.profitLastWeek),
      }
    })
    const fill = median(defaults.map(row => row.fill))
    const weekly = Array.from({ length: 12 }, (_, week) => median(defaults.map(row => row.weekly[week])))
    const early = weekly.slice(5).every(profit => profit > 0), late = weekly.slice(7).every(profit => profit > 0)
    if (!early) { lateSeats++; if (!late) checks[2] = false }
    checks[1] &&= fill >= 0.6 && fill <= 0.9
    const maxMargin = Math.max(...plans.map(plan => plan.margin))
    checks[3] &&= maxMargin <= 0.25
    const pricePlans = plans.filter(plan => plan.cover === 14)
    const bestProfit = Math.max(...pricePlans.map(plan => plan.profit))
    const best = pricePlans.filter(plan => plan.profit === bestProfit)
    checks[4] &&= best.length === 1 && [100, 105].includes(best[0].price)
    fills.push(fill); margins.push(maxMargin); optima.push(`${seat.id}=${best.map(plan => plan.price).join(',')}`)
    const elasticity = arcElasticity(pricePlans[0].packs, pricePlans.at(-1)!.packs)
    elasticities.push(elasticity)
    const cap = capacity.find(row => row.seat === seat.id)!
    const med = (key: 'profit' | 'revenue' | 'gross' | 'costs' | 'packs' | 'share') => Math.round(median(defaults.map(row => row[key])))
    lines.push(`${seat.id} | ${cap.ratio.toFixed(3)} | ${med('profit')} | ${med('revenue')} | ${med('gross')} | ${med('costs')} | ${med('packs')} | ${(med('share') / 100).toFixed(2)}% | ${(fill * 100).toFixed(2)}% | ${(maxMargin * 100).toFixed(2)}% | ${best.map(plan => plan.price).join(',')} | ${elasticity.toFixed(3)}`)
    lines.push(`  W6–12 profit: ${weekly.slice(5).join(', ')}; cover14 profit@95/100/105/110: ${pricePlans.map(plan => plan.profit).join(', ')}; W12 local value share=${(median(defaults.map(row => row.localShare)) / 100).toFixed(2)}%`)
  }
  checks[2] &&= lateSeats <= 1
  const rates = Object.fromEntries(Object.entries(wins).map(([profile, wins]) => [profile, wins / (seeds.length * seats(content).length)]))
  checks[5] = Object.values(rates).every(rate => rate <= 0.4)
  return { checks, capacity, rates, elasticities, text: [
    `G2 seeds=1..${seeds.at(-1)} (${seeds.length})`,
    ...checks.map((pass, index) => `${pass ? 'PASS' : 'FAIL'} G2.${index + 1} ${[
      `minimum capacity/reachable=${Math.min(...capacity.map(row => row.ratio)).toFixed(3)} (>=1.2)`,
      `fill range=${(Math.min(...fills) * 100).toFixed(2)}..${(Math.max(...fills) * 100).toFixed(2)}% (60–90%)`, `positive W6–12; late seats=${lateSeats} (<=1, W8 latest)`,
      `maximum median net margin=${(Math.max(...margins) * 100).toFixed(2)}% (<=25%)`, `optima ${optima.join('; ')} (100 or 105)`,
      Object.entries(rates).map(([profile, rate]) => `${profile}=${(rate * 100).toFixed(2)}% (<=40%)`).join(', '),
    ][index]}`),
    `${elasticities.every(value => value < 0) ? 'PASS' : 'FAIL'} negative seat elasticities: ${elasticities.map(value => value.toFixed(3)).join(', ')}`,
    'Seat | capacity/demand | profit | revenue | gross margin VND | payroll+rent+logistics | packs | W12 share | demand-served | best net margin | best price | elasticity',
    ...lines,
  ].join('\n') }
}

export function summary(rows: Row[]): string {
  return evaluate(rows, loadContent('an-phu-m1'), [...new Set(rows.map(row => row.seed))].sort((a, b) => a - b)).text
}

const experiment: Experiment = {
  name: 'g2-balance', seeds: Array.from({ length: 50 }, (_, index) => index + 1), weeks: 12,
  arms: seats(loadContent('an-phu-m1')).flatMap(seat => prices.flatMap(price => covers.map(cover => ({
    id: `${seat.id}-p${price}-c${cover}`, model: 'logit-v2', player: { ...seat, policy: (state, content, previous) => [
      ...(state.round === 1 ? [{ type: 'SET_PRICE_INDEX' as const, indexBps: price * 100 }] : []),
      ...playerCommands(state, content, previous, cover),
    ] },
  })))), summary,
}
export default experiment
