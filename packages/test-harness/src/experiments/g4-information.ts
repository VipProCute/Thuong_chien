import { readFileSync, writeFileSync } from 'node:fs'
import { z } from 'zod'
import { ContentSchema, SignedMoneyVndSchema, type Content, type MarketNews } from '@tc/contracts'
import { loadContent } from '@tc/content'
import { eventSchedule, newsFor } from '@tc/sim-core'
import { median, medianTable, toCsv, type Arm, type Experiment, type Row } from '../experiment.ts'
import { matchConfig, playerCommands, runMatch, type PlayerOptions } from '../match.ts'

export const seat = { regionId: 'industrial', categoryId: 'C07' } // Same default seat as G2/G3 and the plan CLI.
export const BASE_COVER_DAYS = 14 // G2/G3 sensible baseline, with price fixed at 100%.
export const NEWS_STEP_DAYS = 7 // assumption: prepare one extra week of stock for UP; conserve one week for DOWN.

// Use only the current public observation; no inferred event dates, magnitudes or hidden schedule.
export function newsCover(news: readonly MarketNews[], ownSeat = seat): number {
  const direction = news.filter(item => (item.kind === 'WARNING' || item.kind === 'EVENT')
    && (item.kind === 'WARNING' || item.weeksLeft > 0)
    && item.regionIds.includes(ownSeat.regionId) && item.categoryIds.includes(ownSeat.categoryId))
    .reduce((sum, item) => sum + (item.demandDirection === 'UP' ? 1 : item.demandDirection === 'DOWN' ? -1 : 0), 0)
  return BASE_COVER_DAYS + Math.sign(direction) * NEWS_STEP_DAYS
}

export function informationPlayer(readsNews: boolean, observeNews?: (round: number) => readonly MarketNews[]): PlayerOptions {
  return { ...seat, policy: (state, content, previous) => {
    const player = state.companies.find(company => company.profile === 'PLAYER')!
    const ownReport = previous?.companyId === player.id && previous.round === state.round - 1 ? previous : undefined
    const cover = readsNews ? newsCover(observeNews?.(state.round) ?? ownReport?.marketNews ?? [], {
      regionId: player.regionId!, categoryId: player.categoryId!,
    }) : BASE_COVER_DAYS
    return [
      ...(state.round === 1 ? [{ type: 'SET_PRICE_INDEX' as const, indexBps: 10_000 }] : []),
      ...playerCommands(state, content, ownReport, cover),
    ]
  } }
}

export function sensitivityContent(input: Content, parameter: 'beta' | 'demand', factor: number): Content {
  const content = structuredClone(input)
  for (const cohort of content.cohorts) {
    if (parameter === 'beta') {
      // The fallback caps at beta10; category overrides permit beta20, so scale every effective category beta there.
      cohort.priceSensitivityByCategoryBps = Object.fromEntries(content.categories.map(category => [category.id,
        Math.round((cohort.priceSensitivityByCategoryBps?.[category.id] ?? cohort.priceSensitivityBps) * factor),
      ]))
    } else {
      // Rebase five households as one: An Phu counts divide by five, so +/-20% demand and unchanged wallets stay exact integers.
      cohort.count /= 5
      for (const category of Object.keys(cohort.weeklyDemandUnits)) {
        cohort.weeklyDemandUnits[category] *= factor * 5
        cohort.weeklyEnvelopeVnd[category] *= 5
      }
    }
  }
  if (parameter === 'demand') for (const region of content.regions) {
    region.households = content.cohorts.filter(cohort => cohort.regionId === region.id).reduce((sum, cohort) => sum + cohort.count, 0)
  }
  return ContentSchema.parse(content)
}

export const informationArms: Arm[] = [
  { id: 'ignore', model: 'logit-v2', player: informationPlayer(false) },
  { id: 'reads-news', model: 'logit-v2', player: informationPlayer(true) },
  ...(['beta', 'demand'] as const).flatMap(parameter => [0.8, 1.2].map(factor => ({
    id: `${parameter}-${factor}`, model: 'logit-v2', player: informationPlayer(false),
    content: (content: Content) => sensitivityContent(content, parameter, factor),
  }))),
]

