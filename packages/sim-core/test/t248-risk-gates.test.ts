import { describe, expect, it } from 'vitest'
import { ContentSchema, MatchStateSchema, WeeklyReportSchema, fixtureContentMini, fixtureMatchConfig, isBalanced,
  type Command, type MatchState, type TechOwnedProduct } from '@tc/contracts'
import { betaRisk } from '../../content/src/beta-risk.ts'
import { betaTech } from '../../content/src/beta-tech.ts'
import { createInitialState, startMatch, type RiskSetup } from '../src/setup.ts'
import { makeResolveWeek } from '../src/round.ts'
import { marketModels } from '../src/market/index.ts'
import { riskOpening, validateCommands, type RoundOperations } from '../src/validate.ts'
import { resolveDisruptionCards } from '../src/risk/cards.ts'
import { getCyberCounterEffects } from '../src/risk/defenses.ts'
import { trustPenaltyActive } from '../src/risk/intelligence.ts'
import { applyPlatformEffects } from '../src/tech/platform.ts'

const config = { ...fixtureMatchConfig, seed: 11, stateRules: 'v2' as const }
const content = ContentSchema.parse({ ...fixtureContentMini, risk: betaRisk, tech: betaTech,
  roles: fixtureContentMini.roles.map(row => row.role === 'warehouse' ? { ...row, dailyCapacity: 10 } : row) })
const seats = [{ id: 'a', name: 'A', profile: 'PLAYER' as const },
  { id: 'b', name: 'B', profile: 'PLAYER' as const }, { id: 'c', name: 'C', profile: 'PLAYER' as const }]
const settings = { disruptionEnabled: true, cyberEnabled: false, hazardsEnabled: true, peace: false }
const operations: RoundOperations = { risk: {
  inventoryAverages: Array.from({ length: 12 }, (_, index) => seats.map(seat => ({
    companyId: seat.id, round: index + 1, averageInventoryCostVnd: 1_000_000,
  }))).flat(),
  hazards: {
    warehouse_flood: { inventoryLossBps: 10000, recoveryFeeVnd: 0, storeHoursCutBps: 0 },
    storm_flood: { inventoryLossBps: 0, recoveryFeeVnd: 0, storeHoursCutBps: 0 },
    datacenter_outage: { inventoryLossBps: 0, recoveryFeeVnd: 0, storeHoursCutBps: 0 },
  },
} }
const models = { 'logit-v1': { ...marketModels['logit-v1'], outletReorderDay: () => [],
  sellOutDay: () => ({ sales: [], unmet: [], carry: {} }) } }
const resolve = makeResolveWeek(models, operations)

