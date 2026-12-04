import { describe, expect, it } from 'vitest'
import { RiskCompanyStateSchema, RiskIncidentSchema, type RiskContent, type RiskMatchState } from '@tc/contracts'
import { betaTech } from '../../content/src/beta-tech.ts'
import {
  resolveHazards, scheduleHazards, type HazardContext, type HazardEffect, type HazardScheduleInput,
} from '../src/risk/hazards.ts'
import { createRng, seedFor } from '../src/rng/index.ts'

type Event = RiskMatchState['hazardSchedule'][number]
const content: RiskContent['hazards'] = {
  events: [
    { id: 'storm_flood', name: 'Bão ngập', scope: 'REGION', days: [2, 4], routeCapacityCutBps: 5000 },
    { id: 'warehouse_flood', name: 'Ngập kho', scope: 'WAREHOUSE', inventoryLossCapBps: 1500 },
    { id: 'power_outage', name: 'Mất điện', scope: 'REGION', days: [1, 2], affectsStorage: ['chilled', 'frozen'] },
    { id: 'datacenter_outage', name: 'Sự cố hạ tầng', scope: 'COMPANY', days: [1, 3], needs: 'vendor_app', orderCapacityCutBps: 4000, manualMode: true, disablesAutomation: true, stopsNewD2cOrders: true },
  ],
  seasonWindowRounds: 6, seasonEveryRounds: 26, warningLeadRounds: 1, warningHitBps: 7000,
  earlyProtectionRounds: 3, majorEventCooldownRounds: 4, directLossCapBpsOfPositiveEquity: 1000,
}
function event(hazardId: Event['hazardId'] = 'storm_flood', round = 5): Event {
  return {
    id: `event-${hazardId}`, hazardId, startsDay: (round - 1) * 7,
    durationDays: hazardId === 'storm_flood' ? 4 : hazardId === 'datacenter_outage' ? 3 : hazardId === 'power_outage' ? 2 : 1,
    scope: hazardId === 'warehouse_flood' ? { kind: 'WAREHOUSE', companyId: 'C01', regionId: 'R01', warehouseId: 'W01' }
      : hazardId === 'datacenter_outage' ? { kind: 'COMPANY', companyId: 'C01' } : { kind: 'REGION', regionId: 'R01' },
  }
}
function context(hazardId: Event['hazardId'] = 'storm_flood', round = 5): HazardContext {
  const ids = ['C01', 'C02', 'C03']
  return {
    round, matchWeeks: 52, tutorial: false, content: structuredClone(content),
    state: {
      settings: { disruptionEnabled: true, cyberEnabled: true, hazardsEnabled: true, peace: false },
      companies: ids.map(companyId => ({
        companyId, lastCardRound: null, shieldThroughRound: 0, lastMajorIncidentRound: null,
        counterWindow: { resolveRound: round, equipmentThroughRound: round - 1, counters: [] },
        incidents: [], insurance: { enabled: false, coveredRound: null, averageInventoryCostVnd: 0, premiumVnd: 0, claims: [] },
      })),
      hazardSchedule: [event(hazardId, round)], seasonWindows: [], cardResolutions: [],
    },
    companies: ids.map((companyId, i) => ({
      companyId, equityVnd: 1_000_000_000, cashVnd: 200_000_000, mandatoryObligationsVnd: 20_000_000,
      regionIds: [i === 2 ? 'R02' : 'R01'], routes: [{ routeId: i === 2 ? 'T02' : 'T01', regionId: i === 2 ? 'R02' : 'R01' }],
      warehouses: [{ warehouseId: 'W01', regionId: i === 2 ? 'R02' : 'R01' }],
      inventory: [{ lotId: 'lot-a', regionId: i === 2 ? 'R02' : 'R01', warehouseId: 'W01', storage: 'ambient', qty: 1000, costVnd: 100_000_000 }],
      hasVendorApp: true, recoveryEffects: [],
    })),
    impacts: ids.slice(0, hazardId === 'warehouse_flood' || hazardId === 'datacenter_outage' ? 1 : 2).map(companyId => ({
      eventId: `event-${hazardId}`, companyId, affectedWeeklyVolumePacks: 700,
      inventoryLossBps: hazardId === 'warehouse_flood' ? 10000 : hazardId === 'power_outage' ? 5000 : 0,
      recoveryFeeVnd: 0, storeHoursCutBps: hazardId === 'power_outage' ? 2000 : 0,
    })),
  }
}
function scheduleInput(round = 5): HazardScheduleInput {
  return {
    seed: 17, round, matchWeeks: 52, tutorial: false, settings: context().state.settings,
    candidates: [{ event: event('storm_flood', round), occurrenceBps: 7000 }],
  }
}
function asIncident(effect: HazardEffect, lostVolumePacks = 0): RiskMatchState['companies'][number]['incidents'][number] {
  return RiskIncidentSchema.parse({
    id: `incident-${effect.eventId}`, source: { kind: 'HAZARD', hazardId: effect.hazardId, eventId: effect.eventId },
    scope: effect.scope, startedDay: effect.startedDay, endsDayExclusive: effect.endsDayExclusive,
    affectedWeeklyVolumePacks: effect.affectedWeeklyVolumePacks, lostVolumePacks,
    lostStockPacks: effect.lostStockPacks, exposedStockCostVnd: effect.exposedStockCostVnd,
    lostStockCostVnd: effect.lostStockCostVnd, recoveryFeeVnd: effect.recoveryFeeVnd, directLossCapVnd: effect.directLossCapVnd,
  })
}
function equip(ctx: HazardContext, family: 'Backup/DR' | 'Cloud', star: 1 | 2 | 3, reductionBps: number) {
  ctx.state.companies[0].counterWindow.counters.push({ family, star })
  ctx.companies[0].recoveryEffects.push({ family, reductionBps })
}
function addHistory(ctx: HazardContext, round: number, damaging = true) {
  ctx.state.companies[0].incidents.push(RiskIncidentSchema.parse({
    id: 'old-cyber', source: { kind: 'CYBER', threat: 'network_incident' }, scope: { kind: 'COMPANY', companyId: 'C01' },
    startedDay: (round - 1) * 7, endsDayExclusive: (round - 1) * 7 + 1,
    affectedWeeklyVolumePacks: 100, lostVolumePacks: damaging ? 1 : 0,
    lostStockPacks: 0, exposedStockCostVnd: 0, lostStockCostVnd: 0, recoveryFeeVnd: 0, directLossCapVnd: 0,
  }))
}

