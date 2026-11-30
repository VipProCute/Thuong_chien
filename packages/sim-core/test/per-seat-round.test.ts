import { expect, it } from 'vitest'
import { loadContent } from '@tc/content'
import type { Command, MatchConfig } from '@tc/contracts'
import { createInitialState, createRng, decideNpcCommands, pickNpcSetup, roundCommands, seedFor, setupPicks, startMatch, validateCommands } from '../src/index.ts'
import { runMatch } from '../../test-harness/src/match.ts'

const content = loadContent('an-phu-m1')
const seats = [
  { id: 'cost_leader', name: 'NPC', profile: 'COST_LEADER' as const },
  { id: 'z_human', name: 'First human', profile: 'PLAYER' as const },
  { id: 'digital_optimizer', name: 'Other NPC', profile: 'DIGITAL_OPTIMIZER' as const },
  { id: 'a_human', name: 'Second human', profile: 'PLAYER' as const },
]
const playerPicks = new Map([
  ['z_human', { regionId: 'industrial', categoryId: 'C07' }],
  ['a_human', { regionId: 'residential', categoryId: 'C01' }],
])
const humanCommands = new Map<string, Command[]>([
  ['z_human', [{ type: 'SET_PRICE_INDEX', indexBps: 9500 }]],
  ['a_human', [{ type: 'SET_PRICE_INDEX', indexBps: 11000 }]],
  ['unknown', [{ type: 'SET_PRICE_INDEX', indexBps: 9750 }]],
])

// Printed by this test against unchanged pre-T89 code before editing any implementation.
const legacyHashes = {
  'rules-v1': ['6a28efd3', '691725af'], // re-pinned on clean HEAD: the first pins were taken with uncommitted T82 content
  'utility-v1': ['c7f44099', '3d5af318'],
}
it.each(['rules-v1', 'utility-v1'] as const)('ERROR per-seat-round seed=1 week=2: preserves legacy %s hashes', npc => {
  const match = runMatch({ seed: 1, weeks: 2, content, model: 'logit-v2', npc })
  expect(match.stateHashes).toEqual(legacyHashes[npc])
})