// shortcut: Arm has no events flag; keep events-on matches local until the runner owner adds it.
export function runInformation(seeds: number[], base: Content, weeks = 12): Row[] {
  const rows: Row[] = []
  for (const arm of informationArms) {
    const content = arm.content ? arm.content(base) : base
    for (const seed of seeds) {
      const config = matchConfig(seed, content, arm.model, undefined, 'on')
      const schedule = eventSchedule(config, content)
      // Observation adapter matches server ownerProjection: current-round news, capped at eight; schedule never enters the policy.
      const observeNews = (round: number) => newsFor(config, content, schedule, round).slice(0, 8)
      const match = runMatch({ seed, weeks, content, model: arm.model,
        player: informationPlayer(arm.id === 'reads-news', observeNews), events: 'on' })
      match.reports.forEach((report, index) => {
        const week = index + 1, state = match.states[week]
        for (const company of state.companies) {
          const player = company.id === report.companyId
          rows.push({ arm: arm.id, seed, week, companyId: company.id, profile: company.profile,
            packsSold: state.recentSales.filter(sale => sale.supplierCompanyId === company.id
              && sale.day >= 7 * (week - 1) + 1 && sale.day <= 7 * week).reduce((sum, sale) => sum + sale.qty, 0),
            shelfValueVnd: player ? report.shelfValueSold : '',
            marketShareBps: state.publicSignals.find(signal => signal.companyId === company.id)?.marketShareBps ?? '',
            revenueVnd: player ? report.revenue : '', profitVnd: player ? report.kpi.profitLastWeek : '',
            cashVnd: player ? report.kpi.cash : '',
            delivered: player ? report.clusterSku.reduce((sum, row) => sum + row.delivered, 0) : '',
            stockoutDays: player ? report.clusterSku.reduce((sum, row) => sum + row.stockoutDays, 0) : '',
          })
        }
      })
    }
  }
  return rows
}

export function evaluate(rows: Row[], weeks = 12) {
  const seeds = [...new Set(rows.map(row => row.seed))].sort((a, b) => a - b)
  if (!seeds.length) throw new Error(`ERROR G4-empty seed=none week=1..${weeks}`)
  const observations = new Map(informationArms.map(arm => [arm.id, seeds.map(seed => {
    const selected = rows.filter(row => row.arm === arm.id && row.seed === seed && row.profile === 'PLAYER')
    if (selected.length !== weeks || new Set(selected.map(row => row.week)).size !== weeks
      || selected.some(row => row.week < 1 || row.week > weeks || row.profitVnd === '' || row.marketShareBps === '')) {
      throw new Error(`ERROR G4-missing-${arm.id} seed=${seed} week=1..${weeks}`)
    }
    return { seed, profit: SignedMoneyVndSchema.parse(selected.reduce((sum, row) => sum + Number(row.profitVnd), 0)),
      share: Number(selected.find(row => row.week === weeks)!.marketShareBps) }
  })]))
  const base = observations.get('ignore')!, news = observations.get('reads-news')!
  const wins = news.filter((row, index) => row.profit > base[index].profit).length
  const ties = news.filter((row, index) => row.profit === base[index].profit).length
  const winRate = wins / seeds.length
  // Median of paired, symmetric W12 value-share fold changes, not a ratio of unpaired medians.
  const sensitivities = informationArms.slice(2).map(arm => {
    const variants = observations.get(arm.id)!
    const fold = median(variants.map((row, index) => {
      const reference = base[index].share
      return row.share === reference ? 1 : Math.min(row.share, reference) === 0 ? Infinity
        : Math.max(row.share / reference, reference / row.share)
    }))
    return { arm: arm.id, fold, pass: fold <= 2 }
  })
  const checks = [winRate >= 0.55 && winRate <= 0.7, sensitivities.every(row => row.pass)]
  return { checks, wins, ties, winRate, sensitivities, text: [
    `G4 seeds=${seeds.join(',')} (${seeds.length}), weeks=${weeks}, logit-v2, events=on, ${seat.regionId}/${seat.categoryId}, price=100`,
    `Rule: cover=${BASE_COVER_DAYS} +/- ${NEWS_STEP_DAYS} days, targeted public WARNING/EVENT only; UP/DOWN conflict cancels; MIXED/SEASON ignored; policy has no schedule access.`,
    'Observation: current-round owner-projection marketNews (same newsFor + eight-item cap as server); experiment observation adapter owns the schedule, policy receives only public news. Report-only fallback is supported but not used for G4.',
    `${checks[0] ? 'PASS' : 'FAIL'} G4.1 reads-news profit > ignore: ${wins}/${seeds.length} (${(100 * winRate).toFixed(1)}%), ties=${ties}, losses=${seeds.length - wins - ties} (target 55–70%, ties stay in denominator)`,
    `${checks[1] ? 'PASS' : 'FAIL'} G4.2 median paired symmetric W${weeks} value-share fold <=2x (zero/zero=1, one zero=Infinity)`,
    ...sensitivities.map(row => `${row.pass ? 'PASS' : 'FAIL'} ${row.arm}: ${row.fold.toFixed(4)}x`),
    'Demand variants rebase five households as one (count/5, demand*4 or *6, envelope*5): exact aggregate +/-20%, unchanged wallets. Effective category beta +/-20%; supplier beta unchanged. GDD B-5 also names lambda/price, not tested by this task.',
    medianTable(rows),
  ].join('\n') }
}

