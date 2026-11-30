import { describe, expect, it } from 'vitest'
import type { Command } from '@tc/contracts'
import { controllerFor, isConnected, LEASE_MS, lockedInputs, shouldAdvanceReport, shouldResolve, type SeatState } from '../src/pvp-barrier.ts'

const deadline = 30_000
const draft: Command[] = [{ type: 'SET_PRICE_INDEX', indexBps: 9800 }]
const seat = (companyId: string, connected: boolean, ready: boolean, commands: Command[] | null = null): SeatState => ({
  companyId, connected, ready, draft: commands, lastSeenAt: 0,
})

const ready = seat('ready', true, true)
const unready = seat('unready', true, false)
const offline = seat('offline', false, false)
const committedOffline = seat('committed-offline', false, true, draft)

describe('PvP barrier policy', () => {
  it.each([
    [0, true],
    [9999, true],
    [10_000, false],
    [10_001, false],
  ])('ERROR lease: elapsed=%i connected=%s', (elapsed, expected) => {
    expect(LEASE_MS).toBe(10_000)
    expect(isConnected(1234, 1234 + elapsed)).toBe(expected)
  })

  it.each([
    { name: 'all connected ready', seats: [ready, { ...ready, companyId: 'other' }], now: deadline - 1, expected: true },
    { name: 'offline unready does not block', seats: [ready, offline], now: deadline - 1, expected: true },
    { name: 'connected unready blocks', seats: [ready, unready], now: deadline - 1, expected: false },
    { name: 'all connected unready', seats: [unready], now: deadline - 1, expected: false },
    { name: 'exact deadline overrides unready', seats: [ready, unready], now: deadline, expected: true },
    { name: 'past deadline', seats: [unready], now: deadline + 1, expected: true },
    { name: 'nobody connected waits', seats: [offline, committedOffline], now: deadline - 1, expected: false },
    { name: 'nobody connected at deadline', seats: [offline], now: deadline, expected: true },
    { name: 'empty room waits', seats: [], now: deadline - 1, expected: false },
    { name: 'empty room at deadline', seats: [], now: deadline, expected: true },
  ])('ERROR resolve: $name', ({ seats, now, expected }) => {
    expect(shouldResolve(seats, deadline, now)).toBe(expected)
  })

  it.each([
    { connected: true, ready: true, controller: 'HUMAN' },
    { connected: false, ready: true, controller: 'HUMAN' },
    { connected: true, ready: false, controller: 'HUMAN' },
    { connected: false, ready: false, controller: 'NPC' },
  ] as const)('ERROR controller: connected=$connected ready=$ready', ({ connected, ready, controller }) => {
    for (const now of [deadline - 1, deadline, deadline + 1]) {
      for (const commands of [draft, null]) {
        const current = seat('human', connected, ready, commands)
        expect(controllerFor(current, now, deadline)).toBe(controller)
        const inputs = lockedInputs([current], now, deadline)
        expect([...inputs.humans]).toEqual(controller === 'HUMAN' ? [['human', commands ?? []]] : [])
        expect(inputs.npcCompanyIds).toEqual(controller === 'NPC' ? ['human'] : [])
      }
    }
  })

  it('ERROR locked-inputs: sorted, deterministic, disjoint and does not mutate seats or drafts', () => {
    const seats = [
      seat('npc_z', false, false, draft),
      seat('human_z', true, false, draft),
      seat('human_b', false, true, [{ type: 'SET_PRICE_INDEX', indexBps: 10_500 }]),
      seat('npc_a', false, false),
      seat('human_a', true, false),
      seat('human_c', true, true, []),
    ]
    const original = structuredClone(seats)
    const inputs = lockedInputs(seats, deadline, deadline)
    expect([...inputs.humans]).toEqual([
      ['human_a', []],
      ['human_b', [{ type: 'SET_PRICE_INDEX', indexBps: 10_500 }]],
      ['human_c', []],
      ['human_z', draft],
    ])
    expect(inputs.npcCompanyIds).toEqual(['npc_a', 'npc_z'])
    for (const companyId of inputs.npcCompanyIds) expect(inputs.humans.has(companyId)).toBe(false)
    expect(inputs.humans.size + inputs.npcCompanyIds.length).toBe(seats.length)
    expect(lockedInputs([...seats].reverse(), deadline, deadline)).toEqual(inputs)
    expect(lockedInputs(seats, deadline, deadline)).toEqual(inputs)
    expect(seats).toEqual(original)
    expect(lockedInputs([], deadline, deadline)).toEqual({ humans: new Map(), npcCompanyIds: [] })
  })

  it('ERROR reconnect: lease renewal before lock restores an unready human draft', () => {
    const disconnected = { ...unready, draft, connected: isConnected(0, LEASE_MS) }
    expect(controllerFor(disconnected, LEASE_MS, deadline)).toBe('NPC')
    const reconnected = { ...disconnected, lastSeenAt: LEASE_MS, connected: isConnected(LEASE_MS, LEASE_MS) }
    expect(lockedInputs([reconnected], LEASE_MS, deadline).humans.get(unready.companyId)).toEqual(draft)
  })

  it.each([
    { name: 'all connected acked', acks: [{ companyId: 'a', connected: true, acked: true }, { companyId: 'b', connected: true, acked: true }], now: deadline - 1, expected: true },
    { name: 'one connected not acked', acks: [{ companyId: 'a', connected: true, acked: true }, { companyId: 'b', connected: true, acked: false }], now: deadline - 1, expected: false },
    { name: 'unacked at exact deadline', acks: [{ companyId: 'a', connected: true, acked: false }], now: deadline, expected: true },
    { name: 'unacked past deadline', acks: [{ companyId: 'a', connected: true, acked: false }], now: deadline + 1, expected: true },
    { name: 'offline does not block', acks: [{ companyId: 'a', connected: true, acked: true }, { companyId: 'b', connected: false, acked: false }], now: deadline - 1, expected: true },
    { name: 'nobody connected waits even if acked', acks: [{ companyId: 'a', connected: false, acked: true }], now: deadline - 1, expected: false },
    { name: 'nobody connected and unacked waits', acks: [{ companyId: 'a', connected: false, acked: false }], now: deadline - 1, expected: false },
    { name: 'nobody connected at deadline', acks: [{ companyId: 'a', connected: false, acked: false }], now: deadline, expected: true },
    { name: 'empty room waits', acks: [], now: deadline - 1, expected: false },
    { name: 'empty room at deadline', acks: [], now: deadline, expected: true },
  ])('ERROR report-advance: $name', ({ acks, now, expected }) => {
    expect(shouldAdvanceReport(acks, deadline, now)).toBe(expected)
  })
})
