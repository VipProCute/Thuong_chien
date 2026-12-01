import { describe, expect, it } from 'vitest'
import { ContentSchema, fixtureContentMini, fixtureMatchConfig, isBalanced, type Command, type Content, type MatchState } from '@tc/contracts'
import { anPhuBeta } from '../../content/src/an-phu-beta.ts'
import { betaTech } from '../../content/src/beta-tech.ts'
import { createInitialState, startMatch } from '../src/setup.ts'
import { makeResolveWeek } from '../src/round.ts'
import { logitV3 } from '../src/market/models/logit-v3.ts'
import { validateCommands } from '../src/validate.ts'

const config = { ...fixtureMatchConfig, seed: 11, weeks: 52 as const, stateRules: 'v2' as const, marketModel: 'logit-v3', priceMath: 'integer' as const }
const targets = { equityVnd: 1_000_000_000, cumulativeProfitVnd: 500_000_000, marketShareBps: 1250 }
function opening(content: Content, categoryId = 'C07') {
  const cfg = { ...config, contentVersion: content.contentVersion }
  const state = startMatch(createInitialState(cfg, content, [{ id: 'player', name: 'Player', profile: 'PLAYER' }]),
    [{ companyId: 'player', regionId: 'industrial', categoryId }], content, 30_000)
  return { state, cfg }
}
const amount = (lines: { account: string; debit: number; credit: number }[], account: string) =>
  lines.filter(line => line.account === account).reduce((sum, line) => sum + line.debit - line.credit, 0)

