import { ContentSchema, SignedMoneyVndSchema, type Content, type MarketNews } from '@tc/contracts'
import { eventSchedule, newsFor } from '@tc/sim-core'
import { median, medianTable, runExperiment, type Arm, type Experiment, type Row } from '../experiment.ts'
import { matchConfig, playerCommands, type PlayerOptions } from '../match.ts'

export const seat = { regionId: 'industrial', categoryId: 'C07' } // Same default seat as G2/G3 and the plan CLI.
export const BASE_COVER_DAYS = 14 // G2/G3 safety stock stays intact even when demand falls.
export const NEWS_STEP_DAYS = 7 // assumption: at most one extra week avoids overbuying for a short surge.
export const WARNING_FRACTION = 0.25 // assumption: risk only a quarter buffer on an unconfirmed warning.
export const NEWS_PRICE_STEP_BPS = 500 // assumption: one preset step monetises UP demand or defends DOWN sales.
export const MIN_SEASON_WEEKS = 3 // assumption: narrow seasonal reactions after the two-week threshold overshot G4.1 at 72%.

// Only public direction, scope and countdown; repeated headlines do not stack.
export function newsPlan(news: readonly MarketNews[], ownSeat = seat, leadTimeDays = 0) {
  let up = 0, down = 0, buffer = 0
  for (const item of news) {
    if (!item.regionIds.includes(ownSeat.regionId) || !item.categoryIds.includes(ownSeat.categoryId)
      || (item.kind === 'SEASON' && item.weeksLeft < MIN_SEASON_WEEKS)
      || (item.kind === 'EVENT' && item.weeksLeft === 0)) continue
    const weight = item.kind === 'WARNING' ? WARNING_FRACTION : 1
    if (item.demandDirection === 'UP') {
      up = Math.max(up, item.kind !== 'WARNING' ? 1 : 0)
      // WARNING's zero countdown means unconfirmed, not expired; buy only a fractional buffer.
      buffer = Math.max(buffer, weight * Math.min(NEWS_STEP_DAYS,
        item.kind === 'WARNING' ? NEWS_STEP_DAYS : Math.max(0, item.weeksLeft * 7 - leadTimeDays)))
    }
    if (item.demandDirection === 'DOWN') down = Math.max(down, item.kind !== 'WARNING' ? 1 : 0)
  }
  return { coverDays: BASE_COVER_DAYS + (down ? 0 : buffer), indexBps: 10_000 + (up - down) * NEWS_PRICE_STEP_BPS }
}

export function informationPlayer(readsNews: boolean, observeNews?: (round: number) => readonly MarketNews[]): PlayerOptions {
  return { ...seat, policy: (state, content, previous) => {
    const player = state.companies.find(company => company.profile === 'PLAYER')!
    const ownReport = previous?.companyId === player.id && previous.round === state.round - 1 ? previous : undefined
    if (readsNews) {
      const lead = Math.max(0, ...content.skus.filter(sku => sku.categoryId === player.categoryId).map(sku =>
        content.suppliers.find(supplier => supplier.offers.some(offer => offer.skuId === sku.id))
          ?.offers.find(offer => offer.skuId === sku.id)?.leadTimeDays ?? 0))
      const news = observeNews?.(state.round) ?? (ownReport?.marketNews ?? []).map(item =>
        item.kind !== 'WARNING' ? { ...item, weeksLeft: Math.max(0, item.weeksLeft - 1) } : item)
      const plan = newsPlan(news, { regionId: player.regionId!, categoryId: player.categoryId! }, lead)
      return [
        ...(state.round === 1 || player.policies.priceIndexBps !== plan.indexBps
          ? [{ type: 'SET_PRICE_INDEX' as const, indexBps: plan.indexBps }] : []),
        ...playerCommands(state, content, ownReport, plan.coverDays),
      ]
    }
    return [
      ...(state.round === 1 ? [{ type: 'SET_PRICE_INDEX' as const, indexBps: 10_000 }] : []),
      ...playerCommands(state, content, ownReport, BASE_COVER_DAYS),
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
  { id: 'reads-news', model: 'logit-v2', playerForMatch: (seed, content) => {
    const config = matchConfig(seed, content, 'logit-v2', undefined, 'on')
    const schedule = eventSchedule(config, content)
    // Match the server's current-round public projection without exposing the schedule to the policy.
    return informationPlayer(true, round => newsFor(config, content, schedule, round).slice(0, 8))
  } },
  ...(['beta', 'demand'] as const).flatMap(parameter => [0.8, 1.2].map(factor => ({
    id: `${parameter}-${factor}`, model: 'logit-v2', player: informationPlayer(false),
    content: (content: Content) => sensitivityContent(content, parameter, factor),
  }))),
]

export function runInformation(seeds: number[], base: Content, weeks = 12): Row[] {
  return runExperiment({ ...experiment, seeds, weeks }, base).rows
}

export function evaluate(rows: Omit<Row, 'events'>[], weeks = 12) {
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
    `G4 seeds=${seeds.join(',')} (${seeds.length}), weeks=${weeks}, logit-v2, events=on, ${seat.regionId}/${seat.categoryId}, ignore price=100`,
    `Rule: safety cover=${BASE_COVER_DAYS}; UP adds <=${NEWS_STEP_DAYS} days capped by confirmed weeksLeft*7 minus max own supplier lead, WARNING buffer x${WARNING_FRACTION}; active EVENT, plus SEASON with >=${MIN_SEASON_WEEKS} weeks left, are confirmed; confirmed UP/DOWN price +/-${NEWS_PRICE_STEP_BPS / 100}%, reset on expiry; DOWN never cuts safety stock; MIXED ignored; no schedule access.`,
    'Report fallback ages EVENT/SEASON countdown by one week; WARNING zero means unconfirmed. Overlapping UP/DOWN confirmed news cancels price and keeps baseline cover.',
    'Observation: current-round owner-projection marketNews (same newsFor + eight-item cap as server); experiment observation adapter owns the schedule, policy receives only public news. Report-only fallback is supported but not used for G4.',
    `${checks[0] ? 'PASS' : 'FAIL'} G4.1 reads-news profit > ignore: ${wins}/${seeds.length} (${(100 * winRate).toFixed(1)}%), ties=${ties}, losses=${seeds.length - wins - ties} (target 55–70%, ties stay in denominator)`,
    `${checks[1] ? 'PASS' : 'FAIL'} G4.2 median paired symmetric W${weeks} value-share fold <=2x (zero/zero=1, one zero=Infinity)`,
    ...sensitivities.map(row => `${row.pass ? 'PASS' : 'FAIL'} ${row.arm}: ${row.fold.toFixed(4)}x`),
    'Demand variants rebase five households as one (count/5, demand*4 or *6, envelope*5): exact aggregate +/-20%, unchanged wallets. Effective category beta +/-20%; supplier beta unchanged. GDD B-5 also names lambda/price, not tested by this task.',
    medianTable(rows),
  ].join('\n') }
}

const experiment: Experiment = {
  name: 'g4-information', seeds: Array.from({ length: 50 }, (_, index) => index + 1), weeks: 12,
  events: 'on', arms: informationArms, summary: rows => evaluate(rows).text,
}
export default experiment
