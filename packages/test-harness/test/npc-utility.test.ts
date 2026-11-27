import { describe, expect, it } from 'vitest'
import { MatchStateSchema, ReadyResponseSchema, type MatchState } from '@tc/contracts'
import { loadContent } from '@tc/content'
import * as engine from '@tc/sim-core'
import { buildServer } from '../../../server/src/app.ts'
import { checkInvariants } from '../src/invariants.ts'
import { matchConfig, playerCommands, runMatch, type MatchResult, type PlayerOptions } from '../src/match.ts'

const content = loadContent('an-phu-m1')
const player: PlayerOptions = { regionId: 'industrial', categoryId: 'C07', policy: (state, data, previous) => [
  ...(state.round === 1 ? [{ type: 'SET_PRICE_INDEX' as const, indexBps: 10_000 }] : []),
  ...playerCommands(state, data, previous, 14),
] }

function countWins(match: MatchResult, wins: Record<string, number>) {
  const accounts = ['revenue', 'cogs', 'wages', 'logistics', 'rent', 'spoilage', 'hiring', 'severance']
  const profits = match.states[0].companies.map(company => ({ profile: company.profile,
    profit: match.ledger.filter(entry => entry.companyId === company.id).flatMap(entry => entry.lines)
      .filter(line => accounts.includes(line.account)).reduce((sum, line) => sum + line.credit - line.debit, 0),
  }))
  const best = Math.max(...profits.map(row => row.profit))
  const winners = profits.filter(row => row.profit === best)
  for (const winner of winners) wins[winner.profile] += 1 / winners.length
}

describe('NPC model harness wiring', () => {
  it('ERROR npc-config seed=1 week=0: preserves omission and validates explicit model ids', () => {
    expect(matchConfig(1, content)).not.toHaveProperty('npcModel')
    expect(matchConfig(1, content, 'logit-v2', 'utility-v1').npcModel).toBe('utility-v1')
    expect(matchConfig(1, content, 'logit-v2', 'rules-v1').npcModel).toBe('rules-v1')
    for (const npc of ['', 'a'.repeat(161)]) {
      expect(() => matchConfig(1, content, 'logit-v2', npc)).toThrow()
      expect(() => runMatch({ seed: 1, weeks: 1, content, npc })).toThrow()
    }
    expect(() => runMatch({ seed: 1, weeks: 1, content, npc: 'missing-npc' })).toThrow()
  })

  it('ERROR npc-default seed=1 week=1: omitted NPC model keeps rules-v1 commands and no history', () => {
    const implicit = runMatch({ seed: 1, weeks: 1, content })
    const explicit = runMatch({ seed: 1, weeks: 1, content, npc: 'rules-v1' })
    expect(implicit).not.toHaveProperty('npc')
    expect(explicit.npc).toBe('rules-v1')
    expect(implicit.commands).toEqual(explicit.commands)
    expect(implicit.states.at(-1)!.companies).toEqual(explicit.states.at(-1)!.companies)
    for (const state of implicit.states) expect(state).not.toHaveProperty('companyHistory')
  })

  it('ERROR npc-utility seed=1 week=12: runs twelve weeks and replays utility setup and decisions', () => {
    const match = runMatch({ seed: 1, weeks: 12, content, npc: 'utility-v1' })
    expect(match.npc).toBe('utility-v1')
    expect(match.reports).toHaveLength(12)
    expect(match.states).toHaveLength(13)
    expect(match.states.at(-1)!.phase).toBe('FINISHED')
    const replay = match.rerun()
    expect(replay.npc).toBe('utility-v1')
    expect(replay.states).toEqual(match.states)
    expect(replay.commands).toEqual(match.commands)
    expect(replay.stateHashes).toEqual(match.stateHashes)
  }, 30_000)

  it('ERROR npc-owner-history seed=1 week=1: Ready omits populated engine-only company history', async () => {
    let resolvedState: MatchState | undefined
    const app = buildServer({ engine: { ...engine, resolveWeek: (state, commands, config, data) => {
      const resolved = engine.resolveWeek(state, commands, { ...config, npcModel: 'rules-v1' }, data)
      resolvedState = resolved.state
      return resolved
    } }, loadContent: () => content, dbPath: ':memory:', now: () => 1_800_000_000_000 })
    try {
      const created = await app.inject({ method: 'POST', url: '/api/matches', payload: { contentVersion: content.contentVersion } })
      expect(created.statusCode).toBe(200)
      const cookie = String(created.headers['set-cookie']).split(';')[0]!
      const id = created.json().state.matchId as string
      const started = await app.inject({ method: 'POST', url: `/api/matches/${id}/start`, headers: { cookie },
        payload: { regionId: 'industrial', categoryId: 'C07' } })
      expect(started.statusCode).toBe(200)
      const ready = await app.inject({ method: 'POST', url: `/api/matches/${id}/rounds/1/ready`, headers: { cookie },
        payload: { expectedVersion: started.json().state.version, idempotencyKey: 'npc-history-ready' } })
      expect(ready.statusCode).toBe(200)
      expect(Object.keys(resolvedState?.companyHistory ?? {})).toHaveLength(4)
      for (const rows of Object.values(resolvedState!.companyHistory!)) expect(rows).toHaveLength(1)
      expect(ReadyResponseSchema.safeParse(ready.json()).success).toBe(true)
      expect(ready.json().state).not.toHaveProperty('companyHistory')
      expect(ready.body).not.toContain('companyHistory')
    } finally { await app.close() }
  })

  it('ERROR npc-paired seed=1..20 week=12: checks utility economics/history and reports paired win counts', () => {
    const wins = {
      'rules-v1': { PLAYER: 0, COST_LEADER: 0, COVERAGE_BUILDER: 0, DIGITAL_OPTIMIZER: 0 },
      'utility-v1': { PLAYER: 0, COST_LEADER: 0, COVERAGE_BUILDER: 0, DIGITAL_OPTIMIZER: 0 },
    }
    for (let seed = 1; seed <= 20; seed++) {
      for (const npc of ['rules-v1', 'utility-v1'] as const) {
        const match = runMatch({ seed, weeks: 12, content, model: 'logit-v2', npc, player })
        expect(match.states.at(-1)!.phase, `ERROR npc-phase seed=${seed} week=12`).toBe('FINISHED')
        if (npc === 'utility-v1') {
          for (const [week, state] of match.states.entries()) {
            expect(MatchStateSchema.safeParse(state).success, `ERROR npc-state seed=${seed} week=${week}`).toBe(true)
            if (week === 0) continue
            for (const company of state.companies) {
              expect(state.companyHistory?.[company.id]?.map(row => row.round),
                `ERROR npc-history seed=${seed} week=${week} company=${company.id}`)
                .toEqual(Array.from({ length: week }, (_, index) => index + 1))
            }
          }
          expect(checkInvariants(match), `ERROR npc-invariants seed=${seed} week=12`).toEqual([])
        }
        countWins(match, wins[npc])
      }
    }
    process.stdout.write([
      'T79 paired seeds=1..20 weeks=12 industrial/C07 player=100/14 events=off market=logit-v2; highest cumulative ledger profit wins, ties split one win; denominator=20 per model',
      ...Object.entries(wins).map(([npc, counts]) => `T79 ${npc} ${Object.entries(counts)
        .map(([profile, count]) => `${profile}=${count}/20 (${(count / 20 * 100).toFixed(2)}%)`).join(', ')}`),
    ].join('\n') + '\n')
  }, 600_000)
})
