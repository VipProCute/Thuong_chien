import { describe, expect, it, vi } from 'vitest'
import { RiskContentSchema, RiskMatchStateSchema, type RiskContent } from '@tc/contracts'
import { freezeSnapshot } from '../src/immutable-validation.ts'
import {
  capDisruptionCardVolumeLoss, getDisruptionCardRejection, resolveDisruptionCards,
  type DisruptionCardContext, type DisruptionCardPlay,
} from '../src/risk/cards.ts'
import { createRng, seedFor } from '../src/rng/index.ts'

const content: RiskContent = {
  cards: [
    { id: 'channel_jam', name: 'Gây nghẽn kênh số', needs: 'digital_order_channel', costVnd: 6_000_000, recoveryFeeVnd: 4_000_000, days: 2, throughputCutBps: 6000, counters: [{ family: 'Anti-DDoS', stage: 'impact' }, { family: 'Cloud', stage: 'recovery' }] },
    { id: 'web_break', name: 'Phá cổng web', needs: 'd2c_web', costVnd: 6_000_000, recoveryFeeVnd: 4_000_000, days: 2, stopsNewOrders: true, counters: [{ family: 'WAF', stage: 'prevention' }, { family: 'SOC/SIEM', stage: 'recovery' }] },
    { id: 'malware', name: 'Sự cố máy trạm', needs: 'any', costVnd: 8_000_000, recoveryFeeVnd: 6_000_000, days: 3, capacityCutBps: 5000, counters: [{ family: 'EDR', stage: 'prevention' }, { family: 'SOC/SIEM', stage: 'recovery' }, { family: 'Backup/DR', stage: 'impact' }] },
    { id: 'data_lock', name: 'Khóa dữ liệu', needs: 'vendor_app', costVnd: 12_000_000, recoveryFeeVnd: 10_000_000, days: 3, manualMode: true, disablesAutomation: true, counters: [{ family: 'EDR', stage: 'prevention' }, { family: 'Backup/DR', stage: 'impact' }, { family: 'Backup/DR', stage: 'recovery' }, { family: 'SOC/SIEM', stage: 'recovery' }] },
  ],
  disruption: {
    enabledFromRound: 8, baseSuccessBps: 7000, attackerCooldownRounds: 3, attackerSpendCapBpsOfOpeningCash: 1000,
    targetShieldRounds: 2, maxImpactIncidentsPerTargetPerRound: 1, impactCapBpsOfAffectedWeeklyVolume: 2500,
    trace: { baseBps: 1000, socBpsByStar: [3000, 5000, 7000], fineMultiplier: 3, trustPenaltyRounds: 2 },
  },
  cyber: { totalWeeklyBaseHazardBps: 15, exposureMultiplierBps: [5000, 20000], earlyProtectionRounds: 3, majorIncidentCooldownRounds: 4, weeklyCapacityLossCapBps: 3000, directLossCapBpsOfPositiveEquity: 500, directLossCapBpsOfOpeningCash: 3000 },
  hazards: {
    events: [
      { id: 'storm_flood', name: 'Bão ngập', scope: 'REGION', days: [2, 4], routeCapacityCutBps: 5000 },
      { id: 'warehouse_flood', name: 'Ngập kho', scope: 'WAREHOUSE', inventoryLossCapBps: 1500 },
      { id: 'power_outage', name: 'Mất điện', scope: 'REGION', days: [1, 2], affectsStorage: ['chilled', 'frozen'] },
      { id: 'datacenter_outage', name: 'Sự cố hạ tầng', scope: 'COMPANY', days: [1, 3], needs: 'vendor_app', orderCapacityCutBps: 4000, manualMode: true, disablesAutomation: true, stopsNewD2cOrders: true },
    ],
    seasonWindowRounds: 6, seasonEveryRounds: 26, warningLeadRounds: 1, warningHitBps: 7000,
    earlyProtectionRounds: 3, majorEventCooldownRounds: 4, directLossCapBpsOfPositiveEquity: 1000,
  },
  insurance: { weeklyPremiumBpsOfAverageInventory: 30, payoutBpsOfLostCost: 8000, payoutDelayDays: 14 },
}
const play = (attacker = 'C01', target = 'C02', cardId: DisruptionCardPlay['command']['cardId'] = 'malware'): DisruptionCardPlay => ({
  id: `play-${attacker}`, attackerCompanyId: attacker,
  command: { type: 'PLAY_DISRUPTION_CARD', targetCompanyId: target, cardId },
})
function context(round = 8): DisruptionCardContext {
  const ids = ['C01', 'C02', 'C03', 'C04']
  return {
    round, content: structuredClone(content),
    state: {
      settings: { disruptionEnabled: true, cyberEnabled: true, hazardsEnabled: true, peace: false },
      companies: ids.map(companyId => ({
        companyId, lastCardRound: null, shieldThroughRound: 0, lastMajorIncidentRound: null,
        counterWindow: { resolveRound: round, equipmentThroughRound: round - 1, counters: [] },
        incidents: [], insurance: { enabled: false, coveredRound: null, averageInventoryCostVnd: 0, premiumVnd: 0, claims: [] },
      })),
      cardResolutions: [], seasonWindows: [], hazardSchedule: [],
    },
    companies: ids.map(companyId => ({
      companyId, openingCashVnd: 200_000_000, cashVnd: 200_000_000, mandatoryObligationsVnd: 20_000_000,
      insolvent: false, exposures: ['digital_order_channel', 'd2c_web', 'vendor_app'],
      affectedWeeklyVolumePacks: { channel_jam: 101, web_break: 101, malware: 101, data_lock: 101 },
      counterEffects: [],
    })),
  }
}
function roll(seed: number, kind: 'success' | 'trace', card = 'malware', round = 8, attacker = 'C01', target = 'C02') {
  return createRng(seedFor(seed, `risk.cards.${kind}:${attacker}:${target}:${card}`, round)).nextInt(10000)
}
// Small forced-fixture search, not a balance/frequency experiment.
const seeds = Array.from({ length: 64 }, (_, seed) => seed)
const successSeed = seeds.find(seed => roll(seed, 'success') < 7000)!
const failureSeed = seeds.find(seed => roll(seed, 'success') >= 7000)!
const traceSeed = seeds.find(seed => roll(seed, 'trace') < 5000)!
function resolve(ctx = context(), seed = successSeed, plays = [play()]) {
  return resolveDisruptionCards({ ...ctx, seed, plays })
}
function equip(ctx: DisruptionCardContext, family: DisruptionCardContext['companies'][number]['counterEffects'][number]['family'], star: 1 | 2 | 3,
  effects: { stage: 'prevention' | 'impact' | 'recovery'; reductionBps: number }[]) {
  ctx.state.companies[1].counterWindow.counters.push({ family, star })
  ctx.companies[1].counterEffects.push(...effects.map(effect => ({ family, ...effect })))
}

