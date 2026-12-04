import { describe, expect, it } from 'vitest'
import {
  CompanyProfileSchema, MatchStateSchema, fixtureMatchConfig, isBalanced,
  type Command, type MatchState,
} from '@tc/contracts'
import { anPhuBeta as content } from '../../content/src/an-phu-beta.ts'
import { createInitialState, startMatch } from '../src/setup.ts'
import { makeResolveWeek } from '../src/round.ts'
import { marketModels } from '../src/market/index.ts'
import { roundCommands } from '../src/run-round.ts'
import { validateCommands } from '../src/validate.ts'
import { seatAvailable, sectorStorageAvailable } from '../src/sector.ts'
import { scoreFinalMatch } from '../src/scoring.ts'
import { choiceNeeds } from '../src/market/models/choice.ts'
import { advancePantryDay } from '../src/market/models/pantry.ts'
import { createRng } from '../src/rng/index.ts'
import type { ShelfSale } from '../src/market/types.ts'

const config = { ...fixtureMatchConfig, seed: 322, weeks: 52 as const, stateRules: 'v2' as const,
  marketModel: 'logit-v3', priceMath: 'integer' as const, capacityRule: 'neutral' as const,
  events: 'off' as const, contentVersion: content.contentVersion }
const player = { id: 'player', name: 'Player', profile: 'PLAYER' as const }
const prepare = (state: MatchState, round: number): MatchState =>
  ({ ...state, round, phase: 'PREPARE', phaseDeadline: 30_000 })
const saved = (state: MatchState) => MatchStateSchema.parse(JSON.parse(JSON.stringify(state)))
const opening = (categoryId = 'C07', regionId = 'industrial') => startMatch(
  createInitialState(config, content, [player]), [{ companyId: player.id, regionId, categoryId }], content, 30_000)
function accepted(state: MatchState, commands: Command[]) {
  const validation = validateCommands(state, player.id, commands, content, config)
  expect(validation.rejected, `ERROR T322 validation seed=322 week=${state.round}`).toEqual([])
  expect(roundCommands(state, config, content, new Map([[player.id, commands]]))).toEqual(validation.accepted)
  return validation.accepted
}
const resolve = makeResolveWeek(marketModels)
function check(result: ReturnType<typeof resolve>) {
  expect(result.ledger.every(isBalanced), `ERROR T322 ledger seed=322 week=${result.state.round}`).toBe(true)
  expect(saved(result.state)).toEqual(result.state)
  for (const company of result.state.companies) {
    const balances = result.state.ledgerBalances.find(row => row.companyId === company.id)!.balances
    expect(balances.cash).toBe(company.cash)
    expect(balances.inventory).toBe(result.state.inventoryLots.filter(lot => lot.owner.kind === 'COMPANY' && lot.owner.companyId === company.id)
      .reduce((sum, lot) => sum + lot.qty * lot.unitCostVnd + lot.costRemainderVnd, 0))
    expect(0 - balances.payable).toBe(result.state.payables.filter(row => row.companyId === company.id).reduce((sum, row) => sum + row.outstandingVnd, 0))
  }
}
function po(categoryId: string): Command {
  const sku = content.skus.find(row => row.categoryId === categoryId)!
  const supplier = content.suppliers.find(row => row.offers.some(offer => offer.skuId === sku.id))!
  const offer = supplier.offers.find(row => row.skuId === sku.id)!
  return { type: 'PLACE_PO', supplierId: supplier.id, skuId: sku.id, qty: offer.moq }
}

