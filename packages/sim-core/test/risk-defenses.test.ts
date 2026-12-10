import { describe, expect, it, vi } from 'vitest'
import { TechContentSchema, type RiskCompanyState, type TechEffect } from '@tc/contracts'
import { freezeSnapshot } from '../src/immutable-validation.ts'
import { betaTech } from '../../content/src/beta-tech.ts'
import {
  applyCyberDefenseReduction, capCyberMitigatedLoss, getCyberCounterEffects, getCyberDefenseProfile,
  getCyberRecoveryDays, type CyberDefenseInput, type CyberThreat,
} from '../src/risk/defenses.ts'

type Counter = RiskCompanyState['counterWindow']['counters'][number]
function input(counters: Counter[] = [], vendorEffects: TechEffect[] = []): CyberDefenseInput {
  return {
    round: 12, content: structuredClone(betaTech),
    counterWindow: { resolveRound: 12, equipmentThroughRound: 11, counters },
    vendorEffects, cloudCounterEffects: [],
  }
}
function profile(context: CyberDefenseInput, threat: CyberThreat = 'channel_jam', exposed = true) {
  return getCyberDefenseProfile({ ...context, threat, exposed })
}
function bkav(count: number) {
  return structuredClone(betaTech.vendors.find(vendor => vendor.id === 'bkav')!.thresholds.find(tier => tier.count === count)!.effects)
}
const all: Counter[] = [
  { family: 'Anti-DDoS', star: 3 }, { family: 'WAF', star: 3 }, { family: 'EDR', star: 3 },
  { family: 'Backup/DR', star: 3 }, { family: 'NGFW', star: 3 }, { family: 'SOC/SIEM', star: 3 },
]