describe('disruption cards', () => {
  it(`ERROR frozen card content parses once while mutable state and plays still reject seed=${successSeed} week=8`, () => {
    const ctx = context(), expected = resolve(ctx)
    ctx.content = freezeSnapshot(structuredClone(ctx.content))
    const parse = vi.spyOn(RiskContentSchema, 'safeParse')
    try {
      for (let repeat = 0; repeat < 3; repeat++) {
        expect(getDisruptionCardRejection(ctx, play())).toBeNull()
        expect(resolve(ctx)).toEqual(expected)
      }
      expect(parse).toHaveBeenCalledTimes(1)
      const forged = { ...play(), command: { ...play().command, costVnd: 0 } }
      expect(() => getDisruptionCardRejection(ctx, forged)).toThrow()
      expect(() => resolve(ctx, successSeed, [forged])).toThrow()
      ctx.companies[0].cashVnd = -1
      expect(() => getDisruptionCardRejection(ctx, play())).toThrow()
      expect(() => resolve(ctx)).toThrow()
    } finally { parse.mockRestore() }
  })

  it.each([false, true])(`ERROR mutated card content rejects after successful reads shallowFrozen=%s seed=${successSeed} week=8`, shallowFrozen => {
    const ctx = context()
    if (shallowFrozen) Object.freeze(ctx.content)
    getDisruptionCardRejection(ctx, play())
    resolve(ctx)
    ctx.content.cards[0].costVnd = 1 as 6_000_000
    expect(() => getDisruptionCardRejection(ctx, play())).toThrow()
    expect(() => resolve(ctx)).toThrow()
  })

  it(`ERROR A01 unlock boundary and setup switches seed=${successSeed} week=7`, () => {
    expect(getDisruptionCardRejection(context(7), play())).toBe('NOT_UNLOCKED')
    expect(getDisruptionCardRejection(context(), play())).toBeNull()
    for (const flag of ['peace', 'disruptionEnabled'] as const) {
      const ctx = context()
      ctx.state.settings[flag] = flag === 'peace'
      const result = resolve(ctx)
      expect(result.rejected).toEqual([{ id: 'play-C01', code: 'DISABLED' }])
      expect(result.state.cardResolutions).toEqual([])
      expect(result.cash.map(row => row.cashVnd)).toEqual(ctx.companies.map(row => row.cashVnd))
    }
  })

  it(`ERROR A01 identity insolvency exposure and spend rejections seed=${successSeed} week=8`, () => {
    const cases: [string, (ctx: DisruptionCardContext, request: DisruptionCardPlay) => void][] = [
      ['UNKNOWN_ATTACKER', (_, request) => { request.attackerCompanyId = 'missing' }],
      ['UNKNOWN_TARGET', (_, request) => { request.command.targetCompanyId = 'missing' }],
      ['SELF_TARGET', (_, request) => { request.command.targetCompanyId = 'C01' }],
      ['ATTACKER_INSOLVENT', ctx => { ctx.companies[0].insolvent = true }],
      ['TARGET_INSOLVENT', ctx => { ctx.companies[1].insolvent = true }],
      ['TARGET_SHIELDED', ctx => { ctx.state.companies[1].shieldThroughRound = 8 }],
      ['COOLDOWN', ctx => { ctx.state.companies[0].lastCardRound = 8; ctx.round = 9; ctx.state.companies.forEach(row => { row.counterWindow = { resolveRound: 9, equipmentThroughRound: 8, counters: [] } }) }],
      ['SPEND_CAP', ctx => { ctx.companies[0].openingCashVnd = 79_999_999 }],
      ['INSUFFICIENT_CASH', ctx => { ctx.companies[0].cashVnd = 27_999_999 }],
      ['MISSING_EXPOSURE', (ctx, request) => { ctx.companies[1].exposures = []; request.command.cardId = 'web_break' }],
    ]
    for (const [code, setup] of cases) {
      const ctx = context(), request = play()
      setup(ctx, request)
      const result = resolve(ctx, successSeed, [request])
      expect(result.rejected, code).toEqual([{ id: request.id, code }])
      expect(result.state.cardResolutions, code).toEqual([])
      expect(result.effects, code).toEqual([])
      expect(result.tracePenalties, code).toEqual([])
      expect(result.cash[0].cashVnd, code).toBe(ctx.companies[0].cashVnd)
    }
    const exact = context()
    exact.companies[0].openingCashVnd = 80_000_000
    exact.companies[0].cashVnd = 28_000_000
    expect(getDisruptionCardRejection(exact, play())).toBeNull()
    exact.companies[1].exposures = []
    expect(getDisruptionCardRejection(exact, play())).toBeNull()
    exact.companies[1].exposures = ['d2c_web']
    expect(getDisruptionCardRejection(exact, play('C01', 'C02', 'channel_jam'))).toBeNull()
    expect(getDisruptionCardRejection(exact, play('C01', 'C02', 'data_lock'))).toBe('MISSING_EXPOSURE')
  })

  it(`ERROR A02 contested target full refund before rolls with no cooldown or trace seed=${successSeed} week=8`, () => {
    const requests = [play('C03'), play()]
    const ctx = context()
    const result = resolve(ctx, successSeed, requests)
    const reversed = context()
    reversed.companies.reverse()
    reversed.state.companies.reverse()
    expect(resolve(reversed, successSeed, [...requests].reverse())).toEqual(result)
    expect(result.state.cardResolutions.map(row => [row.attackerCompanyId, row.outcome, row.refundedVnd])).toEqual([
      ['C01', 'SUCCEEDED', 0], ['C03', 'REFUNDED', 8_000_000],
    ])
    expect(result.state.cardResolutions[1].traced).toBe(false)
    expect(result.cash.find(row => row.companyId === 'C03')!.cashVnd).toBe(200_000_000)
    expect(result.state.companies.find(row => row.companyId === 'C03')!.lastCardRound).toBeNull()
    expect(result.effects).toHaveLength(1)
    expect(ctx.state.cardResolutions).toEqual([])
    expect(requests[0].attackerCompanyId).toBe('C03')
    const invalidFirst = context()
    invalidFirst.companies[0].openingCashVnd = 0
    expect(resolve(invalidFirst, successSeed, requests).state.cardResolutions[0].attackerCompanyId).toBe('C03')
  })

  it(`ERROR A02 failure still reserves target slot and charges attacker seed=${failureSeed} week=8`, () => {
    const result = resolve(context(), failureSeed, [play(), play('C03')])
    expect(result.state.cardResolutions.map(row => row.outcome)).toEqual(['FAILED', 'REFUNDED'])
    expect(result.cash[0].cashVnd).toBe(192_000_000)
    expect(result.state.companies[0].lastCardRound).toBe(8)
    expect(result.state.companies[1].shieldThroughRound).toBe(0)
    expect(result.effects).toEqual([])
  })

  it.each([1, 2, 3] as const)('ERROR A03 correct typed prevention star=%i seed=17 week=8', star => {
    const reductions = [3000, 5500, 8500]
    const waf = context()
    equip(waf, 'WAF', 3, [{ stage: 'prevention', reductionBps: 9000 }])
    expect(resolve(waf, 17).state.cardResolutions).toEqual(resolve(context(), 17).state.cardResolutions)
    const edr = context()
    equip(edr, 'EDR', star, [{ stage: 'prevention', reductionBps: reductions[star - 1] }])
    const expected = roll(17, 'success') < 7000 * (10000 - reductions[star - 1]) / 10000
    expect(resolve(edr, 17).state.cardResolutions[0].outcome).toBe(expected ? 'SUCCEEDED' : 'FAILED')
    const data = resolve(edr, 17, [play('C01', 'C02', 'data_lock')])
    expect(data.state.cardResolutions[0].outcome).toBe(roll(17, 'success', 'data_lock') < 7000 * (10000 - reductions[star - 1]) / 10000 ? 'SUCCEEDED' : 'FAILED')
  })

  it.each(seeds.slice(0, 8))('ERROR base 70 percent and typed EDR thresholds seed=%i week=8', seed => {
    expect(resolve(context(), seed).state.cardResolutions[0].outcome).toBe(roll(seed, 'success') < 7000 ? 'SUCCEEDED' : 'FAILED')
    for (const [index, reductionBps] of [3000, 5500, 8500].entries()) {
      const ctx = context()
      equip(ctx, 'EDR', (index + 1) as 1 | 2 | 3, [{ stage: 'prevention', reductionBps }])
      expect(resolve(ctx, seed).state.cardResolutions[0].outcome).toBe(roll(seed, 'success') < 7000 * (10000 - reductionBps) / 10000 ? 'SUCCEEDED' : 'FAILED')
    }
  })

  it.each(content.cards.map(card => ({ card, seed: seeds.find(value => roll(value, 'success', card.id) < 7000)! })))
  ('ERROR catalogue $card.id price duration and effect seed=$seed week=8', ({ card, seed }) => {
    const result = resolve(context(), seed, [play('C01', 'C02', card.id)])
    expect(result.state.cardResolutions[0].chargedVnd).toBe(card.costVnd)
    expect(result.effects[0]).toEqual({
      playId: 'play-C01', targetCompanyId: 'C02', cardId: card.id, startedDay: 49, endsDayExclusive: 49 + card.days,
      throughputCutBps: 'throughputCutBps' in card ? card.throughputCutBps : 0,
      capacityCutBps: 'capacityCutBps' in card ? card.capacityCutBps : 0,
      stopsNewOrders: 'stopsNewOrders' in card, manualMode: 'manualMode' in card,
      disablesAutomation: 'disablesAutomation' in card, maxLostVolumePacks: 25, recoveryFeeVnd: card.recoveryFeeVnd,
    })
    expect(result.cash[0].cashVnd).toBe(200_000_000 - card.costVnd)
    expect(result.cash[1].cashVnd).toBe(200_000_000 - card.recoveryFeeVnd)
  })

  it(`ERROR A04 volume cap floors affected packs and preserves mandatory cash seed=${successSeed} week=8`, () => {
    for (const headroom of [0, 1, 123, 6_000_000, 10_000_000]) {
      const ctx = context()
      ctx.companies[1].cashVnd = 20_000_000 + headroom
      const result = resolve(ctx)
      expect(result.effects[0].recoveryFeeVnd).toBe(Math.min(6_000_000, headroom))
      expect(result.cash[1].cashVnd).toBeGreaterThanOrEqual(20_000_000)
      expect(result.cash[0].cashVnd).toBe(192_000_000)
    }
    expect(capDisruptionCardVolumeLoss(101, 100)).toBe(25)
    expect(capDisruptionCardVolumeLoss(101, 4)).toBe(4)
    expect(capDisruptionCardVolumeLoss(0, 100)).toBe(0)
    expect(capDisruptionCardVolumeLoss(3, 100)).toBe(0)
    const poor = context()
    poor.companies[1].cashVnd = 1
    expect(resolve(poor).cash[1].cashVnd).toBe(1)
    expect(resolve(poor).effects[0].recoveryFeeVnd).toBe(0)
  })

  it(`ERROR A04 simultaneous outgoing charges precede victim recovery fees seed=${successSeed} week=8`, () => {
    const ctx = context()
    ctx.companies[1].cashVnd = 28_000_000
    const result = resolve(ctx, successSeed, [play(), play('C02', 'C01')])
    expect(result.cash[1].cashVnd).toBe(20_000_000)
    expect(result.effects.find(row => row.targetCompanyId === 'C02')!.recoveryFeeVnd).toBe(0)
    expect(result.rejected).toEqual([])
  })

  it(`ERROR cooldown r+3 and shield r+1 r+2 boundaries seed=${successSeed} week=11`, () => {
    const previous = resolve().state
    for (const round of [9, 10, 11]) {
      const ctx = context(round)
      ctx.state = structuredClone(previous)
      ctx.state.companies.forEach(row => { row.counterWindow = { resolveRound: round, equipmentThroughRound: round - 1, counters: [] } })
      expect(getDisruptionCardRejection(ctx, play())).toBe(round === 11 ? null : 'TARGET_SHIELDED')
      expect(getDisruptionCardRejection(ctx, play('C01', 'C04'))).toBe(round === 11 ? null : 'COOLDOWN')
    }
    const failed = resolve(context(), failureSeed).state
    const ctx = context(9)
    ctx.state = failed
    ctx.state.companies.forEach(row => { row.counterWindow = { resolveRound: 9, equipmentThroughRound: 8, counters: [] } })
    expect(getDisruptionCardRejection(ctx, play('C03'))).toBeNull()
    expect(getDisruptionCardRejection(ctx, play())).toBe('COOLDOWN')
  })

  it(`ERROR A06 trace fine assessment goes to system with two-round trust penalty seed=${traceSeed} week=8`, () => {
    const ctx = context()
    equip(ctx, 'SOC/SIEM', 2, [{ stage: 'recovery', reductionBps: 4000 }])
    const result = resolve(ctx, traceSeed)
    expect(result.state.cardResolutions[0].traced).toBe(true)
    expect(result.tracePenalties).toEqual([{ playId: 'play-C01', attackerCompanyId: 'C01', fineVnd: 24_000_000, trustPenaltyRounds: 2 }])
    expect(result.cash[0].cashVnd).toBe(192_000_000)
    expect(result.cash[1].cashVnd).toBeLessThanOrEqual(200_000_000)
  })

  const failedTraceSeed = seeds.find(seed => roll(seed, 'success') >= 7000 && roll(seed, 'trace') < 5000)!
  it(`ERROR A06 failed attempts can be traced and fined seed=${failedTraceSeed} week=8`, () => {
    const ctx = context()
    equip(ctx, 'SOC/SIEM', 2, [{ stage: 'recovery', reductionBps: 4000 }])
    const result = resolve(ctx, failedTraceSeed)
    expect(result.state.cardResolutions[0]).toMatchObject({ outcome: 'FAILED', traced: true, refundedVnd: 0 })
    expect(result.tracePenalties[0].fineVnd).toBe(24_000_000)
    expect(result.effects).toEqual([])
    expect(result.cash[1].cashVnd).toBe(200_000_000)
  })

  it.each([null, 1, 2, 3] as const)('ERROR trace uses base or SOC star=%s seed=17 week=8', star => {
    const ctx = context()
    if (star !== null) equip(ctx, 'SOC/SIEM', star, [{ stage: 'recovery', reductionBps: [2000, 4000, 7000][star - 1] }])
    const expected = roll(17, 'trace') < (star === null ? 1000 : [3000, 5000, 7000][star - 1])
    expect(resolve(ctx, 17).state.cardResolutions[0].traced).toBe(expected)
  })

  it(`ERROR impact and recovery do not become prevention or double-discount downtime seed=${successSeed} week=8`, () => {
    const jamSeed = seeds.find(seed => roll(seed, 'success', 'channel_jam') < 7000)!
    const jam = context()
    jam.companies[1].affectedWeeklyVolumePacks.channel_jam = 7000
    equip(jam, 'Anti-DDoS', 3, [{ stage: 'impact', reductionBps: 9500 }])
    const jamResult = resolve(jam, jamSeed, [play('C01', 'C02', 'channel_jam')])
    expect(jamResult.effects[0].throughputCutBps).toBe(300)
    expect(jamResult.effects[0].endsDayExclusive).toBe(51)
    const dataSeed = seeds.find(seed => roll(seed, 'success', 'data_lock') < 7000)!
    const data = context()
    equip(data, 'Backup/DR', 3, [{ stage: 'impact', reductionBps: 9000 }, { stage: 'recovery', reductionBps: 9000 }])
    const effect = resolve(data, dataSeed, [play('C01', 'C02', 'data_lock')]).effects[0]
    expect(effect.endsDayExclusive).toBe(50)
    expect(effect.manualMode).toBe(true)
    expect(effect.maxLostVolumePacks).toBe(25)
    expect(effect.recoveryFeeVnd).toBe(10_000_000)
    const malwareBackup = context()
    equip(malwareBackup, 'Backup/DR', 3, [{ stage: 'impact', reductionBps: 9000 }])
    expect(resolve(malwareBackup).effects[0].capacityCutBps).toBe(5000)
    expect(resolve(malwareBackup).effects[0].endsDayExclusive).toBe(52)
    const backup1 = context()
    equip(backup1, 'Backup/DR', 1, [{ stage: 'impact', reductionBps: 3000 }, { stage: 'recovery', reductionBps: 3000 }])
    expect(resolve(backup1, dataSeed, [play('C01', 'C02', 'data_lock')]).effects[0].endsDayExclusive,
      `ERROR Backup applies once seed=${dataSeed} week=8`).toBe(52)
    backup1.content.cards[3].counters.reverse()
    expect(resolve(backup1, dataSeed, [play('C01', 'C02', 'data_lock')]).effects[0].endsDayExclusive,
      `ERROR Backup counter ordering seed=${dataSeed} week=8`).toBe(52)
    const soc = context()
    equip(soc, 'SOC/SIEM', 2, [{ stage: 'recovery', reductionBps: 4000 }])
    expect(resolve(soc).effects[0].endsDayExclusive).toBe(51)
    expect(resolve(soc).effects[0].capacityCutBps).toBe(5000)
  })

  const jamSeed = seeds.find(seed => roll(seed, 'success', 'channel_jam') < 7000)!
  it(`ERROR global impact recovery and prevention caps seed=${jamSeed} week=8`, () => {
    const ctx = context()
    ctx.companies[1].affectedWeeklyVolumePacks.channel_jam = 7000
    equip(ctx, 'Anti-DDoS', 3, [{ stage: 'impact', reductionBps: 10000 }])
    equip(ctx, 'Cloud', 3, [{ stage: 'recovery', reductionBps: 10000 }])
    const effect = resolve(ctx, jamSeed, [play('C01', 'C02', 'channel_jam')]).effects[0]
    expect(effect.throughputCutBps).toBe(360)
    expect(effect.endsDayExclusive).toBe(50)
    const edr = context()
    equip(edr, 'EDR', 3, [{ stage: 'prevention', reductionBps: 10000 }])
    expect(resolve(edr, jamSeed).state.cardResolutions[0].outcome).toBe(roll(jamSeed, 'success') < 350 ? 'SUCCEEDED' : 'FAILED')
  })

  it.each([0, 3, 4, 6, 11, 12, 101, 7000, Number.MAX_SAFE_INTEGER])(`ERROR R10 #10 combined jam mitigation preserves 3 percent residual and 25 percent upper cap packs=%i seed=${jamSeed} week=8`, affected => {
    const ctx = context()
    ctx.companies[1].affectedWeeklyVolumePacks.channel_jam = affected
    equip(ctx, 'Anti-DDoS', 3, [{ stage: 'impact', reductionBps: 9500 }])
    equip(ctx, 'Cloud', 3, [{ stage: 'recovery', reductionBps: 5000 }])
    const before = structuredClone(ctx)
    const effect = resolve(ctx, jamSeed, [play('C01', 'C02', 'channel_jam')]).effects[0]!
    const days = effect.endsDayExclusive - effect.startedDay
    const noDefense = capDisruptionCardVolumeLoss(affected, Number(BigInt(affected) * 6000n * 2n / 70_000n))
    const actual = capDisruptionCardVolumeLoss(affected, Number(BigInt(affected) * BigInt(effect.throughputCutBps) * BigInt(days) / 70_000n))
    expect(days).toBe(affected === 6 || affected === 11 ? 2 : 1)
    expect(effect.throughputCutBps).toBeGreaterThanOrEqual(0)
    expect(effect.throughputCutBps).toBeLessThanOrEqual(6000)
    expect(actual).toBeGreaterThanOrEqual(Number((BigInt(noDefense) * 300n + 9999n) / 10000n))
    expect(actual).toBeLessThanOrEqual(effect.maxLostVolumePacks)
    expect(effect.maxLostVolumePacks).toBe(Number(BigInt(affected) / 4n))
    expect(capDisruptionCardVolumeLoss(affected, affected)).toBe(effect.maxLostVolumePacks)
    if (affected === 7000) {
      expect(noDefense).toBe(1200)
      expect(actual).toBe(36)
      expect(effect.throughputCutBps).toBe(360)
    }
    expect(ctx).toEqual(before)
  })

  it(`ERROR same-threat active cyber blocks cards without blocking unrelated threats seed=${successSeed} week=8`, () => {
    const ctx = context()
    ctx.state.companies[1].incidents.push({
      id: 'cyber-1', source: { kind: 'CYBER', threat: 'malware' }, scope: { kind: 'COMPANY', companyId: 'C02' },
      startedDay: 48, endsDayExclusive: 50, affectedWeeklyVolumePacks: 0, lostVolumePacks: 0, lostStockPacks: 0,
      exposedStockCostVnd: 0, lostStockCostVnd: 0, recoveryFeeVnd: 0, directLossCapVnd: 0,
    })
    expect(getDisruptionCardRejection(ctx, play())).toBe('ACTIVE_INCIDENT')
    expect(getDisruptionCardRejection(ctx, play('C01', 'C02', 'web_break'))).toBeNull()
    ctx.state.companies[1].incidents[0].endsDayExclusive = 49
    expect(getDisruptionCardRejection(ctx, play())).toBeNull()
  })

  it(`ERROR reject duplicate attacker before economics and duplicate IDs before mutation seed=${successSeed} week=8`, () => {
    const requests = [play(), { ...play('C01', 'C03'), id: 'another-play' }]
    const result = resolve(context(), successSeed, requests)
    expect(result.rejected.map(row => row.code)).toEqual(['DUPLICATE_CARD', 'DUPLICATE_CARD'])
    expect(result.state.cardResolutions).toEqual([])
    expect(result.cash[0].cashVnd).toBe(200_000_000)
    expect(() => resolve(context(), successSeed, [play(), play()])).toThrow('Duplicate card play id')
    const prior = resolve()
    const ctx = context()
    ctx.state = prior.state
    expect(() => resolve(ctx)).toThrow('already resolved')
  })

  it(`ERROR trust boundaries reject forged command economics invalid counters and unsafe numbers seed=${successSeed} week=8`, () => {
    for (const value of [-1, 0.5, Number.MAX_SAFE_INTEGER + 1, Infinity, NaN]) {
      const ctx = context()
      ctx.companies[0].openingCashVnd = value
      expect(() => resolve(ctx)).toThrow()
      expect(() => capDisruptionCardVolumeLoss(value, 0)).toThrow()
      expect(() => capDisruptionCardVolumeLoss(100, value)).toThrow()
    }
    const forged = { ...play(), command: { ...play().command, costVnd: 0 } }
    expect(() => resolve(context(), successSeed, [forged])).toThrow()
    const late = context()
    late.state.companies[1].counterWindow.equipmentThroughRound = 8
    expect(() => resolve(late)).toThrow()
    const stale = context()
    stale.state.companies[1].counterWindow = { resolveRound: 7, equipmentThroughRound: 6, counters: [] }
    expect(() => resolve(stale)).toThrow('counter window')
    const missing = context()
    equip(missing, 'EDR', 1, [])
    expect(() => resolve(missing)).toThrow('Missing authoritative counter effect')
    const unequipped = context()
    unequipped.companies[1].counterEffects.push({ family: 'EDR', stage: 'prevention', reductionBps: 3000 })
    expect(() => resolve(unequipped)).toThrow('equipment effective')
    const wrongStage = context()
    equip(wrongStage, 'SOC/SIEM', 2, [{ stage: 'prevention', reductionBps: 4000 }])
    expect(() => resolve(wrongStage)).toThrow()
    const duplicate = context()
    duplicate.companies[0] = duplicate.companies[1]
    expect(() => resolve(duplicate)).toThrow('exactly one row')
    const changedContent = context()
    changedContent.content.cards[0].costVnd = 1 as 6_000_000
    expect(() => resolve(changedContent)).toThrow()
  })

  it(`ERROR safe integer maximum loss and cash arithmetic remain exact seed=${successSeed} week=8`, () => {
    const maximum = Number.MAX_SAFE_INTEGER
    expect(capDisruptionCardVolumeLoss(maximum, maximum)).toBe(Number(BigInt(maximum) / 4n))
    const ctx = context()
    ctx.companies.forEach(company => { company.openingCashVnd = maximum; company.cashVnd = maximum; company.mandatoryObligationsVnd = maximum - 8_000_001 })
    const result = resolve(ctx)
    expect(result.cash[0].cashVnd).toBe(maximum - 8_000_000)
    expect(result.cash[1].cashVnd).toBe(maximum - 6_000_000)
    expect(RiskMatchStateSchema.safeParse(result.state).success).toBe(true)
  })

  it(`ERROR isolated named streams input immutability and week-52 bounds seed=${successSeed} week=52`, () => {
    const ctx = context()
    const before = structuredClone(ctx)
    const expected = resolve(ctx)
    createRng(seedFor(successSeed, 'market', 8)).nextU32()
    createRng(seedFor(successSeed, 'risk.cyber', 8)).nextU32()
    createRng(seedFor(successSeed, 'risk.hazards', 8)).nextU32()
    expect(resolve(ctx)).toEqual(expected)
    expect(ctx).toEqual(before)
    const renamed = play(); renamed.id = 'opaque-other-id'
    expect(resolve(ctx, successSeed, [renamed]).state.cardResolutions[0].outcome).toBe(expected.state.cardResolutions[0].outcome)
    const unrelated = resolve(ctx, successSeed, [play(), play('C03', 'C04')])
    expect(unrelated.state.cardResolutions[0]).toEqual(expected.state.cardResolutions[0])
    const lastSeed = seeds.find(seed => roll(seed, 'success', 'malware', 52) < 7000)!
    const last = resolve(context(52), lastSeed)
    expect(last.effects[0].endsDayExclusive).toBeLessThanOrEqual(364)
    expect(last.state.companies[1].shieldThroughRound).toBe(54)
    expect(RiskMatchStateSchema.safeParse(last.state).success).toBe(true)
    expect(resolve(context(), successSeed, []).effects).toEqual([])
  })
})