function opening(candidates: RiskSetup['candidates'] = []) {
  const state = startMatch(createInitialState(config, content, seats, { settings, candidates }),
    seats.map(seat => ({ companyId: seat.id, regionId: 'industrial', categoryId: 'C07' })), content, 30000)
  state.gtOrders = []
  state.inventoryLots.forEach(lot => { lot.expiryDay = 100 })
  state.companies.forEach(company => {
    company.workforce.filter(row => row.role === 'warehouse').forEach(row => { row.headcount = 1 })
  })
  return state
}
function play(input: MatchState, round: number, drafts: Record<string, Command[]> = {}) {
  const state = structuredClone(input)
  state.round = round; state.phase = 'PREPARE'; state.phaseDeadline = 30000
  state.techState!.companies.forEach(row => { row.shop.week = round })
  const commands = seats.flatMap(seat => {
    const validated = validateCommands(state, seat.id, drafts[seat.id] ?? [], content, config, operations)
    expect(validated.rejected, `ERROR T248 draft seed=11 week=${round}`).toEqual([])
    return validated.accepted
  })
  state.phase = 'LOCKED'; state.phaseDeadline = null
  const result = resolve(state, commands, config, content)
  expect(result.ledger.every(isBalanced), `ERROR T248 ledger seed=11 week=${round}`).toBe(true)
  expect(MatchStateSchema.parse(result.state), `ERROR T248 schema seed=11 week=${round}`).toEqual(result.state)
  expect(resolve(JSON.parse(JSON.stringify(state)), commands, config, content),
    `ERROR T248 replay seed=11 week=${round}`).toEqual(result)
  return result
}
function equipment(state: MatchState, ids: string[], star: 1 | 2 | 3 = 1) {
  const gear = state.techState!.companies.find(row => row.companyId === 'b')!
  gear.products = ids.map(productId => {
    const product = betaTech.products.find(row => row.id === productId)!
    const price = betaTech.families.find(row => row.id === product.familyId)!.basePriceVnd
    return { productId, familyId: product.familyId, vendorId: product.vendorId, stars: star,
      purchasePaymentsVnd: [1, 2, 3].slice(0, star).map(multiplier => price * multiplier),
      equipped: true, lastUpkeepWeek: 0, suspendedFromWeek: null, arrears: [] } satisfies TechOwnedProduct
  })
  gear.everOwnedActiveFamilies = ids.includes('misa_dms') ? ['dms'] : []
  const paid = gear.products.reduce((sum, row) => sum + row.purchasePaymentsVnd.reduce((a, b) => a + b, 0), 0)
  const balances = state.ledgerBalances.find(row => row.companyId === 'b')!.balances
  balances.tech_asset = paid; balances.cash -= paid
  state.companies.find(row => row.id === 'b')!.cash -= paid
}
function demand(state: MatchState, companyId: string) {
  for (let day = 50; day <= 56; day++) state.gtOrders.push({ id: `demand_${companyId}_${day}`, companyId,
    outletId: 'gt_factory_01', clusterId: 'factory_gate', skuId: 'noodle_cup', qty: 10, remainingQty: 10,
    wholesalePriceVnd: 10000, shelfPriceVnd: 12000, orderedDay: 49, deliveryDay: day, receivableDays: 14 })
}
function delivered(result: ReturnType<typeof play>, companyId: string) {
  return result.ledger.filter(row => row.companyId === companyId && row.cause === 'Giao hàng GT')
    .flatMap(row => row.lines).filter(row => row.account === 'revenue').reduce((sum, row) => sum + row.credit, 0) / 10000
}
const malware = { type: 'PLAY_DISRUPTION_CARD', cardId: 'malware', targetCompanyId: 'b' } satisfies Command

describe('S17', () => {
  it('S17 ERROR Camera AI 3 uses 80 percent and composed theft defenses stop at 85 percent seed=11 week=8', () => {
    const camera = betaTech.families.find(row => row.id === 'camera_ai')!
    if (camera.kind !== 'PASSIVE') throw new Error('ERROR S17 Camera fixture seed=11 week=8')
    const effects = camera.stars[2].effects
    const bases = { repeatCustomers: 0, retentionBps: 0, theftLossVnd: 10000,
      digitalInfrastructureCostVnd: 0, syncLatencyUnits: 0 }
    expect(applyPlatformEffects(effects, bases, betaTech.rules.caps).theftLossVnd).toBe(2000)
    for (const theftLossVnd of [0, 1, 10000, Number.MAX_SAFE_INTEGER]) {
      const result = applyPlatformEffects([...effects, ...effects], { ...bases, theftLossVnd }, betaTech.rules.caps)
      expect(result.theftLossVnd).toBe(Number(BigInt(theftLossVnd) * 1500n / 10000n))
      expect(result.theftLossVnd).toBeGreaterThanOrEqual(0)
    }
  })
})