function summary(controlRows: Row[]): string {
  const content = loadContent('an-phu-m1')
  const seeds = [...new Set(controlRows.map(row => row.seed))].sort((a, b) => a - b)
  const started = performance.now()
  const rows = runInformation(seeds, content)
  const result = evaluate(rows)
  // The existing CLI creates this directory/manifest before calling summary; never relabel its events-off control rows.
  const directory = new URL('../../results/g4-information/', import.meta.url)
  const controlManifest = z.object({ name: z.literal('g4-information'), gitCommit: z.string(), contractsVersion: z.string(),
    contentVersion: z.string(), startedAt: z.string(), node: z.string(),
  }).parse(JSON.parse(readFileSync(new URL('manifest.json', directory), 'utf8')))
  writeFileSync(new URL('events-on.csv', directory), toCsv(rows))
  writeFileSync(new URL('events-on-manifest.json', directory), JSON.stringify({ ...controlManifest, seeds, weeks: 12,
    arms: informationArms.map(arm => arm.id), models: informationArms.map(arm => arm.model), events: 'on',
    elapsedMs: Math.round(performance.now() - started), source: 'events-on.csv', control: 'rows.csv (events off)',
    seat, priceIndexBps: 10_000, baseCoverDays: BASE_COVER_DAYS, newsStepDays: NEWS_STEP_DAYS,
    observation: 'current owner-projection marketNews, eight-item cap; policy never receives schedule',
    demandRebase: 'count/5, demand*4 or *6, envelope*5; exact aggregate +/-20%',
    checks: result.checks, wins: result.wins, ties: result.ties, sensitivities: result.sensitivities,
  }, (_key, value) => typeof value === 'number' && !Number.isFinite(value) ? String(value) : value, 2) + '\n')
  return result.text + '\nArtifacts: events-on.csv + events-on-manifest.json are G4 evidence; rows.csv + manifest.json are explicitly events-off controls (runner has no Arm.events).'
}

const experiment: Experiment = {
  name: 'g4-information', seeds: Array.from({ length: 50 }, (_, index) => index + 1), weeks: 12,
  arms: [{ ...informationArms[0], id: 'events-off-control' }], summary,
}
export default experiment
