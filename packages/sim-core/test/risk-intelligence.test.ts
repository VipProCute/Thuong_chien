import { describe, expect, it } from 'vitest'
import { betaRisk } from '../../content/src/beta-risk.ts'
import { resolveDisruptionCards, type DisruptionCardContext, type DisruptionCardPlay } from '../src/risk/cards.ts'
import { counterWindowFor, defenseBand, legalTargets, planCardRound, traceNotices, trustPenaltyActive } from '../src/risk/intelligence.ts'

const rule = { mediumMinScore: 2, thickMinScore: 5 }
const play = (attacker: string, target: string, id = `p-${attacker}`): DisruptionCardPlay => ({
  id, attackerCompanyId: attacker, command: { type: 'PLAY_DISRUPTION_CARD', targetCompanyId: target, cardId: 'malware' },
})
function context(round = 8): DisruptionCardContext {
  const ids = ['C01', 'C02', 'C03', 'C04']
  return {
    round, content: structuredClone(betaRisk),
    state: {
      settings: { disruptionEnabled: true, cyberEnabled: true, hazardsEnabled: true, peace: false },
      companies: ids.map(companyId => ({
        companyId, lastCardRound: null, shieldThroughRound: 0, lastMajorIncidentRound: null,
        counterWindow: counterWindowFor(round, []), incidents: [],
        insurance: { enabled: false, coveredRound: null, averageInventoryCostVnd: 0, premiumVnd: 0, claims: [] },
      })),
      cardResolutions: [], seasonWindows: [], hazardSchedule: [],
    },
    companies: ids.map(companyId => ({
      companyId, openingCashVnd: 200_000_000, cashVnd: 200_000_000, mandatoryObligationsVnd: 20_000_000, insolvent: false,
      exposures: ['business_endpoints' as const], affectedWeeklyVolumePacks: { channel_jam: 100, web_break: 100, malware: 100, data_lock: 100 },
      counterEffects: [],
    })),
  }
}

describe('risk intelligence', () => {
  it('ERROR R10 #9 week-7 lock activates in week 8, while week-8 purchases wait until week 9 seed=1 week=8', () => {
    const equipment = [
      { family: 'EDR' as const, star: 1, activeFromRound: 3 }, { family: 'EDR' as const, star: 3, activeFromRound: 8 },
      { family: 'WAF' as const, star: 2, activeFromRound: 9 },
    ]
    const before = structuredClone(equipment)
    const window = counterWindowFor(8, equipment)
    expect(equipment).toEqual(before)
    expect(window).toEqual({ resolveRound: 8, equipmentThroughRound: 7, counters: [{ family: 'EDR', star: 3 }] })
    expect(counterWindowFor(7, equipment).counters).toEqual([{ family: 'EDR', star: 1 }])
    expect(counterWindowFor(9, equipment)).toEqual({ resolveRound: 9, equipmentThroughRound: 8, counters: [{ family: 'EDR', star: 3 }, { family: 'WAF', star: 2 }] })
    expect(defenseBand(window, rule)).toBe('medium')
    expect(defenseBand(counterWindowFor(8, []), rule)).toBe('thin')
    expect(() => defenseBand(window, { mediumMinScore: 5, thickMinScore: 2 })).toThrow()
  })

  it('ERROR target picker shows only legal rivals and a bare count of the rest seed=1 week=8', () => {
    const ctx = context()
    ctx.state.companies[2].shieldThroughRound = 8
    ctx.companies[3].insolvent = true
    const view = legalTargets(ctx, 'C01', 'malware', rule)
    expect(view).toEqual({ targets: [{ companyId: 'C02', exposures: ['business_endpoints'], defenseBand: 'thin' }], hiddenCount: 2 })
    expect(JSON.stringify(view)).not.toContain('shield')
  })

  it('ERROR anti-teaming: one impacting card per target, extras refunded in seed order, never by company id seed=3 week=8', () => {
    const plays = [play('C01', 'C04'), play('C02', 'C04'), play('C03', 'C04')]
    const plan = planCardRound(context(), 3, plays)
    expect(plan.accepted).toHaveLength(1)
    expect(plan.refunds).toHaveLength(2)
    expect(plan.refunds.every(row => row.outcome === 'REFUNDED' && row.refundedVnd === row.chargedVnd && !row.traced)).toBe(true)
    expect(planCardRound(context(), 3, [...plays].reverse())).toEqual(plan)
    const winners = new Set([1, 2, 3, 4, 5, 6, 7, 8].map(seed => planCardRound(context(), seed, plays).accepted[0].attackerCompanyId))
    expect(winners.size).toBeGreaterThan(1)
    expect(plan.audit.map(row => row.order)).toEqual([1, 2, 3])
    // the host resolves the accepted subset without cards.ts refunding again
    expect(resolveDisruptionCards({ ...context(), seed: 3, plays: plan.accepted }).rejected).toEqual([])
  })

  it('ERROR rejections, cooldown and duplicate cards use the card validator seed=1 week=8', () => {
    const ctx = context(10)
    ctx.state.companies[0].lastCardRound = 9
    const plan = planCardRound(ctx, 1, [play('C01', 'C02'), play('C03', 'C03'), play('C04', 'C01', 'a'), play('C04', 'C02', 'b')])
    expect(plan.rejected.map(row => [row.id, row.code]).sort()).toEqual([['a', 'DUPLICATE_CARD'], ['b', 'DUPLICATE_CARD'], ['p-C01', 'COOLDOWN'], ['p-C03', 'SELF_TARGET']])
    expect(plan.accepted).toEqual([])
    expect(() => planCardRound(ctx, 1, [play('C01', 'C02', 'x'), play('C03', 'C02', 'x')])).toThrow('Duplicate')
    expect(planCardRound(context(7), 1, [play('C01', 'C02')]).rejected).toEqual([{ id: 'p-C01', code: 'NOT_UNLOCKED' }])
  })

  it('ERROR trace notices name only traced attackers and the trust window lasts two rounds seed=1 week=9', () => {
    const ctx = context(9)
    const row = { id: 'p1', round: 8, attackerCompanyId: 'C01', targetCompanyId: 'C02', cardId: 'malware' as const, outcome: 'FAILED' as const, chargedVnd: 8_000_000, refundedVnd: 0 }
    ctx.state.cardResolutions = [{ ...row, traced: true }, { ...row, id: 'p2', attackerCompanyId: 'C03', targetCompanyId: 'C04', traced: false }]
    expect(traceNotices(ctx.state, 9)).toEqual([{ round: 8, attackerCompanyId: 'C01', cardId: 'malware' }])
    expect(traceNotices(ctx.state, 7)).toEqual([])
    expect([8, 9, 10, 11].map(round => trustPenaltyActive(ctx.state, 'C01', round, ctx.content))).toEqual([false, true, true, false])
    expect(trustPenaltyActive(ctx.state, 'C03', 9, ctx.content)).toBe(false)
  })
})