describe('A04', () => {
  it('A04 ERROR shared-round competing real cards cannot stack past 25 percent or spend mandatory cash seed=11 week=8', () => {
    const state = opening()
    const target = state.companies.find(row => row.id === 'b')!
    const wages = target.workforce.reduce((sum, row) => sum + row.headcount * row.weeklyWageVnd, 0)
    const rent = content.regions.find(row => row.id === 'industrial')!.weeklyRentVnd
    target.cash = wages + rent + 1
    state.ledgerBalances.find(row => row.companyId === 'b')!.balances.cash = target.cash
    const hit = play(state, 8, { a: [malware], c: [malware] })
    const resolutions = hit.state.riskState!.cardResolutions
    expect(resolutions.filter(row => row.outcome === 'SUCCEEDED')).toHaveLength(1)
    expect(resolutions.filter(row => row.outcome === 'REFUNDED')).toHaveLength(1)
    const own = hit.state.riskState!.companies.find(row => row.companyId === 'b')!
    expect(own.incidents).toHaveLength(1)
    expect(own.incidents[0].affectedWeeklyVolumePacks).toBe(70)
    expect(own.incidents[0].lostVolumePacks).toBeGreaterThan(0)
    expect(own.incidents[0].lostVolumePacks).toBeLessThanOrEqual(17)
    expect(own.incidents[0].recoveryFeeVnd).toBe(1)
    expect(hit.state.companies.find(row => row.id === 'b')!.cash).toBe(0)
    expect(hit.state.payables.filter(row => row.companyId === 'b')).toEqual([])
    const funded = opening(); demand(funded, 'b')
    const baseline = play(funded, 8), disrupted = play(funded, 8, { a: [malware], c: [malware] })
    expect(delivered(baseline, 'b')).toBe(70)
    expect(delivered(disrupted, 'b')).toBeLessThan(delivered(baseline, 'b'))
    expect(delivered(baseline, 'b') - delivered(disrupted, 'b')).toBeLessThanOrEqual(17)
  })
})

describe('A06', () => {
  it('A06 ERROR SOC2 trace fines attacker three card costs without paying target seed=11 week=8', () => {
    const state = opening()
    equipment(state, ['bkav_soc_siem'], 2)
    const hit = play(state, 8, { a: [malware] })
    expect(hit.state.riskState!.cardResolutions[0].traced).toBe(true)
    const fine = hit.ledger.filter(row => row.cause === 'risk.card.trace')
    expect(fine).toHaveLength(1)
    expect(fine[0].companyId).toBe('a')
    expect(fine[0].lines.filter(row => row.account === 'logistics').reduce((sum, row) => sum + row.debit, 0)).toBe(24_000_000)
    expect(fine[0].lines.filter(row => row.account === 'cash').reduce((sum, row) => sum + row.credit, 0)).toBe(24_000_000)
    expect(hit.ledger.filter(row => row.companyId === 'b' && row.cause.startsWith('risk.card.'))
      .flatMap(row => row.lines).some(row => row.account === 'cash' && row.debit > 0)).toBe(false)
  })
  it('A06 ERROR traced SOC2 attacker is named in every public report with a weeks 9 and 10 trace window seed=11 week=8', () => {
    const state = opening()
    state.companies[0].name = 'Doanh nghiệp bị truy vết'
    equipment(state, ['bkav_soc_siem'], 2)
    let hit = play(state, 8, { a: [malware] })
    expect(hit.state.riskState!.cardResolutions[0].traced).toBe(true)
    for (const report of hit.reports!) {
      const notices = report.marketNews!.filter(row => row.id.startsWith('risk_trace_'))
      expect(notices).toHaveLength(1)
      expect(notices[0].text).toContain(state.companies[0].name)
      expect(notices[0].text).not.toContain('bkav')
      expect(WeeklyReportSchema.safeParse(report).success).toBe(true)
    }
    // Applied dealer reorders are covered separately by t326-trace-trust.test.ts.
    for (const round of [8, 9, 10, 11]) {
      if (round > 8) hit = play(JSON.parse(JSON.stringify(hit.state)), round)
      expect(trustPenaltyActive(hit.state.riskState!, 'a', round, betaRisk)).toBe(round === 9 || round === 10)
      expect(trustPenaltyActive(hit.state.riskState!, 'c', round, betaRisk)).toBe(false)
      if (round > 8) expect(hit.reports!.flatMap(report => report.marketNews!)
        .filter(row => row.id.startsWith('risk_trace_'))).toEqual([])
    }
  })

  it('A06 ERROR untraced attack publishes no actor notice seed=11 week=8', () => {
    const hit = play(opening(), 8, { a: [malware] })
    expect(hit.state.riskState!.cardResolutions[0].traced).toBe(false)
    expect(hit.reports!.flatMap(report => report.marketNews!)
      .filter(row => row.id.startsWith('risk_trace_'))).toEqual([])
  })
})