describe('cyber defenses (abstract mechanics only)', () => {
  it('ERROR frozen catalogue parses once across defense exports and mutable windows still reject week=12', () => {
    const context = input(all)
    const expected = profile(context)
    context.content = freezeSnapshot(structuredClone(context.content))
    const parse = vi.spyOn(TechContentSchema, 'safeParse')
    try {
      for (let repeat = 0; repeat < 3; repeat++) {
        expect(profile(context)).toEqual(expected)
        expect(getCyberCounterEffects(context)).toHaveLength(7)
        expect(capCyberMitigatedLoss(10000, 0, context.content)).toBe(300)
      }
      expect(parse).toHaveBeenCalledTimes(1)
      context.counterWindow.equipmentThroughRound = 12
      expect(() => getCyberCounterEffects(context)).toThrow()
      expect(() => profile(context)).toThrow()
      expect(() => capCyberMitigatedLoss(-1, 0, context.content)).toThrow()
    } finally { parse.mockRestore() }
  })

  it.each([false, true])('ERROR mutated catalogue rejects after successful reads shallowFrozen=%s week=12', shallowFrozen => {
    const context = input()
    if (shallowFrozen) Object.freeze(context.content)
    getCyberCounterEffects(context)
    profile(context)
    capCyberMitigatedLoss(10000, 0, context.content)
    context.content.rules.caps.cyberImpactReductionBps = -1 as 9700
    expect(() => getCyberCounterEffects(context)).toThrow()
    expect(() => profile(context)).toThrow()
    expect(() => capCyberMitigatedLoss(10000, 0, context.content)).toThrow()
  })

  it.each([1, 2, 3] as const)('ERROR catalogue coefficients replace lower stars star=%i week=12', star => {
    const effects = getCyberCounterEffects(input(all.map(counter => ({ ...counter, star }))))
    const expected: [Counter['family'], 'prevention' | 'impact' | 'recovery', number][] = [
      ['Anti-DDoS', 'impact', [4000, 7000, 9500][star - 1]!],
      ['WAF', 'prevention', [3500, 6000, 9000][star - 1]!],
      ['EDR', 'prevention', [3000, 5500, 8500][star - 1]!],
      ['Backup/DR', 'impact', [3000, 6000, 9000][star - 1]!],
      ['Backup/DR', 'recovery', [3000, 6000, 9000][star - 1]!],
      ['NGFW', 'prevention', [2000, 4500, 7500][star - 1]!],
      ['SOC/SIEM', 'recovery', [2000, 4000, 7000][star - 1]!],
    ]
    expect(effects).toHaveLength(expected.length)
    for (const [family, stage, reductionBps] of expected) expect(effects).toContainEqual({ family, stage, reductionBps })
  })

  it('ERROR coefficients come from the pinned content rather than engine constants week=12', () => {
    const context = input([{ family: 'WAF', star: 2 }])
    const family = context.content.families.find(row => row.id === 'waf')!
    if (family.kind !== 'PASSIVE') throw new Error('ERROR WAF fixture week=12')
    family.stars[1].effects[0]!.value = 4321
    expect(applyCyberDefenseReduction(10000, profile(context, 'web_break').prevention)).toBe(5679)
  })

  it.each([
    ['channel_jam', 10000, 500, 10000, 7],
    ['web_break', 1000, 10000, 10000, 3],
    ['malware', 1500, 10000, 1000, 3],
    ['data_lock', 1500, 10000, 1000, 2],
    ['network_incident', 2500, 10000, 10000, 3],
  ] as const)('ERROR threat-local stages %s week=12', (threat, prevention, impact, dataLoss, days) => {
    const result = profile(input(all), threat)
    expect(applyCyberDefenseReduction(10000, result.prevention)).toBe(prevention)
    expect(applyCyberDefenseReduction(10000, result.impact)).toBe(impact)
    expect(applyCyberDefenseReduction(10000, result.dataLoss)).toBe(dataLoss)
    expect(getCyberRecoveryDays(7, result.recovery)).toBe(days)
  })

  it('ERROR no exposure or no matching counter means no effect including vendor synergy week=12', () => {
    const withDefense = profile(input(all, bkav(5)), 'web_break', false)
    const wrongDefense = profile(input([{ family: 'WAF', star: 3 }], bkav(5)))
    const noDefense = profile(input([], bkav(5)))
    for (const result of [withDefense, wrongDefense, noDefense]) {
      for (const stage of Object.values(result)) expect(applyCyberDefenseReduction(10000, stage)).toBe(10000)
    }
    expect(getCyberCounterEffects(input())).toEqual([])
  })

  it('ERROR S17 Anti-DDoS 3 plus highest Bkav 5 clamps impact at 97 percent week=12', () => {
    const context = input([{ family: 'Anti-DDoS', star: 3 }], bkav(5))
    const result = profile(context)
    expect(result.impact.reductionsBps).toEqual([9500, 4000])
    expect(applyCyberDefenseReduction(10000, result.impact)).toBe(300)
    expect(applyCyberDefenseReduction(7000, result.prevention)).toBe(7000)
    expect(getCyberRecoveryDays(7, result.recovery)).toBe(7)
    expect(applyCyberDefenseReduction(0, result.impact)).toBe(0)
    const lower = profile(input([{ family: 'Anti-DDoS', star: 3 }], bkav(2)))
    expect(applyCyberDefenseReduction(10000, lower.impact)).toBe(450)
  })

  it('ERROR Backup protects separate data damage and duration without blocking or twice discounting downtime week=12', () => {
    const result = profile(input([{ family: 'Backup/DR', star: 2 }]), 'data_lock')
    expect(applyCyberDefenseReduction(7000, result.prevention)).toBe(7000)
    expect(getCyberRecoveryDays(7, result.recovery)).toBe(3)
    expect(applyCyberDefenseReduction(3000, result.impact)).toBe(3000)
    expect(applyCyberDefenseReduction(10000, result.dataLoss)).toBe(4000)
    const malware = profile(input([{ family: 'Backup/DR', star: 2 }]), 'malware')
    expect(getCyberRecoveryDays(7, malware.recovery)).toBe(7)
    expect(applyCyberDefenseReduction(5000, malware.impact)).toBe(5000)
    expect(applyCyberDefenseReduction(10000, malware.dataLoss)).toBe(4000)
  })

  it('ERROR SOC recovery and Bkav apply once, with recovery and total impact caps week=12', () => {
    const result = profile(input([{ family: 'SOC/SIEM', star: 3 }], bkav(5)), 'web_break')
    expect(result.recovery.reductionsBps).toEqual([7000, 2500])
    expect(getCyberRecoveryDays(100, result.recovery)).toBe(23)
    expect(applyCyberDefenseReduction(7000, result.prevention)).toBe(7000)
    const backupSoc = profile(input(all, bkav(5)), 'data_lock')
    expect(getCyberRecoveryDays(100, backupSoc.recovery)).toBe(15)
    expect(getCyberRecoveryDays(3, backupSoc.recovery)).toBe(1)
    expect(capCyberMitigatedLoss(10000, 1, betaTech)).toBe(300)
    expect(capCyberMitigatedLoss(101, 0, betaTech)).toBe(4)
    expect(capCyberMitigatedLoss(0, 10, betaTech)).toBe(0)
    expect(capCyberMitigatedLoss(100, 120, betaTech)).toBe(100)
    expect(capCyberMitigatedLoss(100, 40, betaTech)).toBe(40)
  })

  it('ERROR R10 #10 shared card cap matches the content-driven cyber floor seed=1 week=8', () => {
    expect(capCyberMitigatedLoss(1200, 30, 9700)).toBe(36)
    for (const base of [0, 1, 101, 1200, Number.MAX_SAFE_INTEGER]) {
      expect(capCyberMitigatedLoss(base, 0, 9700)).toBe(capCyberMitigatedLoss(base, 0, betaTech))
    }
    for (const cap of [-1, 0.5, 10001, Infinity, NaN]) expect(() => capCyberMitigatedLoss(1200, 30, cap)).toThrow()
  })

  it('ERROR prevention cap stays separate from impact and recovery caps week=12', () => {
    const context = input([{ family: 'WAF', star: 3 }])
    const family = context.content.families.find(row => row.id === 'waf')!
    if (family.kind !== 'PASSIVE') throw new Error('ERROR WAF fixture week=12')
    family.stars[2].effects[0]!.value = 10000
    family.stars[2].effects[0]!.cap = 10000
    const result = profile(context, 'web_break')
    expect(applyCyberDefenseReduction(10000, result.prevention)).toBe(500)
    expect(applyCyberDefenseReduction(10000, result.impact)).toBe(10000)
    expect(getCyberRecoveryDays(7, result.recovery)).toBe(7)
  })

  it('ERROR exact remaining fractions and safe integer bases floor only once week=12', () => {
    const reduction = { reductionsBps: [3333, 2222], capBps: 9700 }
    expect(applyCyberDefenseReduction(19, reduction)).toBe(9)
    expect(applyCyberDefenseReduction(19, { ...reduction, reductionsBps: [...reduction.reductionsBps].reverse() })).toBe(9)
    const base = Number.MAX_SAFE_INTEGER
    expect(applyCyberDefenseReduction(base, reduction)).toBe(Number(BigInt(base) * 6667n * 7778n / 100000000n))
    expect(getCyberRecoveryDays(base, reduction)).toBe(Number((BigInt(base) * 6667n * 7778n + 99999999n) / 100000000n))
    expect(applyCyberDefenseReduction(base, { reductionsBps: [], capBps: 9700 })).toBe(base)
    expect(capCyberMitigatedLoss(base, 0, betaTech)).toBe(Number((BigInt(base) * 300n + 9999n) / 10000n))
  })

  it('ERROR pre-week snapshot excludes current purchases and rejects stale windows week=12', () => {
    const before = input()
    const saved = structuredClone(before)
    const nextWeek = input([{ family: 'EDR', star: 3 }])
    nextWeek.round = 13
    nextWeek.counterWindow = { ...nextWeek.counterWindow, resolveRound: 13, equipmentThroughRound: 12 }
    expect(profile(before, 'malware').prevention.reductionsBps).toEqual([])
    expect(profile(nextWeek, 'malware').prevention.reductionsBps).toEqual([8500])
    expect(before).toEqual(saved)
    before.counterWindow.equipmentThroughRound = 12
    expect(() => profile(before)).toThrow()
    before.counterWindow = { resolveRound: 11, equipmentThroughRound: 10, counters: [] }
    expect(() => getCyberCounterEffects(before)).toThrow('snapshot')
  })

  it('ERROR Cloud has explicit measured inputs, not its infrastructure-cost coefficient week=12', () => {
    const context = input([{ family: 'Cloud', star: 3 }])
    expect(() => profile(context)).toThrow('to measure')
    context.cloudCounterEffects = [{ family: 'Cloud', stage: 'recovery', reductionBps: 4000 }]
    expect(getCyberRecoveryDays(7, profile(context).recovery)).toBe(5)
    expect(profile(context, 'web_break').recovery.reductionsBps).toEqual([])
    context.cloudCounterEffects.push({ family: 'Cloud', stage: 'impact', reductionBps: 3000 })
    expect(applyCyberDefenseReduction(10000, profile(context).impact)).toBe(7000)
    expect(getCyberCounterEffects(context)).toHaveLength(2)
  })

  it('ERROR malformed boundary and overflow inputs are rejected week=12', () => {
    const duplicate = input([{ family: 'EDR', star: 1 }, { family: 'EDR', star: 3 }])
    expect(() => profile(duplicate)).toThrow()
    const unavailable = input([{ family: 'EDR', star: 1 }])
    unavailable.content.families.find(row => row.id === 'edr')!.enabled = false
    expect(() => getCyberCounterEffects(unavailable)).toThrow('Unavailable')
    const missing = input([{ family: 'WAF', star: 1 }])
    const waf = missing.content.families.find(row => row.id === 'waf')!
    if (waf.kind !== 'PASSIVE') throw new Error('ERROR WAF fixture week=12')
    waf.stars[0].effects[0] = structuredClone(betaTech.vendors[0]!.thresholds[0]!.effects[0]!)
    expect(() => getCyberCounterEffects(missing)).toThrow('Missing defense coefficient')
    const cloud = input()
    cloud.cloudCounterEffects = [{ family: 'Cloud', stage: 'impact', reductionBps: 1000 }]
    expect(() => profile(cloud)).toThrow('pre-week equipment')
    cloud.counterWindow.counters = [{ family: 'Cloud', star: 1 }]
    cloud.cloudCounterEffects.push({ family: 'Cloud', stage: 'impact', reductionBps: 2000 })
    expect(() => profile(cloud)).toThrow('distinct typed stages')
    for (const bad of [-1, 0.5, Number.MAX_SAFE_INTEGER + 1, Infinity, NaN]) {
      expect(() => applyCyberDefenseReduction(bad, { reductionsBps: [], capBps: 9700 })).toThrow()
      expect(() => getCyberRecoveryDays(bad, { reductionsBps: [], capBps: 8500 })).toThrow()
      expect(() => capCyberMitigatedLoss(bad, 0, betaTech)).toThrow()
    }
    expect(() => getCyberRecoveryDays(0, { reductionsBps: [], capBps: 8500 })).toThrow()
    expect(() => applyCyberDefenseReduction(1, { reductionsBps: [10001], capBps: 9700 })).toThrow()
    expect(() => applyCyberDefenseReduction(1, { reductionsBps: [], capBps: -1 })).toThrow()
  })

  it('ERROR input order does not change results and caller objects remain untouched week=12', () => {
    const context = input(all, bkav(5)), original = structuredClone(context)
    const effects = getCyberCounterEffects(context)
    const result = profile(context, 'data_lock')
    expect(context).toEqual(original)
    const reversed = structuredClone(context)
    reversed.counterWindow.counters.reverse()
    reversed.vendorEffects.reverse()
    expect(getCyberCounterEffects(reversed)).toEqual(effects)
    expect(profile(reversed, 'data_lock')).toEqual(result)
  })
})
