import { MatchStateSchema, fixtureMatchConfig, type MatchState } from '@tc/contracts'
import { describe, expect, it } from 'vitest'
import { marketModels } from '../src/market/models/index.ts'
import { makeResolveWeek } from '../src/round.ts'
import { createInitialState, startMatch } from '../src/setup.ts'
import { scenario } from './market/fixtures.ts'

describe('v3r round observations', () => {
  const content = { ...scenario(30), openingGtCoverDays: 14 }
  const seats = [{ id: 'company_a', name: 'A', profile: 'PLAYER' as const }]
  const opening = (model: string) => {
    const config = { ...fixtureMatchConfig, marketModel: model, priceMath: 'integer' as const }
    const state = startMatch(createInitialState(config, content, seats),
      [{ companyId: 'company_a', regionId: 'industrial', categoryId: 'C07' }], content, 30_000)
    return { config, state: { ...state, phase: 'LOCKED' as const, phaseDeadline: null } }
  }

  it('ERROR round stock sampling seed=1 week=2 records pre-checkout stock and own observed sales, replays persisted weeks', () => {
    const { config, state } = opening('logit-v3r')
    const observed = new Map<string, { outletId: string; skuId: string; days: { day: number; soldQty: number }[] }>()
    const base = marketModels['logit-v3r']
    const resolve = makeResolveWeek({ ...marketModels, [base.id]: { ...base, sellOutDay: input => {
      const stocked = input.shelves.filter(row => row.qty > 0 && row.supplierCompanyId !== 'local')
      const result = base.sellOutDay(input)
      for (const shelf of stocked) {
        const key = `${shelf.outletId}|${shelf.skuId}`
        const row = observed.get(key) ?? { outletId: shelf.outletId, skuId: shelf.skuId, days: [] }
        row.days = [...row.days.filter(entry => entry.day > input.day - 7), { day: input.day,
          soldQty: result.sales.filter(sale => sale.outletId === shelf.outletId && sale.skuId === shelf.skuId && sale.supplierCompanyId !== 'local')
            .reduce((sum, sale) => sum + sale.qty, 0) }]
        observed.set(key, row)
      }
      return result
    } } })
    const result = resolve(state, [], config, content)
    expect(result.state.outletStockHistory?.length).toBeGreaterThan(0)
    expect(result.state.outletStockHistory).toEqual([...observed.values()].sort((a, b) => a.outletId.localeCompare(b.outletId)))
    expect(MatchStateSchema.parse(JSON.parse(JSON.stringify(result.state))).outletStockHistory).toEqual(result.state.outletStockHistory)
    expect(resolve(JSON.parse(JSON.stringify(state)), [], config, content)).toEqual(result)
    expect(state).not.toHaveProperty('outletStockHistory')
    const week2 = { ...result.state, round: 2, phase: 'LOCKED' as const, phaseDeadline: null }
    const next = resolve(week2, [], config, content)
    expect(resolve(JSON.parse(JSON.stringify(week2)), [], config, content)).toEqual(next)
    expect(MatchStateSchema.safeParse(next.state).success).toBe(true)
    expect(next.state.outletStockHistory?.every(row => row.days.length <= 7)).toBe(true)
  })

  it.each(['logit-v1', 'logit-v2', 'logit-v3'])('ERROR %s old round seed=1 week=1 never records or reads observations', model => {
    const { config, state } = opening(model)
    const resolve = makeResolveWeek(marketModels)
    const result = resolve(state, [], config, content)
    expect(result.state).not.toHaveProperty('outletStockHistory')
    const outletStockHistory: MatchState['outletStockHistory'] = [{ outletId: content.outlets[0].id,
      skuId: content.skus[0].id, days: [{ day: 1, soldQty: 99 }] }]
    const withHistory = resolve({ ...state, outletStockHistory }, [], config, content)
    const { outletStockHistory: kept, ...oldState } = withHistory.state
    expect(kept).toEqual(outletStockHistory)
    expect(oldState).toEqual(result.state)
    expect(withHistory.ledger).toEqual(result.ledger)
    expect(withHistory.report).toEqual(result.report)
  })

  it('ERROR logit-v3h round seed=1 week=1 records outlet stock observations like v3r', () => {
    const { config, state } = opening('logit-v3h')
    const result = makeResolveWeek(marketModels)(state, [], config, content)
    expect(result.state.outletStockHistory?.length).toBeGreaterThan(0)
  })
})