describe('F12 integration boundaries', () => {
  it('ERROR opening-SKU-markup seed=11 week=1: gift override beats category markup; absent keeps category economics', () => {
    const { state } = opening(anPhuBeta, 'C12')
    const gifts = state.gtOrders.filter(order => order.skuId === 'C12-03')
    expect(gifts.length).toBeGreaterThan(0)
    expect(gifts.every(order => order.wholesalePriceVnd === 224_000 && order.shelfPriceVnd === 280_000)).toBe(true)
    const content = structuredClone(fixtureContentMini)
    content.market = { categories: [{ categoryId: 'C07', outletMarkupBps: 2000, noBuyWeightBps: 0, supplierBetaBps: 10_000 }], localSupply: [] }
    expect(opening(content).state.gtOrders.every(order => order.shelfPriceVnd === 12_000)).toBe(true)
    content.skus[0].outletMarkupBps = 2500
    expect(opening(content).state.gtOrders.every(order => order.shelfPriceVnd === 12_500)).toBe(true)
  })

  it('ERROR runner-market-provenance seed=11 week=52: pass actual lots and day 364 horizon through the registered wrapper', () => {
    const content = structuredClone(fixtureContentMini)
    content.market = { categories: [{ categoryId: 'C07', noBuyWeightBps: 0, supplierBetaBps: 10_000,
      pantry: { maxWeeks: 1, capacityUnitsPerHousehold: 1000, weeklyDecayBps: 0 } }], localSupply: [] }
    const { state, cfg } = opening(content)
    state.round = 52
    state.gtOrders = []
    const source = state.inventoryLots[0]
    state.inventoryLots = [{ ...source, id: 'old_shelf', owner: { kind: 'OUTLET', outletId: 'gt_factory_01' },
      location: { kind: 'SHELF', outletId: 'gt_factory_01' }, supplierCompanyId: 'player', qty: 20,
      receivedDay: 357, expiryDay: 364, shelfPriceVnd: 10_000 }]
    const seen: number[] = []
    const resolve = makeResolveWeek({ 'logit-v3': { ...logitV3, outletReorderDay: () => [], sellOutDay: input => {
      seen.push(input.day)
      expect(input.endDay).toBe(364)
      const shelf = input.shelves.find(row => row.supplierCompanyId === 'player')!
      expect(shelf.lots?.reduce((sum, lot) => sum + lot.qty, 0)).toBe(shelf.qty)
      expect(shelf.lots?.every(lot => lot.expiryDay === 364 && lot.receivedDay === 357)).toBe(true)
      return logitV3.sellOutDay(input)
    } } })
    const result = resolve({ ...state, phase: 'LOCKED', phaseDeadline: null }, [], cfg, content)
    expect(seen).toEqual([358, 359, 360, 361, 362, 363, 364])
    expect(result.state.phase).toBe('FINISHED')
    expect(result.state.marketMemory!.pantry).toEqual([])
    expect(result.state.marketMemory!.futureDemandDebits).toEqual([])
  })

  it('ERROR unpaid-mandatory-upkeep seed=11 week=2: accrued upkeep counts once, even when no cash pays it', () => {
    const content = ContentSchema.parse({ ...fixtureContentMini, tech: betaTech, scoringTargets: targets })
    const { state, cfg } = opening(content)
    state.gtOrders = []
    const resolve = makeResolveWeek({ 'logit-v3': { ...logitV3, outletReorderDay: () => [] } })
    const bought = resolve({ ...state, phase: 'LOCKED', phaseDeadline: null },
      [{ companyId: 'player', command: { type: 'BUY_DIRECT_ACTIVE', productId: 'viettel_dms', equip: true } }], cfg, content)
    const ready = bought.state
    const oldCash = ready.companies[0].cash
    ready.companies[0].cash = 0
    ready.ledgerBalances[0].balances.cash = 0
    ready.ledgerBalances[0].balances.equity += oldCash
    const result = resolve({ ...ready, round: 2, phase: 'LOCKED', phaseDeadline: null }, [], cfg, content)
    const lines = result.ledger.flatMap(row => row.lines)
    const upkeep = betaTech.families.find(row => row.id === 'dms')!.stars[0].weeklyFeeVnd
    expect(result.state.scoring!.weeks[1].companies[0].mandatoryOpexVnd).toBe(amount(lines, 'wages') + amount(lines, 'rent') + upkeep)
    expect(result.ledger.find(row => row.lines.some(line => line.account === 'tech_fees'))!.lines).toEqual([
      { account: 'tech_fees', debit: upkeep, credit: 0 }, { account: 'payable', debit: 0, credit: upkeep },
    ])
    expect(result.ledger.every(isBalanced)).toBe(true)
  })

  it('ERROR round-scoring-provenance seed=11 week=2: optional spending and disposal are not mandatory upkeep or operating investment cash', () => {
    const content = ContentSchema.parse({ ...fixtureContentMini, tech: betaTech, scoringTargets: targets })
    const { state, cfg } = opening(content)
    state.gtOrders = []
    const resolve = makeResolveWeek({ 'logit-v3': { ...logitV3, outletReorderDay: () => [] } })
    const play = (state: MatchState, commands: Command[]) => {
      const ready = { ...state, phase: 'PREPARE' as const, phaseDeadline: 30_000 }
      const validation = validateCommands(ready, 'player', commands, content, cfg)
      expect(validation.rejected).toEqual([])
      const result = resolve({ ...ready, phase: 'LOCKED', phaseDeadline: null }, validation.accepted, cfg, content)
      expect(result.ledger.every(isBalanced)).toBe(true)
      return result
    }
    const bought = play(state, [{ type: 'BUY_DIRECT_ACTIVE', productId: 'viettel_dms', equip: true }, { type: 'REROLL_SHOP' }])
    const lines = bought.ledger.flatMap(row => row.lines)
    const week1 = bought.state.scoring!.weeks[0].companies[0]
    const upkeep = betaTech.families.find(row => row.id === 'dms')!.stars[0].weeklyFeeVnd
    expect(week1.mandatoryOpexVnd).toBe(amount(lines, 'wages') + amount(lines, 'rent') + upkeep)
    expect(amount(lines, 'tech_fees')).toBeGreaterThan(upkeep)
    expect(week1.operatingCashFlowVnd).toBe(amount(lines, 'cash') + amount(lines, 'tech_asset'))
    const sold = play({ ...bought.state, round: 2 }, [{ type: 'SELL_TECH', productId: 'viettel_dms' }, { type: 'REROLL_SHOP' }])
    const saleLines = sold.ledger.flatMap(row => row.lines)
    const week2 = sold.state.scoring!.weeks[1].companies[0]
    expect(week2.mandatoryOpexVnd).toBe(amount(saleLines, 'wages') + amount(saleLines, 'rent'))
    const disposal = sold.ledger.find(row => row.lines.some(line => line.account === 'tech_asset'))!
    expect(week2.operatingCashFlowVnd).toBe(amount(saleLines, 'cash') - amount(disposal.lines, 'cash'))
    expect(week2.netProfitVnd).toBe(-['cogs', 'wages', 'logistics', 'rent', 'spoilage', 'hiring', 'severance', 'interest', 'channel_fees', 'tech_fees']
      .reduce((sum, account) => sum + amount(saleLines, account), amount(saleLines, 'revenue')))
  })
})
