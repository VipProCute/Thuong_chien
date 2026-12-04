import { expect, it } from 'vitest'
import { ContentSchema, MatchStateSchema, WeeklyReportSchema, fixtureBetaContent, fixtureContentMini, fixtureMatchConfig } from '@tc/contracts'
import { makeResolveWeek } from '../src/round.ts'
import { marketModels, type MarketModel } from '../src/market/index.ts'
import { createInitialState, startMatch } from '../src/setup.ts'
import { scoreFinalMatch } from '../src/scoring.ts'
import { validateCommands, type RoundOperations } from '../src/validate.ts'

const categories = ['C07', 'C01']
const content = ContentSchema.parse({ ...fixtureContentMini,
  scoringTargets: { equityVnd: 1_000_000_000, cumulativeProfitVnd: 500_000_000, marketShareBps: 1250 },
  scoringV2: { costOfCapitalBps: 1000, seatPar: categories.flatMap(categoryId => ([1, 2, 3] as const).map(occupancy => ({
    regionId: 'industrial', categoryId, occupancy, profitVnd: categoryId === 'C01' ? 10400 : occupancy === 1 ? 2600 : 5200,
  }))) },
  categories: [...fixtureContentMini.categories, { ...fixtureContentMini.categories[0], id: 'C01' }],
  skus: [...fixtureContentMini.skus, { ...fixtureContentMini.skus[0], id: 'target', categoryId: 'C01' }],
  suppliers: [{ ...fixtureContentMini.suppliers[0], offers: [...fixtureContentMini.suppliers[0].offers,
    { ...fixtureContentMini.suppliers[0].offers[0], skuId: 'target' }] }],
  cohorts: fixtureContentMini.cohorts.map(row => ({ ...row, weeklyDemandUnits: { C07: 1, C01: 1 }, weeklyEnvelopeVnd: { C07: 12000, C01: 12000 } })),
  sector: { ...fixtureBetaContent.sector!, profiles: categories.map(categoryId => ({
    ...fixtureBetaContent.sector!.profiles[0], categoryId,
  })) },
})
const config = { ...fixtureMatchConfig, seed: 316, marketModel: 'silent' }
const model: MarketModel = { ...marketModels['logit-v1'], id: 'silent', outletReorderDay: () => [],
  sellOutDay: ({ carry }) => ({ sales: [], unmet: [], carry }) }
const operations: RoundOperations = { sector: { quotes: [{ companyId: 'a', targetCategoryId: 'C01', day: 1,
  refitVnd: 0, storageVnd: 0, openingStockVnd: 0, twoWeekOperatingVnd: 0,
  regionalFitBps: 10000, returnRetentionBps: 10000, paybackWeeks: 1 }] } }

it('ERROR scoring-v2 round records historical seats through a real sector switch and publishes only at FINISHED seed=316 week=12', () => {
  const companies = [{ id: 'a', name: 'A', profile: 'PLAYER' as const }, { id: 'b', name: 'B', profile: 'PLAYER' as const }]
  let state = startMatch(createInitialState(config, content, companies), companies.map(company => ({
    companyId: company.id, regionId: 'industrial', categoryId: 'C07',
  })), content, 30000, { initialRecognitionBps: 10000 })
  const resolve = makeResolveWeek({ silent: model }, operations)
  const before = structuredClone(content)
  for (let round = 1; round <= 12; round++) {
    const input = { ...state, round, phase: 'PREPARE' as const, phaseDeadline: 30000 }
    const validation = validateCommands(input, 'a', round === 1 ? [
      { type: 'SWITCH_SECTOR', targetCategoryId: 'C01' },
      { type: 'PLACE_PO', supplierId: 'noodle_supplier', skuId: 'target', qty: 10 },
    ] : [], content, config, operations)
    expect(validation.rejected, `ERROR scoring-v2 switch seed=316 week=${round}`).toEqual([])
    const result = resolve(input, validation.accepted, config, content)
    expect(resolve(JSON.parse(JSON.stringify(input)), validation.accepted, config, content)).toEqual(result)
    state = MatchStateSchema.parse(JSON.parse(JSON.stringify(result.state)))
    expect(state.scoring!.weeks).toHaveLength(round)
    const week = state.scoring!.weeks.at(-1)!
    for (const company of state.companies) expect(week.companies.find(row => row.companyId === company.id)).toMatchObject({
      regionId: company.regionId, categoryId: company.id === 'a' && round >= 2 ? 'C01' : 'C07',
    })
    for (const report of result.reports!) {
      expect(WeeklyReportSchema.parse(JSON.parse(JSON.stringify(report)))).toEqual(report)
      if (round < 12) expect(report).not.toHaveProperty('finalResult')
      else {
        expect(report.finalResult!.rankings).toEqual(scoreFinalMatch({ state, targets: content.scoringTargets!,
          companies: state.scoring!.companies, weeks: state.scoring!.weeks,
          scoringV2: content.scoringV2!, startingCashVnd: content.startingCashVnd }))
        expect(report.finalResult!.rankings.find(row => row.companyId === 'a')!.v2!.parProfitVnd).toBe(2300)
        expect(report.finalResult!.rankings.find(row => row.companyId === 'b')!.v2!.parProfitVnd).toBe(650)
      }
    }
  }
  expect(state.scoring!.weeks[0].companies[0].categoryId).toBe('C07')
  expect(content).toEqual(before)
})