describe('N01', () => {
  it('N01 ERROR regional storm cuts equal human and NPC transport and replays identically seed=11 week=8', () => {
    const state = opening([{ occurrenceBps: 10000, event: { id: 'storm', hazardId: 'storm_flood', startsDay: 49,
      durationDays: 4, scope: { kind: 'REGION', regionId: 'industrial' } } }])
    state.companies.find(row => row.id === 'b')!.profile = 'COST_LEADER'
    demand(state, 'a'); demand(state, 'b')
    const baseline = structuredClone(state); baseline.riskState!.hazardSchedule = []
    const off = play(baseline, 8), hit = play(state, 8)
    const incidents = hit.state.riskState!.companies.slice(0, 2).map(row => row.incidents[0])
    expect(incidents.map(row => row.lostVolumePacks)).toEqual([20, 20])
    expect(delivered(off, 'a')).toBe(70)
    expect(delivered(hit, 'a')).toBe(50)
    expect(delivered(hit, 'a')).toBe(delivered(hit, 'b'))
  })
})

describe('N02', () => {
  it('N02 ERROR shared-round insurance cancel and reenrol cannot claim above actual lost cost or pay twice seed=11 week=9', () => {
    const setup: RiskSetup['candidates'] = [{ occurrenceBps: 10000, event: { id: 'flood', hazardId: 'warehouse_flood',
      startsDay: 28, durationDays: 1, scope: { kind: 'WAREHOUSE', companyId: 'a', warehouseId: 'warehouse_a', regionId: 'industrial' } } }]
    let state = play(opening(setup), 4, { a: [{ type: 'SET_INVENTORY_INSURANCE', enabled: true }] }).state
    const uninsured = play(opening(setup), 5)
    expect(uninsured.state.riskState!.companies[0].insurance.claims).toEqual([])
    const ledger = [] as ReturnType<typeof play>['ledger']
    for (let round = 5; round <= 9; round++) {
      const result = play(state, round, round === 6 ? { a: [{ type: 'SET_INVENTORY_INSURANCE', enabled: false }] }
        : round === 8 ? { a: [{ type: 'SET_INVENTORY_INSURANCE', enabled: true }] } : {})
      ledger.push(...result.ledger); state = result.state
      const claim = state.riskState!.companies[0].insurance.claims[0]
      expect(claim.paidDay).toBe(round < 7 ? null : 42)
    }
    const own = state.riskState!.companies[0]
    expect(own.incidents).toHaveLength(1); expect(own.insurance.claims).toHaveLength(1)
    const incident = own.incidents[0], claim = own.insurance.claims[0]
    expect(incident.lostStockCostVnd).toBeGreaterThan(0)
    expect(incident.lostStockCostVnd * 10000).toBeLessThanOrEqual(incident.exposedStockCostVnd * 1500)
    expect(claim.coveredLostCostVnd).toBe(incident.lostStockCostVnd)
    expect(claim.payoutVnd).toBe(Number(BigInt(incident.lostStockCostVnd) * 8000n / 10000n))
    expect(claim.dueDay - claim.incurredDay).toBe(14)
    const payments = ledger.filter(row => row.cause === 'risk.insurance.payout')
    expect(payments).toHaveLength(1)
    const payout = payments[0].lines.filter(row => row.account === 'cash').reduce((sum, row) => sum + row.debit, 0)
    const stockCost = ledger.filter(row => row.cause === 'risk.hazard.stock').flatMap(row => row.lines)
      .filter(row => row.account === 'inventory').reduce((sum, row) => sum + row.credit, 0)
    expect(payout).toBe(claim.payoutVnd); expect(payout).toBeLessThan(stockCost)
    expect(ledger.filter(row => row.cause.startsWith('risk.')).flatMap(row => row.lines)
      .some(row => row.account === 'revenue')).toBe(false)
  })
})