describe('hazard scheduling', () => {
  it('ERROR 26-week matches use the same scheduling seam seed=17 week=5', () => {
    expect(scheduleHazards({ ...scheduleInput(), matchWeeks: 26 })).toEqual(scheduleHazards(scheduleInput()))
    expect(resolveHazards({ ...context(), matchWeeks: 26 })).toEqual(resolveHazards(context()))
  })
  it('ERROR explicit probability and isolated RNG replay seed=17 week=5', () => {
    const input = scheduleInput()
    const copy = structuredClone(input)
    const expected = createRng(seedFor(17, 'risk.hazards.schedule:event-storm_flood', 5)).nextInt(10000) < 7000
    expect(scheduleHazards(input)).toEqual(expected ? [event()] : [])
    for (let i = 0; i < 8; i++) createRng(seedFor(17, 'risk.cyber', 5)).nextU32()
    expect(scheduleHazards(input)).toEqual(scheduleHazards(copy))
    expect(input).toEqual(copy)
    input.candidates[0].occurrenceBps = 0
    expect(scheduleHazards(input)).toEqual([])
    input.candidates[0].occurrenceBps = 10000
    expect(scheduleHazards(input)).toEqual([event()])
  })

  it('ERROR canonical candidates and exact explicit twelve-week scenario seed=17 week=5', () => {
    const input = scheduleInput()
    input.matchWeeks = 12
    input.candidates[0].occurrenceBps = 10000
    expect(scheduleHazards(input)).toHaveLength(1)
    input.candidates.push({ event: event('power_outage'), occurrenceBps: 7000 })
    const result = scheduleHazards(input)
    input.candidates.reverse()
    expect(scheduleHazards(input)).toEqual(result)
    expect(result.some(row => row.id === 'event-storm_flood')).toBe(true)
  })

  it('ERROR scenario switches and early protection seed=17 week=3', () => {
    for (const flag of ['tutorial', 'peace', 'hazardsEnabled'] as const) {
      const input = scheduleInput()
      if (flag === 'tutorial') input.tutorial = true
      else input.settings[flag] = flag === 'peace'
      expect(scheduleHazards(input)).toEqual([])
    }
    for (const round of [1, 2, 3]) {
      const input = scheduleInput()
      input.round = round
      input.candidates = []
      expect(scheduleHazards(input)).toEqual([])
    }
  })

  it('ERROR malformed schedule timing scope probability seed=17 week=52', () => {
    const invalid: ((input: HazardScheduleInput) => void)[] = [
      input => { input.seed = -1 }, input => { input.seed = 2 ** 32 },
      input => { input.candidates[0].occurrenceBps = 10001 },
      input => { input.candidates[0].occurrenceBps = 0.5 },
      input => { input.candidates.push(structuredClone(input.candidates[0])) },
      input => { input.candidates[0].event.startsDay = 20 },
      input => { input.candidates[0].event.startsDay += 7 },
      input => { input.candidates[0].event.durationDays = 1 },
      input => { input.candidates[0].event.scope = { kind: 'COMPANY', companyId: 'C01' } },
      input => { input.round = 13; input.matchWeeks = 12; input.candidates = [] },
      input => { input.round = 12; input.matchWeeks = 12; input.candidates[0].event.startsDay = 83 },
    ]
    for (const change of invalid) {
      const input = scheduleInput()
      change(input)
      expect(() => scheduleHazards(input)).toThrow()
    }
    const final = scheduleInput(52)
    final.candidates[0].event.startsDay = 360
    final.candidates[0].occurrenceBps = 10000
    expect(scheduleHazards(final)[0].startsDay + 4).toBe(364)
  })
})