describe('T322 command-driven Beta market gates', () => {
  it('M00 ERROR eight same-sector seats share outlets but not assets and cannot start twice seed=322 week=1', () => {
    for (const humans of [1, 4, 8]) {
      const seats = Array.from({ length: 8 }, (_, index) => ({ id: index ? `seat_${index}` : player.id,
        name: `Seat ${index}`, profile: index < humans ? 'PLAYER' as const : CompanyProfileSchema.options[index]! }))
      const initial = createInitialState(config, content, seats)
      const picks = seats.map(row => ({ companyId: row.id, regionId: 'industrial', categoryId: 'C07' }))
      expect(initial.companies.every(row => row.regionId === null && row.categoryId === null)).toBe(true)
      expect(initial.inventoryLots).toEqual([])
      const started = startMatch(initial, picks, content, 30_000)
      expect(startMatch(saved(initial), picks, content, 30_000)).toEqual(started)
      expect(initial.inventoryLots).toEqual([])
      expect(new Set(started.inventoryLots.map(row => row.id)).size).toBe(started.inventoryLots.length)
      for (const company of started.companies) {
        expect(company.partnerOutletIds).toEqual(started.companies[0]!.partnerOutletIds)
        expect(company.cash).toBe(content.startingCashVnd)
        const stock = started.inventoryLots.filter(row => row.owner.kind === 'COMPANY' && row.owner.companyId === company.id)
        expect(stock.length).toBeGreaterThan(0)
        expect(stock.every(row => row.location.kind === 'WAREHOUSE' && row.location.companyId === company.id)).toBe(true)
      }
      expect(() => startMatch(saved(started), picks, content, 30_000)).toThrow('Match is not in SETUP')
      if (humans === 8) {
        const commands = accepted(started, [{ type: 'SET_PRICE_INDEX', indexBps: 9500 }])
        const result = resolve(started, commands, config, content)
        check(result)
        expect(result.reports).toHaveLength(8)
        for (const report of result.reports!) {
          expect(report.competitors).toHaveLength(7)
          expect(report.competitors.every(row => Object.keys(row).sort().join(',') ===
            'activeOutletCount,categoryId,companyId,marketShareBps,name,observedPrices,regionId')).toBe(true)
        }
        expect(() => startMatch(saved(result.state), picks, content, 30_000)).toThrow('Match is not in SETUP')
      }
    }
  }, 60_000)

  it('M01 ERROR eight competitors and unranked local sectors share finite wallets independent of company order seed=322 week=1', () => {
    const seats = Array.from({ length: 8 }, (_, index) => ({ ...player, id: index ? `seat_${index}` : player.id }))
    const state = startMatch(createInitialState(config, content, seats), seats.map(row => ({ companyId: row.id,
      regionId: 'industrial', categoryId: 'C07' })), content, 30_000)
    const draft: Command[] = [{ type: 'SET_PRICE_INDEX', indexBps: 10_000 }]
    const commands = seats.flatMap(seat => {
      const validation = validateCommands(state, seat.id, draft, content, config)
      expect(validation.rejected).toEqual([])
      return validation.accepted
    })
    expect(roundCommands(state, config, content, new Map(seats.map(seat => [seat.id, draft])))).toEqual(commands)
    const sales: ShelfSale[][] = []
    const base = marketModels['logit-v3']!
    const observed = makeResolveWeek({ ...marketModels, 'logit-v3': { ...base, sellOutDay(input) {
      const result = base.sellOutDay(input)
      sales.push(result.sales)
      for (const sale of result.sales) expect(sale.qty).toBeLessThanOrEqual(input.shelves.filter(row =>
        row.outletId === sale.outletId && row.skuId === sale.skuId && row.supplierCompanyId === sale.supplierCompanyId)
        .reduce((sum, row) => sum + row.qty, 0))
      return result
    } } })
    const result = observed(state, commands, config, content)
    check(result)
    const firstSales = sales.splice(0)
    expect(firstSales).toHaveLength(7)
    expect(new Set(firstSales.flat().filter(row => row.supplierCompanyId !== 'local').map(row => row.supplierCompanyId)).size).toBe(8)
    expect(firstSales.flat().some(row => row.supplierCompanyId === 'local'
      && content.skus.find(sku => sku.id === row.skuId)!.categoryId !== 'C07' && row.qty > 0)).toBe(true)
    for (const cluster of content.clusters) {
      const cohorts = content.cohorts.filter(row => row.clusterId === cluster.id)
      const wallet = cohorts.reduce((sum, row) => sum + row.count * row.weeklyWalletVnd!, 0)
      const clusterSales = firstSales.flat().filter(row => row.clusterId === cluster.id)
      expect(clusterSales.reduce((sum, row) => sum + row.shelfValueVnd, 0)).toBeLessThanOrEqual(wallet)
      const groups = new Set(content.skus.filter(row => row.categoryId === 'C07').map(row => row.choice!.comparisonGroupId))
      const weeklyUnits = cohorts.reduce((sum, row) => sum + [...groups].reduce((n, group) => n + row.weeklyDemandByGroupMilliUnits![group]!, 0), 0) / 1000
      const borrowedUnits = result.state.marketMemory!.futureDemandDebits.filter(row => row.categoryId === 'C07'
        && cohorts.some(cohort => cohort.id === row.cohortId)).reduce((sum, row) => sum + row.units, 0)
      const soldUnits = clusterSales.reduce((sum, row) => {
        const sku = content.skus.find(sku => sku.id === row.skuId)!
        return sum + (sku.categoryId === 'C07' ? row.qty * sku.pack.standardUnits : 0)
      }, 0)
      expect(soldUnits).toBeLessThanOrEqual(weeklyUnits + borrowedUnits)
    }
    const reversed = saved(state)
    reversed.companies.reverse()
    reversed.gtOrders.reverse()
    reversed.inventoryLots.reverse()
    const permuted = observed(reversed, [...commands].reverse(), config, content)
    check(permuted)
    expect(sales).toEqual(firstSales)
    const economics = (value: typeof result) => value.state.companies.map(company => ({ id: company.id, cash: company.cash,
      score: value.state.scoring!.weeks[0]!.companies.find(row => row.companyId === company.id) }))
      .sort((a, b) => a.id.localeCompare(b.id))
    expect(economics(permuted)).toEqual(economics(result))
  }, 60_000)

  it('M04 ERROR durable promotions conserve source packs and future debits across JSON resume while fresh stock expires seed=322 week=2', () => {
    for (const categoryId of ['C07', 'C15']) {
      let state = opening(categoryId, 'residential')
      if (categoryId === 'C15') {
        state.inventoryLots.forEach(lot => { lot.expiryDay = 0 })
        state.gtOrders = []
      }
      let consumedPacks = 0, crossedWeek = false, sawExpiredSource = false
      const base = marketModels['logit-v3']!
      const observed = makeResolveWeek({ ...marketModels, 'logit-v3': { ...base, sellOutDay(input) {
        const needs = choiceNeeds(input).needs
        const advanced = advancePantryDay({ day: input.day, content: input.content, memory: input.memory, needs })
        const packs = (rows: { qty: number }[]) => rows.reduce((sum, row) => sum + row.qty, 0)
        const units = (rows: { skuId: string; qty: number }[]) => rows.reduce((sum, row) =>
          sum + row.qty * content.skus.find(sku => sku.id === row.skuId)!.pack.standardUnits, 0)
        expect(packs(input.memory?.pantry ?? [])).toBe(packs(advanced.memory.pantry) + packs(advanced.consumed) + packs(advanced.discarded))
        expect(needs.reduce((sum, row) => sum + row.units, 0) - advanced.needs.reduce((sum, row) => sum + row.units, 0)).toBe(units(advanced.consumed))
        expect(advanced.consumed.every(lot => lot.expiryDay > input.day)).toBe(true)
        const result = base.sellOutDay(input)
        const memory = result.memory!
        expect(memory.futureDemandDebits.reduce((sum, row) => sum + row.units, 0)).toBe(units(memory.pantry))
        expect(packs(memory.pantry) - packs(advanced.memory.pantry)).toBeLessThanOrEqual(packs(result.sales))
        expect(memory.pantry.some(lot => content.skus.find(sku => sku.id === lot.skuId)!.categoryId === 'C15')).toBe(false)
        for (const sale of result.sales) {
          const sources = input.shelves.filter(row => row.outletId === sale.outletId && row.skuId === sale.skuId
            && row.supplierCompanyId === sale.supplierCompanyId)
          expect(sale.qty).toBeLessThanOrEqual(packs(sources))
          expect(sources.flatMap(row => row.lots ?? []).every(lot => lot.expiryDay >= input.day)).toBe(true)
        }
        consumedPacks += packs(advanced.consumed)
        crossedWeek ||= memory.futureDemandDebits.some(row => input.day <= 7 && row.day > 7)
        return result
      } } })
      for (let week = 1; week <= 2; week++) {
        const input = prepare(state, week)
        const commands = accepted(input, week === 1 ? [{ type: 'SET_PRICE_INDEX', indexBps: 9500 }, po(categoryId)] : [])
        const result = observed(input, commands, config, content)
        check(result)
        expect(observed(prepare(saved(state), week), commands, config, content)).toEqual(result)
        sawExpiredSource ||= result.ledger.some(row => row.lines.some(line => line.account === 'spoilage' && line.debit > 0))
        state = saved(result.state)
      }
      expect(consumedPacks).toBeGreaterThan(0)
      expect(crossedWeek).toBe(true)
      if (categoryId === 'C15') expect(sawExpiredSource).toBe(true)
    }
  }, 120_000)

  it('M09 ERROR wholesale repricing leaves signed shelf quotes and identical buyer response unchanged seed=322 week=1', () => {
    const state = opening()
    const base = marketModels['logit-v3']!
    let compared = 0
    // New wholesale quotes may affect tomorrow's shelf prices; isolate the already signed opening delivery.
    const observed = makeResolveWeek({ ...marketModels, 'logit-v3': { ...base, outletReorderDay: () => [], sellOutDay(input) {
      const fixed = { ...input, rng: createRng(322) }
      const wholesaleOnly = { ...input.content, skus: input.content.skus.map(sku => ({ ...sku, wholesalePriceVnd: sku.wholesalePriceVnd + 100 })) }
      expect(base.sellOutDay({ ...fixed, content: wholesaleOnly, rng: createRng(322) })).toEqual(base.sellOutDay(fixed))
      if (input.day === 1) for (const shelf of input.shelves.filter(row => row.supplierCompanyId === player.id)) {
        const signed = state.gtOrders.find(row => row.outletId === shelf.outletId && row.skuId === shelf.skuId)!
        expect(shelf.shelfPriceVnd).toBe(signed.shelfPriceVnd)
      }
      compared++
      return base.sellOutDay(input)
    } } })
    const commands = accepted(state, [{ type: 'SET_PRICE_INDEX', indexBps: 11_000 }])
    const result = observed(state, commands, config, content)
    check(result)
    expect(compared).toBe(7)
    expect(result.report.shelfValueSold).toBeGreaterThan(0)
  }, 60_000)

  it('M05 ERROR near and far pivots keep signed cold obligations charge once and replay without a recognition reset seed=322 week=4', () => {
    for (const [from, target, kind] of [['C01', 'C02', 'NEAR'], ['C06', 'C01', 'FAR']] as const) {
      const state = opening(from)
      const oldPo = po(from)
      if (oldPo.type !== 'PLACE_PO') throw new Error('ERROR M05 PO fixture seed=322 week=1')
      const offer = content.suppliers.find(row => row.id === oldPo.supplierId)!.offers.find(row => row.skuId === oldPo.skuId)!
      const amountVnd = oldPo.qty * offer.unitCostVnd
      // A signed late shipment and prior invoice must outlive the pivot rather than settling in its setup week.
      state.purchaseOrders.push({ id: 'signed_old', companyId: player.id, supplierId: oldPo.supplierId, skuId: oldPo.skuId,
        qty: oldPo.qty, unitCostVnd: offer.unitCostVnd, placedDay: 0, etaDay: 10, payableId: null })
      state.payables.push({ id: 'prior_invoice', companyId: player.id, supplierId: oldPo.supplierId, purchaseOrderId: 'prior_po',
        amountVnd, outstandingVnd: amountVnd, dueDay: 21 })
      state.ledgerBalances[0]!.balances.payable -= amountVnd
      state.ledgerBalances[0]!.balances.rent += amountVnd
      const commands = accepted(state, [oldPo])
      const first = resolve(state, commands, config, content)
      check(first)
      const next = prepare(saved(first.state), 2)
      const switchCommand: Command = { type: 'SWITCH_SECTOR', targetCategoryId: target }
      const before = structuredClone(next)
      const draft = accepted(next, [switchCommand, po(target)])
      expect(next).toEqual(before)
      expect(accepted(next, [])).toEqual([])
      expect(next).toEqual(before)
      expect(validateCommands(next, player.id, [switchCommand, oldPo], content, config).rejected.map(row => row.command)).toContainEqual(oldPo)
      const debt = next.payables.find(row => row.id === 'prior_invoice')!
      expect(debt.outstandingVnd).toBe(amountVnd)
      expect(next.purchaseOrders.some(row => row.id === 'signed_old')).toBe(true)
      const switched = resolve(next, draft, config, content)
      expect(resolve(prepare(saved(first.state), 2), draft, config, content)).toEqual(switched)
      check(switched)
      expect(() => saved(prepare(switched.state, 3))).toThrow('Scoring requires every completed week in order')
      const rule = content.sector!.rules.find(row => row.kind === kind)!
      expect(switched.ledger.filter(row => row.cause === 'sector.switch')).toHaveLength(1)
      const project = switched.state.sectorState!.companies[0]!.activeProject!
      expect(project).toMatchObject({ kind, committedDay: 8, readyDay: 8 + rule.preparationDays, chargedFeeVnd: rule.feeVnd })
      expect(switched.state.companies[0]!.categoryId).toBe(from)
      expect(switched.state.payables.find(row => row.id === debt.id)).toEqual(debt)
      expect(switched.state.purchaseOrders.some(row => row.id === 'signed_old')).toBe(false)
      expect(switched.ledger.some(row => row.cause === 'Nhận hàng nhà cung cấp' && row.day === 3)).toBe(true)
      let current = switched.state
      for (let week = 3; week <= 4; week++) {
        const input = prepare(current, week)
        expect(validateCommands(input, player.id, [switchCommand], content, config).rejected).toHaveLength(1)
        const step = resolve(input, accepted(input, []), config, content)
        check(step)
        expect(step.ledger.some(row => row.cause === 'sector.switch')).toBe(false)
        current = step.state
      }
      expect(current.companies[0]!.categoryId).toBe(target)
      expect(current.sectorState!.companies[0]!.lastCompletedDay).toBe(project.readyDay)
      expect(current.sectorState!.companies[0]!.recognition.find(row => row.categoryId === from)!.recognitionBps)
        .toBe(content.sectorSetup!.initialRecognitionBps)
      expect(current.sectorState!.companies[0]!.recognition.find(row => row.categoryId === target)!.recognitionBps)
        .toBe(project.initialRecognitionBps)
    }
  }, 120_000)

  // Repro: resolve a Beta pivot in W2, advance REPORT to PREPARE W3, then schema-parse JSON: scoring has two weeks, schema requires three.
  it.todo('M05 ERROR serialize next PREPARE during a pivot without rejecting completed scoring history seed=322 week=3')

  it('M11 ERROR unsold wholesale never earns final share and Beta uses the approved v2 ranking override seed=322 week=12', () => {
    const shortConfig = { ...config, weeks: 12 as const }
    const base = marketModels['logit-v3']!
    const totals: { day: number; localVnd: number; totalVnd: number }[] = []
    // Hold the player's delivered GT stock unsold; keep the real map-wide local market running.
    const unsold = makeResolveWeek({ ...marketModels, 'logit-v3': { ...base, outletReorderDay: () => [], sellOutDay(input) {
      const result = base.sellOutDay({ ...input, shelves: input.shelves.filter(row => row.supplierCompanyId !== player.id) })
      totals.push({ day: input.day, localVnd: result.sales.filter(row => row.supplierCompanyId === 'local')
        .reduce((sum, row) => sum + row.shelfValueVnd, 0), totalVnd: result.sales.reduce((sum, row) => sum + row.shelfValueVnd, 0) })
      return result
    } } })
    let state = opening('C19', 'central_market')
    let wholesaleVnd = 0
    for (let week = 1; week <= 12; week++) {
      const input = prepare(state, week)
      const commands = accepted(input, week === 1 ? [po('C19')] : [])
      const result = unsold(input, commands, shortConfig, content)
      check(result)
      wholesaleVnd += result.report.revenue
      const scoreWeek = result.state.scoring!.weeks.at(-1)!
      const days = totals.filter(row => Math.ceil(row.day / 7) === week)
      expect(scoreWeek.totalMarketSellOutVnd).toBe(days.reduce((sum, row) => sum + row.totalVnd, 0))
      expect(days.reduce((sum, row) => sum + row.localVnd, 0)).toBeGreaterThan(0)
      expect(scoreWeek.companies[0]!.shelfValueSold).toBe(0)
      if (week < 12) expect(result.report.finalResult).toBeUndefined()
      else {
        expect(result.state.phase).toBe('FINISHED')
        const scoring = { state: result.state, targets: content.scoringTargets!, companies: result.state.scoring!.companies,
          weeks: result.state.scoring!.weeks }
        const legacy = scoreFinalMatch(scoring)[0]!
        expect(legacy.lastFourWeekShareBps).toBe(0)
        expect(legacy.componentsBps.marketShare).toBe(0)
        const ranks = scoreFinalMatch({ ...scoring, scoringV2: content.scoringV2!, startingCashVnd: content.startingCashVnd })
        expect(result.report.finalResult!.rankings).toEqual(ranks)
        expect(ranks[0]!.v2!.seatShareBps).toBe(0)
      }
      state = result.state
    }
    expect(wholesaleVnd).toBeGreaterThan(0)
    expect(state.inventoryLots.some(row => row.owner.kind === 'OUTLET' && row.supplierCompanyId === player.id && row.qty > 0)).toBe(true)
  }, 120_000)

  it('M12 ERROR all twenty industries including C06 C14 sell no-tech before cash exhaustion seed=322 week=1', () => {
    expect(content.categories).toHaveLength(20)
    for (const category of content.categories) {
      const region = content.regions.find(row => row.open && seatAvailable(content, row.id, category.id))!
      expect(region, `ERROR M12 seat-${category.id} seed=322 week=1`).toBeDefined()
      const state = opening(category.id, region.id)
      expect(sectorStorageAvailable(state, state.companies[0]!, content, category.id)).toBe(true)
      expect(state.gtOrders.length).toBeGreaterThan(0)
      const result = resolve(state, accepted(state, [po(category.id), { type: 'SET_PRICE_INDEX', indexBps: 10_000 }]), config, content)
      check(result)
      const label = `ERROR M12 no-tech-${category.id} seed=322 week=1`
      expect(result.report.clusterSku.reduce((sum, row) => sum + row.delivered, 0), label).toBeGreaterThan(0)
      expect(result.report.shelfValueSold, label).toBeGreaterThan(0)
      expect(result.state.companies[0]!.cash, label).toBeGreaterThan(0)
      expect(result.state.techState!.companies[0]!.products, label).toEqual([])
      expect(result.state.payables.every(row => row.dueDay > 7 || row.outstandingVnd === 0), label).toBe(true)
    }
  }, 120_000)

  // Statistical acceptance needs rank/overlap-adjusted confidence intervals, not a forced example or a single seed.
  it.todo('A05 ERROR measure beta-risk 2000 matches each at 1+3 and 1+7 with adjusted target-frequency confidence intervals seed=322 week=52')
  // Keep the empirical frequency requirement separate from deterministic early-protection/cooldown unit cases.
  it.todo('N04 ERROR measure beta-risk 2000 seeds each at 26 and 52 weeks with hazard means protection and major-event spacing seed=322 week=52')
})