describe('V06', () => {
  it.each(['PLAYER', 'COST_LEADER'] as const)('V06 ERROR Bkav3 residual applies to a correctly countered real malware card target=%s seed=11 week=8', profile => {
    const state = opening()
    state.companies.find(row => row.id === 'b')!.profile = profile
    equipment(state, ['bkav_backup_dr', 'bkav_ngfw', 'bkav_soc_siem'])
    demand(state, 'b')
    const baseline = play(state, 8), hit = play(state, 8, { a: [malware] })
    expect(hit.state.riskState!.cardResolutions[0].outcome).toBe('SUCCEEDED')
    const incident = hit.state.riskState!.companies.find(row => row.companyId === 'b')!.incidents[0]
    expect(incident.endsDayExclusive - incident.startedDay).toBe(3)
    expect(incident.lostVolumePacks).toBe(12)
    expect(incident.recoveryFeeVnd).toBe(betaRisk.cards.find(row => row.id === malware.cardId)!.recoveryFeeVnd)
    expect(delivered(baseline, 'b')).toBe(70)
    expect(delivered(baseline, 'b') - delivered(hit, 'b')).toBe(12)
    const unequipped = play(state, 8, { a: [malware], b: [{ type: 'UNEQUIP_TECH', productId: 'bkav_ngfw' }] })
    expect(unequipped.state.riskState!.companies.find(row => row.companyId === 'b')!.incidents[0].lostVolumePacks).toBe(12)
    const noTier = structuredClone(state)
    noTier.techState!.companies.find(row => row.companyId === 'b')!.products
      .find(row => row.familyId === 'ngfw')!.equipped = false
    expect(play(noTier, 8, { a: [malware] }).state.riskState!.companies
      .find(row => row.companyId === 'b')!.incidents[0].lostVolumePacks).toBe(13)
  })

  it('V06 ERROR vendor effects require the correct counter and recover once without changing prevention seed=11 week=8', () => {
    const state = opening()
    state.round = 8
    state.techState!.companies.forEach(row => { row.shop.week = 8 })
    const base = riskOpening(state, config, content, operations)
    const vendorEffects = betaTech.vendors.find(row => row.id === 'bkav')!.thresholds[3].effects
    const resolveCard = (family: 'NGFW' | 'SOC/SIEM' | 'EDR', vendor = true) => {
      const ctx = structuredClone(base)
      ctx.state.companies.find(row => row.companyId === 'b')!.counterWindow.counters = [{ family, star: 1 }]
      const company = ctx.companies.find(row => row.companyId === 'b')!
      company.counterEffects = getCyberCounterEffects({ round: 8, content: betaTech,
        counterWindow: ctx.state.companies.find(row => row.companyId === 'b')!.counterWindow,
        vendorEffects, cloudCounterEffects: [] })
      return resolveDisruptionCards({ ...ctx, companies: ctx.companies.map(row => ({ ...row,
        vendorEffects: row.companyId === 'b' && vendor ? vendorEffects : [] })), seed: 11,
        plays: [{ id: 'vendor_probe', attackerCompanyId: 'a', command: malware }] })
    }
    const wrong = resolveCard('NGFW').effects[0]
    expect(wrong.capacityCutBps).toBe(5000)
    expect(wrong.endsDayExclusive - wrong.startedDay).toBe(3)
    const right = resolveCard('SOC/SIEM').effects[0]
    expect(right.capacityCutBps).toBe(3000)
    expect(right.endsDayExclusive - right.startedDay).toBe(2)
    const withoutVendor = resolveCard('SOC/SIEM', false).effects[0]
    expect(withoutVendor.endsDayExclusive - withoutVendor.startedDay).toBe(3)
    expect(Math.floor(70 * right.capacityCutBps * 2 / 70_000)).toBe(6)
    expect(right.recoveryFeeVnd).toBe(betaRisk.cards.find(row => row.id === malware.cardId)!.recoveryFeeVnd)
    expect(resolveCard('SOC/SIEM').state.cardResolutions).toEqual(resolveCard('SOC/SIEM', false).state.cardResolutions)
    expect(resolveCard('EDR').state.cardResolutions).toEqual(resolveCard('EDR', false).state.cardResolutions)
  })

  it.each([0, 3, 6, 70, 7000, Number.MAX_SAFE_INTEGER])('V06 ERROR vendor card mitigation preserves the global floor packs=%i seed=11 week=8', affected => {
    const state = opening()
    state.round = 8
    state.techState!.companies.forEach(row => { row.shop.week = 8 })
    const ctx = riskOpening(state, config, content, operations)
    ctx.state.companies.find(row => row.companyId === 'b')!.counterWindow.counters = [{ family: 'SOC/SIEM', star: 3 }]
    const company = ctx.companies.find(row => row.companyId === 'b')!
    company.affectedWeeklyVolumePacks.malware = affected
    company.counterEffects = [{ family: 'SOC/SIEM', stage: 'recovery', reductionBps: 10000 }]
    const vendorEffects = betaTech.vendors.find(row => row.id === 'bkav')!.thresholds[3].effects
      .map(effect => ({ ...effect, value: effect.metric === 'residual_cyber_loss' ? 9700 : 8500 }))
    const effect = resolveDisruptionCards({ ...ctx, companies: ctx.companies.map(row => ({ ...row,
      vendorEffects: row.companyId === 'b' ? vendorEffects : [] })), seed: 11,
      plays: [{ id: 'vendor_cap', attackerCompanyId: 'a', command: malware }] }).effects[0]
    const days = effect.endsDayExclusive - effect.startedDay
    const cap = BigInt(affected) / 4n
    const noDefense = BigInt(affected) * 5000n * 3n / 70_000n
    const base = noDefense < cap ? noDefense : cap
    const requested = BigInt(affected) * BigInt(effect.capacityCutBps) * BigInt(days) / 70_000n
    const actual = requested < cap ? requested : cap
    expect(actual).toBeGreaterThanOrEqual((base * 300n + 9999n) / 10000n)
    expect(actual).toBeLessThanOrEqual(cap)
    expect(effect.capacityCutBps).toBeLessThanOrEqual(5000)
    expect(days).toBeGreaterThanOrEqual(1)
  })
})