describe('hazard directives', () => {
  it('ERROR inventory-helper valuation retains a partial lot remainder seed=17 week=5', () => {
    const input = context('warehouse_flood')
    input.companies[0].inventory = [{ lotId: 'fractional', regionId: 'R01', warehouseId: 'W01', storage: 'ambient',
      qty: 100, costVnd: 1099, unitCostVnd: 10 }]
    const effect = resolveHazards(input).effects[0]
    expect(effect.stockLosses).toEqual([{ lotId: 'fractional', lostPacks: 15, lostCostVnd: 150 }])
    expect(effect.lostStockCostVnd).toBe(150)
    input.companies[0].inventory[0].costVnd = 999
    expect(() => resolveHazards(input)).toThrow('Lot cost must cover its whole-pack unit costs')
  })
  it('ERROR N01 regional equality no NPC exemption and immutable replay seed=17 week=5', () => {
    const ctx = context()
    const copy = structuredClone(ctx)
    const result = resolveHazards(ctx)
    expect(result.effects.map(row => row.companyId)).toEqual(['C01', 'C02'])
    expect(result.effects[0]).toMatchObject({ routeCapacityCutBps: 5000, startedDay: 28, endsDayExclusive: 32, majorIncidentRound: 5 })
    expect(result.effects[1]).toEqual({ ...result.effects[0], companyId: 'C02' })
    expect(ctx).toEqual(copy)
    ctx.companies.reverse()
    ctx.state.companies.reverse()
    ctx.impacts.reverse()
    expect(resolveHazards(ctx)).toEqual(result)
    result.effects.forEach(row => expect(asIncident(row, 200).lostVolumePacks).toBe(200))
    expect(result.effects[0]).not.toHaveProperty('lostRevenueVnd')
    expect(result.effects[0]).not.toHaveProperty('payoutVnd')
  })

  it('ERROR N01 route identity rather than all regional traffic seed=17 week=5', () => {
    const ctx = context()
    ctx.state.hazardSchedule[0].scope = { kind: 'ROUTE', regionId: 'R01', routeId: 'T01' }
    ctx.companies[1].routes[0].routeId = 'other-route'
    ctx.impacts = ctx.impacts.slice(0, 1)
    expect(resolveHazards(ctx).effects.map(row => row.companyId)).toEqual(['C01'])
  })

  it('ERROR current contracts forbid scheduled events in the early-protection window seed=17 week=3', () => {
    for (const round of [1, 2, 3]) expect(() => resolveHazards(context('storm_flood', round))).toThrow()
  })

  it('ERROR quiet rounds tutorial peace and disabled hazards seed=17 week=3', () => {
    for (const round of [1, 2, 3]) {
      const ctx = context('storm_flood', round)
      ctx.state.hazardSchedule = []
      ctx.impacts = []
      expect(resolveHazards(ctx)).toEqual({ effects: [], skipped: [] })
    }
    for (const flag of ['tutorial', 'peace', 'hazardsEnabled'] as const) {
      const ctx = context()
      if (flag === 'tutorial') ctx.tutorial = true
      else ctx.state.settings[flag] = flag === 'peace'
      expect(resolveHazards(ctx)).toEqual({ effects: [], skipped: [] })
    }
    expect(resolveHazards(context('storm_flood', 4)).effects).toHaveLength(2)
  })

  it('ERROR N02 flood only its warehouse capped to 15 percent cost and packs seed=17 week=5', () => {
    const ctx = context('warehouse_flood')
    ctx.companies[0].warehouses.push({ warehouseId: 'W02', regionId: 'R01' })
    ctx.companies[0].inventory.push({ ...ctx.companies[0].inventory[0], lotId: 'lot-b', warehouseId: 'W02' })
    const [effect] = resolveHazards(ctx).effects
    expect(effect).toMatchObject({ companyId: 'C01', exposedStockCostVnd: 100_000_000,
      lostStockPacks: 150, lostStockCostVnd: 15_000_000, directLossCapVnd: 100_000_000,
      startedDay: 28, endsDayExclusive: 29, recoveryFeeVnd: 0 })
    expect(effect.stockLosses).toEqual([{ lotId: 'lot-a', lostPacks: 150, lostCostVnd: 15_000_000 }])
    expect(asIncident(effect).lostStockCostVnd).toBe(15_000_000)
    ctx.impacts[0].inventoryLossBps = 500
    expect(resolveHazards(ctx).effects[0].lostStockCostVnd).toBe(5_000_000)
    ctx.state.companies[0].insurance.enabled = true
    expect(resolveHazards(ctx).effects[0].lostStockCostVnd).toBe(5_000_000)
  })

  it('ERROR power spoils only regional company-owned chilled and frozen lots seed=17 week=5', () => {
    const ctx = context('power_outage')
    const company = ctx.companies[0]
    company.regionIds.push('R02')
    const base = company.inventory[0]
    company.inventory.push(
      { ...base, lotId: 'cold-warehouse', storage: 'chilled' },
      { ...base, lotId: 'frozen-shelf', warehouseId: null, storage: 'frozen' },
      { ...base, lotId: 'fresh-shelf', warehouseId: null, storage: 'fresh' },
      { ...base, lotId: 'cold-other-region', warehouseId: null, regionId: 'R02', storage: 'chilled' },
    )
    const result = resolveHazards(ctx)
    const effect = result.effects[0]
    expect(effect.stockLosses.map(row => row.lotId)).toEqual(['cold-warehouse', 'frozen-shelf'])
    expect(effect).toMatchObject({ exposedStockCostVnd: 200_000_000, lostStockCostVnd: 100_000_000,
      lostStockPacks: 1000, storeHoursCutBps: 2000, routeCapacityCutBps: 0, orderCapacityCutBps: 0 })
    expect(result.effects[1].stockLosses).toEqual([])
    expect(asIncident(effect).source).toMatchObject({ hazardId: 'power_outage' })
  })

  it.each([0, 1, 2, 3] as const)('ERROR N03 DC Backup duration once star=%i seed=17 week=5', star => {
    const ctx = context('datacenter_outage')
    if (star > 0) {
      const backup = betaTech.families.find(family => family.id === 'backup_dr')!
      if (backup.kind !== 'PASSIVE') throw new Error('Backup must be passive')
      const reduction = backup.stars[star - 1].effects.find(effect => effect.metric === 'data_loss')!.value
      equip(ctx, 'Backup/DR', star as 1 | 2 | 3, reduction)
    }
    const [effect] = resolveHazards(ctx).effects
    expect(effect.endsDayExclusive - effect.startedDay).toBe([3, 3, 2, 1][star])
    expect(effect).toMatchObject({ manualMode: true, disablesAutomation: true, stopsNewD2cOrders: true,
      orderCapacityCutBps: 4000, lostStockCostVnd: 0, lostStockPacks: 0, recoveryFeeVnd: 0 })
    // The host applies 40% to orders in the reduced interval, not a second Backup discount.
    const lostOrders = (effect.endsDayExclusive - effect.startedDay) * 100 * effect.orderCapacityCutBps / 10000
    expect(asIncident(effect, lostOrders).lostVolumePacks).toBe([120, 120, 80, 40][star])
  })

  it('ERROR N03 Cloud explicit coefficient composed before one ceil no software immunity seed=17 week=5', () => {
    const ctx = context('datacenter_outage')
    equip(ctx, 'Backup/DR', 1, 3000)
    // Forced test coefficient only; not a calibrated Cloud default.
    equip(ctx, 'Cloud', 1, 5000)
    expect(resolveHazards(ctx).effects[0].endsDayExclusive).toBe(30)
    ctx.companies[0].recoveryEffects.reverse()
    expect(resolveHazards(ctx).effects[0].endsDayExclusive).toBe(30)
    ctx.companies[0].hasVendorApp = false
    expect(resolveHazards(ctx)).toEqual({ effects: [], skipped: [{ eventId: 'event-datacenter_outage', companyId: 'C01', code: 'NO_VENDOR_APP' }] })
    const storm = context()
    equip(storm, 'Backup/DR', 3, 9000)
    equip(storm, 'Cloud', 3, 9000)
    expect(resolveHazards(storm).effects[0].endsDayExclusive).toBe(32)
  })

  it('ERROR financial cap stock before fees and mandatory headroom seed=17 week=5', () => {
    const ctx = context('warehouse_flood')
    ctx.companies[0].equityVnd = 100_000_000
    ctx.impacts[0].recoveryFeeVnd = 8_000_000
    let effect = resolveHazards(ctx).effects[0]
    expect(effect).toMatchObject({ directLossCapVnd: 10_000_000, lostStockCostVnd: 10_000_000, recoveryFeeVnd: 0, lostStockPacks: 100 })
    ctx.impacts[0].inventoryLossBps = 500
    effect = resolveHazards(ctx).effects[0]
    expect(effect).toMatchObject({ lostStockCostVnd: 5_000_000, recoveryFeeVnd: 5_000_000 })
    ctx.companies[0].cashVnd = 23_000_000
    effect = resolveHazards(ctx).effects[0]
    expect(effect).toMatchObject({ lostStockCostVnd: 5_000_000, recoveryFeeVnd: 3_000_000 })
    expect(asIncident(effect).lostStockCostVnd).toBe(5_000_000)
    for (const equity of [0, -100, Number.MIN_SAFE_INTEGER]) {
      ctx.companies[0].equityVnd = equity
      expect(resolveHazards(ctx).effects[0]).toMatchObject({ directLossCapVnd: 0, lostStockCostVnd: 0, recoveryFeeVnd: 0 })
    }
    ctx.companies[0].equityVnd = 1_000_000_000
    ctx.companies[0].cashVnd = 19_000_000
    expect(resolveHazards(ctx).effects[0]).toMatchObject({ lostStockPacks: 50, lostStockCostVnd: 5_000_000, recoveryFeeVnd: 0 })
  })

  it.each(['warehouse_flood', 'power_outage'] as const)('ERROR R10 #3 %s stock loss independent of cash and reservations seed=17 week=5', hazardId => {
    const ctx = context(hazardId)
    ctx.companies[0].inventory[0].storage = 'chilled'
    ctx.impacts[0].inventoryLossBps = 1500
    ctx.impacts[0].recoveryFeeVnd = 8_000_000
    for (const [cashVnd, recoveryFeeVnd] of [[200_000_000, 8_000_000], [23_000_000, 3_000_000], [20_000_000, 0], [19_000_000, 0], [0, 0]]) {
      ctx.companies[0].cashVnd = cashVnd
      const copy = structuredClone(ctx)
      const [effect] = resolveHazards(ctx).effects
      expect(effect).toMatchObject({ lostStockPacks: 150, lostStockCostVnd: 15_000_000,
        directLossCapVnd: 100_000_000, recoveryFeeVnd })
      expect(effect.stockLosses).toEqual([{ lotId: 'lot-a', lostPacks: 150, lostCostVnd: 15_000_000 }])
      expect(asIncident(effect).lostStockCostVnd).toBe(15_000_000)
      expect(ctx).toEqual(copy)
    }
  })

  it.each(['warehouse_flood', 'power_outage'] as const)('ERROR R10 #4 %s aggregate severity survives fragmentation and financial cap seed=17 week=5', hazardId => {
    const ctx = context(hazardId)
    const company = ctx.companies[0]
    company.cashVnd = 0
    company.inventory[0] = { ...company.inventory[0], storage: 'chilled', qty: 100, costVnd: 10_000_000 }
    ctx.impacts[0].inventoryLossBps = 1500
    for (const [equityVnd, lostPacks] of [[1_000_000_000, 15], [10_000_000, 10]]) {
      company.equityVnd = equityVnd
      const whole = resolveHazards(ctx).effects[0]
      const fragmented = structuredClone(ctx)
      fragmented.companies[0].inventory = Array.from({ length: 100 }, (_, i) => ({
        ...company.inventory[0], lotId: `lot-${String(i).padStart(3, '0')}`, qty: 1, costVnd: 100_000,
      }))
      const copy = structuredClone(fragmented)
      const [effect] = resolveHazards(fragmented).effects
      expect(effect).toMatchObject({ lostStockPacks: lostPacks, lostStockCostVnd: whole.lostStockCostVnd,
        exposedStockCostVnd: whole.exposedStockCostVnd, recoveryFeeVnd: 0 })
      expect(effect.lostStockPacks).toBe(whole.lostStockPacks)
      expect(effect.stockLosses).toEqual(fragmented.companies[0].inventory.slice(0, lostPacks).map(lot => ({
        lotId: lot.lotId, lostPacks: 1, lostCostVnd: 100_000,
      })))
      expect(asIncident(effect).lostStockCostVnd).toBe(lostPacks * 100_000)
      expect(fragmented).toEqual(copy)
      fragmented.companies[0].inventory.reverse()
      expect(resolveHazards(fragmented).effects[0]).toEqual(effect)
    }
  })

  it('ERROR largest severity remainder wins before lot-id tie breaks seed=17 week=5', () => {
    const ctx = context('warehouse_flood')
    const base = ctx.companies[0].inventory[0]
    ctx.companies[0].inventory = [1, 5, 4].map((qty, i) => ({
      ...base, lotId: `lot-${i}`, qty, costVnd: qty * 100,
    }))
    const [effect] = resolveHazards(ctx).effects
    expect(effect.stockLosses).toEqual([{ lotId: 'lot-1', lostPacks: 1, lostCostVnd: 100 }])
    expect(asIncident(effect).lostStockCostVnd).toBe(100)
  })

  it('ERROR aggregate severity rounding respects exposed flood value cap with mixed costs seed=17 week=5', () => {
    const ctx = context('warehouse_flood')
    const base = ctx.companies[0].inventory[0]
    ctx.companies[0].inventory = [
      { ...base, qty: 10, costVnd: 1900 },
      { ...base, lotId: 'lot-b', qty: 10, costVnd: 100 },
    ]
    const [effect] = resolveHazards(ctx).effects
    expect(effect.stockLosses).toEqual([
      { lotId: 'lot-a', lostPacks: 1, lostCostVnd: 190 },
      { lotId: 'lot-b', lostPacks: 1, lostCostVnd: 10 },
    ])
    expect(asIncident(effect).lostStockCostVnd).toBe(200)
    expect(effect.lostStockCostVnd).toBeLessThanOrEqual(300)
  })

  it('ERROR whole packs and uneven lot-cost remainder never cross a cap seed=17 week=5', () => {
    const ctx = context('warehouse_flood')
    const lot = ctx.companies[0].inventory[0]
    lot.qty = 20
    lot.costVnd = 101
    ctx.companies[0].equityVnd = 140
    let effect = resolveHazards(ctx).effects[0]
    expect(effect.stockLosses).toEqual([{ lotId: 'lot-a', lostPacks: 2, lostCostVnd: 10 }])
    ctx.companies[0].equityVnd = 150
    effect = resolveHazards(ctx).effects[0]
    expect(effect.stockLosses).toEqual([{ lotId: 'lot-a', lostPacks: 3, lostCostVnd: 15 }])
    expect(BigInt(effect.lostStockCostVnd) * 10000n <= BigInt(effect.exposedStockCostVnd) * 1500n).toBe(true)
    expect(lot.costVnd - effect.lostStockCostVnd).toBe(86)
    lot.qty = 1
    expect(resolveHazards(ctx).effects[0].lostStockPacks).toBe(0)
  })

  it('ERROR deterministic lot allocation independent of supplied array order seed=17 week=5', () => {
    const ctx = context('warehouse_flood')
    ctx.companies[0].equityVnd = 160_000_000
    ctx.companies[0].inventory.push({ ...ctx.companies[0].inventory[0], lotId: 'lot-b' })
    const result = resolveHazards(ctx)
    expect(result.effects[0].stockLosses).toEqual([
      { lotId: 'lot-a', lostPacks: 150, lostCostVnd: 15_000_000 },
      { lotId: 'lot-b', lostPacks: 10, lostCostVnd: 1_000_000 },
    ])
    ctx.companies[0].inventory.reverse()
    expect(resolveHazards(ctx)).toEqual(result)
  })

  it('ERROR N04 shared cyber cooldown uses history and permits exactly four-round spacing seed=17 week=8', () => {
    const ctx = context('warehouse_flood', 8)
    addHistory(ctx, 5)
    expect(resolveHazards(ctx)).toEqual({ effects: [], skipped: [
      { eventId: 'event-warehouse_flood', companyId: 'C01', code: 'COOLDOWN', lastMajorIncidentRound: 5 },
    ] })
    const ready = context('warehouse_flood', 9)
    addHistory(ready, 5)
    const [effect] = resolveHazards(ready).effects
    expect(effect.majorIncidentRound).toBe(9)
    const risk = structuredClone(ready.state.companies[0])
    risk.incidents.push(asIncident(effect))
    risk.lastMajorIncidentRound = 9
    expect(RiskCompanyStateSchema.safeParse(risk).success).toBe(true)
    const harmless = context('warehouse_flood', 8)
    addHistory(harmless, 5, false)
    expect(resolveHazards(harmless).effects).toHaveLength(1)
    harmless.state.companies[0].lastMajorIncidentRound = 7
    expect(resolveHazards(harmless).skipped[0].code).toBe('COOLDOWN')
  })

  it('ERROR same-round different perils reserve shared cooldown in canonical order seed=17 week=5', () => {
    const ctx = context('warehouse_flood')
    ctx.state.hazardSchedule.push(event('datacenter_outage'))
    ctx.impacts.push({ ...ctx.impacts[0], eventId: 'event-datacenter_outage', inventoryLossBps: 0 })
    const result = resolveHazards(ctx)
    expect(result.effects.map(row => row.hazardId)).toEqual(['datacenter_outage'])
    expect(result.skipped[0].code).toBe('COOLDOWN')
    ctx.state.hazardSchedule.reverse()
    ctx.impacts.reverse()
    expect(resolveHazards(ctx)).toEqual(result)
  })

  it('ERROR no duplicate writeoff or active same-peril overlap seed=17 week=5', () => {
    const ctx = context('warehouse_flood')
    const effect = resolveHazards(ctx).effects[0]
    ctx.state.companies[0].incidents.push(asIncident(effect))
    expect(resolveHazards(ctx)).toEqual({ effects: [], skipped: [{ eventId: effect.eventId, companyId: 'C01', code: 'ALREADY_RESOLVED' }] })
    const active = context('datacenter_outage')
    active.impacts[0].affectedWeeklyVolumePacks = 0
    const first = event('datacenter_outage')
    active.state.hazardSchedule.push({ ...first, id: 'later-event', startsDay: first.startsDay + 1 })
    active.impacts.push({ ...active.impacts[0], eventId: 'later-event' })
    expect(resolveHazards(active).skipped[0].code).toBe('ACTIVE_INCIDENT')
  })

  it('ERROR zero-cost stock not destroyed twice by nonmajor directives seed=17 week=5', () => {
    const ctx = context('power_outage')
    ctx.companies[0].inventory[0].storage = 'chilled'
    ctx.companies[0].inventory[0].costVnd = 0
    ctx.impacts.forEach(row => { row.inventoryLossBps = 10000; row.affectedWeeklyVolumePacks = 0; row.storeHoursCutBps = 0 })
    const next = { ...event('power_outage'), id: 'later-event', startsDay: 30 }
    ctx.state.hazardSchedule.push(next)
    ctx.impacts.push(...ctx.impacts.map(row => ({ ...row, eventId: next.id })))
    const effects = resolveHazards(ctx).effects.filter(row => row.companyId === 'C01')
    expect(effects.map(row => row.lostStockPacks)).toEqual([1000, 0])
  })

  it('ERROR events only start once current week and recover across week boundary seed=17 week=12', () => {
    const ctx = context('storm_flood', 12)
    ctx.matchWeeks = 12
    ctx.state.hazardSchedule[0].startsDay = 80
    expect(resolveHazards(ctx).effects[0].endsDayExclusive).toBe(84)
    ctx.state.hazardSchedule[0].startsDay = 81
    expect(() => resolveHazards(ctx)).toThrow('match duration')
    const across = context()
    across.state.hazardSchedule[0].startsDay = 34
    expect(resolveHazards(across).effects[0].endsDayExclusive).toBe(38)
    const next = context('storm_flood', 6)
    next.state.hazardSchedule = across.state.hazardSchedule
    next.impacts = []
    expect(resolveHazards(next).effects).toEqual([])
    const final = context('datacenter_outage', 52)
    final.state.hazardSchedule[0].startsDay = 361
    expect(resolveHazards(final).effects[0].endsDayExclusive).toBe(364)
  })

  it('ERROR malformed contextual inputs rejected without mutating caller seed=17 week=5', () => {
    const invalid: ((ctx: HazardContext) => void)[] = [
      ctx => { ctx.companies[0].equityVnd = Number.MAX_SAFE_INTEGER + 1 },
      ctx => { ctx.companies[0].cashVnd = -1 },
      ctx => { ctx.companies[0].inventory[0].qty = 0.5 },
      ctx => { ctx.companies[0].inventory[0].costVnd = Number.MAX_SAFE_INTEGER + 1 },
      ctx => { ctx.impacts[0].inventoryLossBps = 10001 },
      ctx => { ctx.impacts[0].recoveryFeeVnd = 0.1 },
      ctx => { ctx.companies[0].regionIds.push('R01') },
      ctx => { ctx.companies[0].inventory.push(structuredClone(ctx.companies[0].inventory[0])) },
      ctx => { ctx.companies.pop() },
      ctx => { ctx.companies[1].companyId = 'C01' },
      ctx => { ctx.companies[0].warehouses[0].regionId = 'R02' },
      ctx => { ctx.companies[0].inventory[0].warehouseId = 'missing' },
      ctx => { ctx.state.hazardSchedule[0].scope = { kind: 'WAREHOUSE', regionId: 'R01', warehouseId: 'missing', companyId: 'C01' } },
      ctx => { ctx.impacts.push(structuredClone(ctx.impacts[0])) },
      ctx => { ctx.impacts[0].companyId = 'C03' },
      ctx => { ctx.impacts = [] },
      ctx => { ctx.state.companies[0].counterWindow.equipmentThroughRound = 5 },
      ctx => { ctx.companies[0].recoveryEffects.push({ family: 'Cloud', reductionBps: 1000 }) },
      ctx => { ctx.state.companies[0].counterWindow.counters.push({ family: 'Cloud', star: 1 }) },
      ctx => { ctx.state.companies[0].lastMajorIncidentRound = 6 },
      ctx => { ctx.content.events[1] = structuredClone(ctx.content.events[0]) },
    ]
    for (const change of invalid) {
      const ctx = context('warehouse_flood')
      change(ctx)
      const copy = structuredClone(ctx)
      expect(() => resolveHazards(ctx)).toThrow()
      expect(ctx).toEqual(copy)
    }
    const stockOnStorm = context()
    stockOnStorm.impacts[0].inventoryLossBps = 1
    expect(() => resolveHazards(stockOnStorm)).toThrow('Only flood and power')
    const storeHoursOnStorm = context()
    storeHoursOnStorm.impacts[0].storeHoursCutBps = 1
    expect(() => resolveHazards(storeHoursOnStorm)).toThrow('only for power')
    const unknownRegion = context()
    unknownRegion.state.hazardSchedule[0].scope = { kind: 'REGION', regionId: 'missing' }
    unknownRegion.impacts = []
    expect(() => resolveHazards(unknownRegion)).toThrow('Unknown hazard region')
    const unknownRoute = context()
    unknownRoute.state.hazardSchedule[0].scope = { kind: 'ROUTE', regionId: 'R01', routeId: 'missing' }
    unknownRoute.impacts = []
    expect(() => resolveHazards(unknownRoute)).toThrow('Unknown hazard route')
    expect(() => resolveHazards({ ...context(), unexpected: true } as HazardContext)).toThrow()
  })

  it('ERROR safe-integer maxima and aggregate overflow rejection seed=17 week=5', () => {
    const ctx = context('warehouse_flood')
    const max = Number.MAX_SAFE_INTEGER
    ctx.companies[0].equityVnd = max
    ctx.companies[0].cashVnd = max
    ctx.companies[0].inventory[0].qty = max
    ctx.companies[0].inventory[0].costVnd = max
    const effect = resolveHazards(ctx).effects[0]
    const cap = Number(BigInt(max) / 10n)
    expect(effect.directLossCapVnd).toBe(cap)
    expect(effect.lostStockPacks).toBe(cap)
    expect(effect.lostStockCostVnd).toBe(cap)
    expect(asIncident(effect).lostStockCostVnd).toBe(cap)
    ctx.companies[0].inventory.push({ ...ctx.companies[0].inventory[0], lotId: 'lot-b' })
    expect(() => resolveHazards(ctx)).toThrow('overflow')
    const packsOverflow = context('power_outage')
    const lot = packsOverflow.companies[0].inventory[0]
    lot.qty = max
    lot.costVnd = 0
    lot.storage = 'chilled'
    packsOverflow.companies[0].inventory.push({ ...lot, lotId: 'lot-b' })
    packsOverflow.impacts[0].inventoryLossBps = 10000
    expect(() => resolveHazards(packsOverflow)).toThrow('overflow')
  })
})
