import { describe, expect, test } from 'vitest'
import { ContentSchema, MatchStateSchema, fixtureContentMini, fixtureMatchConfig } from '@tc/contracts'
import { createInitialState, startMatch } from '../src/setup.ts'

const players = [{ id: 'player', name: 'Player', profile: 'PLAYER' as const }, { id: 'npc', name: 'NPC', profile: 'COST_LEADER' as const }]
const picks = players.map(player => ({ companyId: player.id, regionId: 'industrial', categoryId: 'C07' }))

describe('match setup', () => {
  test('initializes seats and starts with balanced opening assets without mutating inputs', () => {
    const initial = createInitialState(fixtureMatchConfig, fixtureContentMini, players)
    const before = structuredClone(initial)
    expect(MatchStateSchema.safeParse(initial).success).toBe(true)
    expect(initial.companies.map(company => company.regionId)).toEqual([null, null])
    const started = startMatch(initial, picks, fixtureContentMini, 12345)
    expect(initial).toEqual(before)
    expect(started).toMatchObject({ phase: 'PREPARE', round: 1, phaseDeadline: 12345, version: 1 })
    expect(started.companies[0]).toMatchObject({ regionId: 'industrial', categoryId: 'C07', partnerOutletIds: ['gt_factory_01', 'gt_factory_02', 'gt_factory_03'], policies: { prices: [{ skuId: 'noodle_cup', priceVnd: 10000 }] } })
    expect(started.inventoryLots).toHaveLength(2)
    for (const ledger of started.ledgerBalances) {
      expect(ledger.balances.inventory).toBe(700000)
      expect(Object.values(ledger.balances).reduce((sum, amount) => sum + amount, 0)).toBe(0)
    }
    expect(startMatch(initial, picks, fixtureContentMini, 12345)).toEqual(started)
  })
  test('rejects invalid setup and picks', () => {
    const initial = createInitialState(fixtureMatchConfig, fixtureContentMini, players)
    expect(() => createInitialState(fixtureMatchConfig, fixtureContentMini, [players[0], players[0]])).toThrow()
    expect(() => createInitialState({ ...fixtureMatchConfig, contentVersion: 'other' }, fixtureContentMini, players)).toThrow()
    expect(() => startMatch(initial, [picks[0], picks[0]], fixtureContentMini, 1)).toThrow()
    expect(() => startMatch(initial, [{ ...picks[0], regionId: 'unknown' }, picks[1]], fixtureContentMini, 1)).toThrow()
    expect(() => startMatch(initial, picks, fixtureContentMini, -1)).toThrow()
    expect(() => startMatch(startMatch(initial, picks, fixtureContentMini, 1), picks, fixtureContentMini, 1)).toThrow()
  })
  test('rejects opening stock exceeding warehouse capacity or safe accounting', () => {
    const small = ContentSchema.parse({ ...fixtureContentMini, startingWarehouseCapacityUnits: 1 })
    expect(() => startMatch(createInitialState(fixtureMatchConfig, small, players), picks, small, 1)).toThrow()
    const expensive = ContentSchema.parse({ ...fixtureContentMini, startingCashVnd: Number.MAX_SAFE_INTEGER })
    expect(() => startMatch(createInitialState(fixtureMatchConfig, expensive, players), picks, expensive, 1)).toThrow()
  })
})