describe('N03', () => {
  it.each([null, 0, 1, 2, 3] as const)('N03 ERROR shared datacenter outage has one duration reduction and no lost-revenue posting arm=%s seed=11 week=8', star => {
    const state = opening([{ occurrenceBps: 10000, event: { id: 'dc', hazardId: 'datacenter_outage', startsDay: 49,
      durationDays: 3, scope: { kind: 'COMPANY', companyId: 'b' } } }])
    if (star !== null) equipment(state, star === 0 ? ['misa_dms'] : ['misa_dms', 'bkav_backup_dr'], star || 1)
    demand(state, 'b')
    const baseline = structuredClone(state); baseline.riskState!.hazardSchedule = []
    const off = play(baseline, 8), hit = play(state, 8)
    const incidents = hit.state.riskState!.companies.find(row => row.companyId === 'b')!.incidents
    if (star === null) {
      expect(incidents).toEqual([]); expect(hit.ledger).toEqual(off.ledger)
    } else {
      expect(incidents).toHaveLength(1)
      expect(incidents[0].endsDayExclusive - incidents[0].startedDay).toBe([3, 3, 2, 1][star])
      expect(incidents[0].lostVolumePacks).toBe([12, 12, 8, 4][star])
      expect(incidents[0].lostStockCostVnd).toBe(0)
      expect(delivered(off, 'b')).toBe(70)
      expect(delivered(off, 'b') - delivered(hit, 'b')).toBe(incidents[0].lostVolumePacks)
    }
    expect(hit.ledger.filter(row => row.cause.startsWith('risk.')).flatMap(row => row.lines)
      .some(row => row.account === 'revenue')).toBe(false)
  })
})
