import { describe, expect, it } from 'vitest'
import { loadContent } from '@tc/content'
import { checkInvariants, runMatch, type MatchResult } from '../src/index.ts'

const content = loadContent('an-phu-m1')
const oneWeek = () => runMatch({ seed: 1, weeks: 1, content })

// shortcut: the 1000-seed suite exceeds 60s locally; use CLI --seeds 1000 for the full gate.
it('12 weeks × 200 seeds: no invariant violations', () => {
  for (let seed = 1; seed <= 200; seed++) {
    try {
      const result = runMatch({ seed, weeks: 12, content })
      const errors = checkInvariants(result)
      if (errors.length) throw new Error(errors.join('\n'))
      if (result.states.at(-1)?.phase !== 'FINISHED') throw new Error(`ERROR phase seed=${seed} week=12`)
    } catch (cause) {
      throw new Error(`ERROR sweep seed=${seed} week=12`, { cause })
    }
  }
}, 600_000)

describe('invariant checker rejects corrupted results', () => {
  const cases: [string, (result: MatchResult) => void][] = [
    ['ledger', result => { result.ledger[0].lines[0].debit += 1 }],
    ['cash', result => { result.states[1].companies[0].cash = -1 }],
    ['cash', result => { result.ledger.unshift(
      { txId: 'overspend', companyId: 'player', week: 1, day: 1, cause: 'test', lines: [
        { account: 'wages', debit: 501_000_000, credit: 0 }, { account: 'cash', debit: 0, credit: 501_000_000 },
      ] },
      { txId: 'restore', companyId: 'player', week: 1, day: 1, cause: 'test', lines: [
        { account: 'cash', debit: 501_000_000, credit: 0 }, { account: 'receivable', debit: 0, credit: 501_000_000 },
      ] },
    ) }],
    ['cash-ledger', result => { result.states[1].companies[0].cash += 1 }],
    ['inventory', result => { result.states[1].inventoryLots.push({ ...result.states[0].inventoryLots[0], id: 'created', qty: 1 }) }],
    ['inventory', result => { result.reports[0].clusterSku[0].shelfSold += 1 }],
    ['inventory', result => { result.states[1].inventoryLots.push({ ...result.states[0].inventoryLots[1], id: 'npc_created', qty: 1 }) }],
    ['market-share', result => { for (const signal of result.states[1].publicSignals) { signal.categoryId = 'C07'; signal.marketShareBps = 6000 } }],
    ['replay', result => { result.stateHashes[0] = 'changed' }],
    ['history', result => { result.states.pop() }],
  ]
  it.each(cases)('ERROR %s seed=1 week=1', (name, mutate) => {
    const result = oneWeek()
    mutate(result)
    expect(checkInvariants(result).some(error => error.startsWith(`ERROR ${name} seed=1 week=`))).toBe(true)
  })

  it('ERROR expiry-bound seed=1 week=1: handles expiring stock without counting delivery as an external loss', () => {
    const expiring = structuredClone(content)
    for (const lot of expiring.startingInventory) lot.expiryDay = 3
    for (const cohort of expiring.cohorts) {
      for (const category of expiring.categories) cohort.weeklyEnvelopeVnd[category.id] = 0
    }
    const result = runMatch({ seed: 1, weeks: 1, content: expiring })
    expect(result.ledger.some(entry => entry.lines.some(line => line.account === 'spoilage'))).toBe(true)
    expect(checkInvariants(result)).toEqual([])
  })

  it('ERROR replay seed=0 week=12: zero and uint32 boundary seeds are reproducible', () => {
    for (const seed of [0, 0xffff_ffff]) {
      const result = runMatch({ seed, weeks: 12, content })
      expect(checkInvariants(result), `ERROR invariants seed=${seed} week=12`).toEqual([])
      expect(runMatch({ seed, weeks: 12, content }).stateHashes).toEqual(result.stateHashes)
    }
  }, 30_000)
})