for (const npcModel of [undefined, 'rules-v1', 'utility-v1']) for (const seed of [1, 7, 42]) {
  const config: MatchConfig = { matchId: 'per-seat-round', seed, contentVersion: content.contentVersion,
    weeks: 12, prepareSeconds: 30, mode: 'PVP', marketModel: 'logit-v2',
    ...(npcModel === undefined ? {} : { npcModel }) }
  const label = (week: number) => `ERROR per-seat-round seed=${seed} week=${week}: ${npcModel ?? 'default'}`
  const setup = () => {
    const initial = createInitialState(config, content, seats)
    return startMatch(initial, setupPicks(initial, config, content, playerPicks), content, 30_000)
  }

  it(`${label(0)} routes separate picks and retains legacy object broadcasting`, () => {
    const initial = createInitialState(config, content, seats)
    const before = structuredClone(initial)
    const picks = setupPicks(initial, config, content, playerPicks)
    expect(picks.map(pick => pick.companyId)).toEqual(seats.map(seat => seat.id))
    expect(new Set(picks.map(pick => pick.companyId)).size).toBe(seats.length)
    for (const [companyId, pick] of playerPicks) expect(picks.find(row => row.companyId === companyId)).toEqual({ companyId, ...pick })
    const started = startMatch(initial, picks, content, 30_000)
    for (const [companyId, pick] of playerPicks) {
      const company = started.companies.find(company => company.id === companyId)!
      expect({ regionId: company.regionId, categoryId: company.categoryId }).toEqual(pick)
    }
    const single = playerPicks.get('z_human')!
    expect(setupPicks(initial, config, content, single)).toEqual(setupPicks(initial, config, content,
      new Map([['z_human', single], ['a_human', single]])))
    expect(initial).toEqual(before)
  })

  it(`${label(0)} fills missing human picks with the fallback profile, own stream and taken counts`, () => {
    const initial = createInitialState(config, content, seats)
    const before = structuredClone(initial)
    // The confirmed human is last in company order, but counts before every automatic pick.
    const confirmed = playerPicks.get('a_human')!
    const supplied = new Map([['a_human', confirmed]])
    const taken = new Map([[`${confirmed.regionId}|${confirmed.categoryId}`, 1]])
    const expected = new Map([['a_human', { companyId: 'a_human', ...confirmed }]])
    for (const company of initial.companies.filter(company => company.id !== 'a_human')) {
      const perspective = structuredClone(initial)
      if (company.profile === 'PLAYER') perspective.companies.find(row => row.id === company.id)!.profile = 'COVERAGE_BUILDER'
      const pick = pickNpcSetup(perspective, company.id, content,
        createRng(seedFor(seed, `npc-setup:${company.id}`, 0)), npcModel, taken)
      expected.set(company.id, { companyId: company.id, ...pick })
      const key = `${pick.regionId}|${pick.categoryId}`
      taken.set(key, (taken.get(key) ?? 0) + 1)
    }
    const picks = setupPicks(initial, config, content, supplied)
    expect(picks).toEqual(seats.map(seat => expected.get(seat.id)))
    expect(setupPicks(initial, config, content, supplied)).toEqual(picks)
    expect(initial).toEqual(before)
    const allAutomatic = setupPicks(initial, config, content, new Map())
    expect(allAutomatic).toHaveLength(seats.length)
    expect(new Set(allAutomatic.map(pick => pick.companyId)).size).toBe(seats.length)
    expect(setupPicks(initial, config, content, new Map())).toEqual(allAutomatic)
    expect(() => startMatch(initial, allAutomatic, content, 30_000)).not.toThrow()
  })

  it(`${label(1)} isolates commands, orders humans first and preserves legacy arrays`, () => {
    const state = setup(), before = structuredClone(state)
    const result = roundCommands(state, config, content, humanCommands)
    const order = ['z_human', 'a_human', 'cost_leader', 'digital_optimizer']
    expect([...new Set(result.map(row => row.companyId))]).toEqual(order)
    for (const companyId of order) {
      const commands = humanCommands.get(companyId) ?? decideNpcCommands(state, companyId, content,
        createRng(seedFor(seed, `npc:${companyId}`, 1)), npcModel, config)
      expect(result.filter(row => row.companyId === companyId)).toEqual(validateCommands(state, companyId, commands, content, config).accepted)
      expect(result.filter(row => row.companyId === companyId && row.command.type === 'SET_PRICE_INDEX')).toHaveLength(1)
    }
    const array: Command[] = [{ type: 'SET_PRICE_INDEX', indexBps: 10250 }]
    expect(roundCommands(state, config, content, array)).toEqual(roundCommands(state, config, content,
      new Map([['z_human', array], ['a_human', array]])))
    const missing = roundCommands(state, config, content, new Map([['a_human', humanCommands.get('a_human')!]]))
    expect(missing.some(row => row.companyId === 'z_human')).toBe(false)
    expect(roundCommands(state, config, content, humanCommands)).toEqual(result)
    expect(roundCommands({ ...state, phase: 'LOCKED' }, config, content, humanCommands)).toEqual([])
    expect(state).toEqual(before)
  })

  it(`${label(3)} takes over once using the fallback profile and the normal weekly stream`, () => {
    const state = { ...setup(), round: 3 }, before = structuredClone(state)
    const companyId = 'z_human'
    const commands = decideNpcCommands(state, companyId, content,
      createRng(seedFor(seed, `npc:${companyId}`, 3)), npcModel, config, 'COVERAGE_BUILDER')
    expect(commands.length).toBeGreaterThan(0)
    expect(decideNpcCommands(state, companyId, content, createRng(1), npcModel, config)).toEqual([])
    const perspective = structuredClone(state)
    perspective.companies.find(company => company.id === companyId)!.profile = 'COVERAGE_BUILDER'
    expect(commands).toEqual(decideNpcCommands(perspective, companyId, content,
      createRng(seedFor(seed, `npc:${companyId}`, 3)), npcModel, config))
    const expected = validateCommands(state, companyId, commands, content, config)
    expect(expected.rejected).toEqual([])
    const controlled = new Set([companyId, 'cost_leader', 'unknown'])
    const result = roundCommands(state, config, content, humanCommands, controlled)
    expect(result.filter(row => row.companyId === companyId)).toEqual(expected.accepted)
    expect([...new Set(result.map(row => row.companyId))]).toEqual(['z_human', 'a_human', 'cost_leader', 'digital_optimizer'])
    for (const company of state.companies) expect(result.filter(row => row.companyId === company.id && row.command.type === 'SET_PRICE_INDEX')).toHaveLength(1)
    expect(result.filter(row => row.companyId === 'a_human')).toEqual([{ companyId: 'a_human', command: humanCommands.get('a_human')![0] }])
    expect(roundCommands(state, config, content, new Map(), new Set([companyId])).filter(row => row.companyId === companyId)).toEqual(expected.accepted)
    expect(roundCommands(state, config, content, humanCommands, controlled)).toEqual(result)
    expect(state).toEqual(before)
  })

  it(`${label(1)} takeover ignores rival private data and hidden content`, () => {
    const state = setup(), companyId = 'z_human'
    state.companyHistory = { [companyId]: [{ round: 1, priceIndexBps: 10000, packsSold: 100, revenueVnd: 1000000, stockoutDays: 0 }] }
    const altered = structuredClone(state)
    for (const rival of altered.companies.filter(company => company.id !== companyId)) {
      rival.cash = 0
      rival.partnerOutletIds = []
      rival.workforce = []
      rival.policies = { priceIndexBps: 11000, prices: [], deliveryLimits: [], replenishment: [] }
      altered.companyHistory![rival.id] = [{ round: 1, priceIndexBps: 11000, packsSold: 999999, revenueVnd: 999999999, stockoutDays: 0 }]
      const stock = state.inventoryLots.find(lot => lot.owner.kind === 'COMPANY' && lot.owner.companyId === rival.id)!
      altered.inventoryLots.push({ ...stock, id: `secret_${rival.id}`, qty: 999999 })
      altered.purchaseOrders.push({ id: `secret_po_${rival.id}`, companyId: rival.id, supplierId: content.suppliers[0].id,
        skuId: stock.skuId, qty: 999999, unitCostVnd: 7000, placedDay: 0, etaDay: 1, payableId: null })
      const outletId = state.companies.find(company => company.id === rival.id)!.partnerOutletIds[0]
      altered.gtOrders.push({ id: `secret_gt_${rival.id}`, companyId: rival.id, outletId,
        clusterId: content.outlets.find(outlet => outlet.id === outletId)!.clusterId, skuId: stock.skuId,
        qty: 999999, remainingQty: 999999, wholesalePriceVnd: 10000, shelfPriceVnd: 12000, orderedDay: 0, deliveryDay: 1, receivableDays: 14 })
      altered.recentSales.push({ day: 0, outletId, skuId: stock.skuId, supplierCompanyId: rival.id, qty: 999999 })
      altered.payables.push({ id: `secret_ap_${rival.id}`, companyId: rival.id, supplierId: 'wages', purchaseOrderId: 'wages',
        amountVnd: 999999999, outstandingVnd: 999999999, dueDay: 1 })
      altered.receivables.push({ id: `secret_ar_${rival.id}`, companyId: rival.id, outletId, invoiceId: 'invoice',
        amountVnd: 999999999, outstandingVnd: 999999999, dueDay: 1 })
      altered.ledgerBalances.find(row => row.companyId === rival.id)!.balances.cash = 0
    }
    const hidden = structuredClone(content)
    for (const field of ['cohorts', 'market']) Object.defineProperty(hidden, field, { get: () => { throw new Error(`${label(1)} hidden ${field} read`) } })
    const before = structuredClone(altered)
    const decide = (input: typeof state, data = content) => decideNpcCommands(input, companyId, data,
      createRng(seedFor(seed, `npc:${companyId}`, 1)), npcModel, config, 'COVERAGE_BUILDER')
    const commands = decide(state)
    expect(commands.length).toBeGreaterThan(0)
    expect(decide(altered, hidden)).toEqual(commands)
    const takeover = (input: typeof state, data = content) => roundCommands(input, config, data, new Map(), new Set([companyId]))
      .filter(row => row.companyId === companyId)
    expect(takeover(altered, hidden)).toEqual(takeover(state))
    const onlyOtherHuman = new Map([['a_human', playerPicks.get('a_human')!]])
    expect(setupPicks(altered, config, hidden, onlyOtherHuman)).toEqual(setupPicks(state, config, content, onlyOtherHuman))
    expect(altered).toEqual(before)
  })
}
