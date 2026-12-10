import { describe, expect, it, vi } from 'vitest'
import { RiskCompanyStateSchema, RiskIncidentSchema, TechContentSchema, type RiskCompanyState, type RiskContent } from '@tc/contracts'
import { freezeSnapshot } from '../src/immutable-validation.ts'
import { betaTech } from '../../content/src/beta-tech.ts'
import { resolveCyberIncidents, type CyberIncidentInput } from '../src/risk/cyber.ts'
import { createRng, seedFor } from '../src/rng/index.ts'
import type { CyberThreat } from '../src/risk/defenses.ts'

const content: RiskContent['cyber'] = {
  totalWeeklyBaseHazardBps: 15, exposureMultiplierBps: [5000, 20000], earlyProtectionRounds: 3, majorIncidentCooldownRounds: 4,
  weeklyCapacityLossCapBps: 3000, directLossCapBpsOfPositiveEquity: 500, directLossCapBpsOfOpeningCash: 3000,
}
const impact = { baseDays: 4, affectedWeeklyVolumePacks: 1000, throughputCutBps: 6000, dataLossVnd: 4_000_000, recoveryFeeVnd: 2_000_000 }
const allThreats: CyberThreat[] = ['channel_jam', 'web_break', 'malware', 'data_lock', 'network_incident']
type Counter = RiskCompanyState['counterWindow']['counters'][number]

function input(seed: number, round = 10, over: Partial<CyberIncidentInput['companies'][number]> = {}, threats: CyberThreat[] = ['malware']): CyberIncidentInput {
  return {
    seed, round, matchWeeks: 52, tutorial: false, content, techContent: structuredClone(betaTech),
    settings: { disruptionEnabled: true, cyberEnabled: true, hazardsEnabled: true, peace: false },
    companies: [{
      companyId: 'C01', equityVnd: 1_000_000_000, openingCashVnd: 500_000_000, cashVnd: 300_000_000, mandatoryObligationsVnd: 0,
      exposureBps: 20000, exposedThreats: threats,
      impacts: Object.fromEntries(threats.map(threat => [threat, impact])), vendorEffects: [], cloudCounterEffects: [],
      risk: {
        companyId: 'C01', lastCardRound: null, shieldThroughRound: 0, lastMajorIncidentRound: null,
        counterWindow: { resolveRound: round, equipmentThroughRound: round - 1, counters: [] },
        incidents: [], insurance: { enabled: false, coveredRound: null, averageInventoryCostVnd: 0, premiumVnd: 0, claims: [] },
      },
      ...over,
    }],
  }
}
const withCounters = (context: CyberIncidentInput, counters: Counter[]) => {
  context.companies[0]!.risk.counterWindow.counters = counters
  return context
}
// White-box: the engine rolls once per company/round on this stream (1e-8 units); scanning rolls is cheap, the engine is not.
const rollOf = (seed: number, round = 10) => createRng(seedFor(seed, 'risk.cyber:C01', round)).nextInt(100_000_000)
const hasHit = (context: CyberIncidentInput) => resolveCyberIncidents(context).effects.length > 0
const scan: { seed: number; roll: number }[] = []
for (let seed = 0; scan.length < 40; seed++) if (rollOf(seed) < 300_000) scan.push({ seed, roll: rollOf(seed) })
const hit = scan.map(row => row.seed)

describe('random cyber incidents (abstract game mechanics only)', () => {
  it('ERROR each frozen tech snapshot parses once across threats and repeated cyber calls seed=0 week=10', () => {
    const context = input(0, 10, {}, allThreats)
    const expected = resolveCyberIncidents(context)
    context.techContent = freezeSnapshot(structuredClone(context.techContent))
    const parse = vi.spyOn(TechContentSchema, 'safeParse')
    try {
      for (let repeat = 0; repeat < 3; repeat++) expect(resolveCyberIncidents(context)).toEqual(expected)
      expect(parse).toHaveBeenCalledTimes(2)
      const snapshots = parse.mock.calls.map(([value]) => value)
      expect(new Set(snapshots).size).toBe(snapshots.length)
      expect(snapshots.every(Object.isFrozen)).toBe(true)
      context.companies[0]!.cashVnd = -1
      expect(() => resolveCyberIncidents(context)).toThrow()
    } finally { parse.mockRestore() }
  })

  it.each([false, true])('ERROR mutated cyber tech content rejects after successful reads shallowFrozen=%s seed=0 week=10', shallowFrozen => {
    const context = input(0)
    if (shallowFrozen) Object.freeze(context.techContent)
    resolveCyberIncidents(context)
    context.techContent.rules.caps.cyberImpactReductionBps = -1 as 9700
    expect(() => resolveCyberIncidents(context)).toThrow()
  })

  it('ERROR hazard is exactly the exposure-scaled 15 bps total on its own stream seed=0 week=10', () => {
    // 20000 bps exposure x 15 bps = 0.30%; 5000 bps exposure = 0.075%
    for (const { seed, roll } of scan.slice(0, 12)) {
      expect(hasHit(input(seed))).toBe(true)
      expect(hasHit(input(seed, 10, { exposureBps: 5000 }))).toBe(roll < 75_000)
    }
    for (let seed = 0; seed < 150; seed++) if (rollOf(seed) >= 300_000) expect(hasHit(input(seed))).toBe(false)
  })
  it('ERROR no incident in the quiet first three weeks, tutorial, disabled or without exposure seed=0 week=3', () => {
    for (const seed of hit.slice(0, 6)) {
      const early = rollOf(seed, 3) < 300_000
      expect(early ? hasHit(input(seed, 3)) : false).toBe(false)
      expect(hasHit({ ...input(seed), tutorial: true })).toBe(false)
      expect(hasHit({ ...input(seed), settings: { ...input(seed).settings, cyberEnabled: false } })).toBe(false)
      expect(hasHit(input(seed, 10, { exposedThreats: [], impacts: {} }))).toBe(false)
    }
    const seed = Array.from({ length: 5000 }, (_, i) => i).find(i => rollOf(i, 4) < 300_000)!
    expect(hasHit(input(seed, 3))).toBe(false)
    expect(hasHit(input(seed, 4))).toBe(true)
  })
  it('ERROR the 15 bps is a total, not per threat seed=0 week=10', () => {
    for (const seed of hit.slice(0, 6)) expect(hasHit(input(seed, 10, {}, allThreats))).toBe(true)
    const quiet = Array.from({ length: 200 }, (_, i) => i).filter(i => rollOf(i) >= 300_000)
    for (const seed of quiet.slice(0, 6)) expect(hasHit(input(seed, 10, {}, allThreats))).toBe(false)
  })
  it('ERROR prevention counters only shrink the hazard of their own threat seed=0 week=10', () => {
    // EDR 3 star removes 85% of the malware share: 300000 -> 45000
    for (const { seed, roll } of scan.slice(0, 12)) {
      expect(hasHit(withCounters(input(seed), [{ family: 'EDR', star: 3 }]))).toBe(roll < 45_000)
      expect(hasHit(withCounters(input(seed), [{ family: 'WAF', star: 3 }]))).toBe(true)
    }
  })
  it('ERROR incident is a valid schema row inside the cap, with recovery shortening it seed=hit week=10', () => {
    const seed = hit[0]!
    const plain = resolveCyberIncidents(input(seed)).effects[0]!
    expect(RiskIncidentSchema.safeParse(plain.incident).success).toBe(true)
    expect(plain).toMatchObject({ threat: 'malware', durationDays: 4, majorIncidentRound: 10 })
    expect(plain.incident.startedDay).toBeGreaterThanOrEqual(63)
    expect(plain.incident.startedDay).toBeLessThan(70)
    expect(plain.lostVolumePacks).toBeLessThanOrEqual(300)
    const soc = resolveCyberIncidents(withCounters(input(seed), [{ family: 'SOC/SIEM', star: 3 }])).effects[0]
    // the SOC changes only the shared roll's recovery bucket; a prevention-free counter keeps the same hit
    expect(soc?.durationDays).toBeLessThan(plain.durationDays)
    expect(soc!.lostVolumePacks).toBeLessThan(plain.lostVolumePacks)
  })
  it('ERROR direct loss obeys min(5% equity - 1, 30% opening cash) and reserved obligations seed=hit week=10', () => {
    const seed = hit[0]!
    const poor = resolveCyberIncidents(input(seed, 10, { equityVnd: 20_000_000 })).effects[0]!
    expect(poor.directLossCapVnd).toBe(999_999)
    expect(poor.recoveryFeeVnd).toBe(999_999)
    expect(resolveCyberIncidents(input(seed, 10, { equityVnd: -5 })).effects[0]!.recoveryFeeVnd).toBe(0)
    expect(resolveCyberIncidents(input(seed, 10, { cashVnd: 300_000_000, mandatoryObligationsVnd: 300_000_000 })).effects[0]!.recoveryFeeVnd).toBe(0)
    expect(resolveCyberIncidents(input(seed, 10, { openingCashVnd: 1_000_000 })).effects[0]!.directLossCapVnd).toBe(300_000)
  })
  it('ERROR four-round spacing skips a hit and releases after the cooldown seed=hit week=10', () => {
    const seed = hit[0]!
    const risk = (last: number) => ({ ...input(seed).companies[0]!.risk, lastMajorIncidentRound: last })
    const late = resolveCyberIncidents(input(seed, 10, { risk: risk(7) }))
    expect(late.effects).toEqual([])
    expect(late.skipped).toEqual([{ companyId: 'C01', threat: 'malware', code: 'COOLDOWN' }])
    expect(resolveCyberIncidents(input(seed, 10, { risk: risk(6) })).effects).toHaveLength(1)
  })
  const overlapSeed = Array.from({ length: 10000 }, (_, seed) => seed).find(seed => {
    const rng = createRng(seedFor(seed, 'risk.cyber:C01', 8))
    return rng.nextInt(100_000_000) < 300_000 && rng.nextInt(7) < 6
  })!
  it.each([0, 100])(`ERROR R10 #8 long same-threat intervals cannot overlap after cooldown loss=%i seed=${overlapSeed} week=8`, lostVolumePacks => {
    const ctx = input(overlapSeed, 8)
    const risk = ctx.companies[0]!.risk
    risk.lastMajorIncidentRound = lostVolumePacks ? 4 : null
    risk.incidents.push({
      id: 'old-malware', source: { kind: 'CYBER', threat: 'malware' }, scope: { kind: 'COMPANY', companyId: 'C01' },
      startedDay: 27, endsDayExclusive: 55, affectedWeeklyVolumePacks: 1000, lostVolumePacks, lostStockPacks: 0,
      exposedStockCostVnd: 0, lostStockCostVnd: 0, recoveryFeeVnd: 0, directLossCapVnd: 0,
    })
    expect(RiskCompanyStateSchema.safeParse(risk).success).toBe(true)
    const before = structuredClone(ctx)
    expect(resolveCyberIncidents(ctx)).toEqual({ effects: [], skipped: [{ companyId: 'C01', threat: 'malware', code: 'ACTIVE_INCIDENT' }] })
    expect(ctx).toEqual(before)
    const proposed = resolveCyberIncidents(input(overlapSeed, 8)).effects[0]!.incident
    risk.incidents[0]!.endsDayExclusive = proposed.startedDay
    const allowed = resolveCyberIncidents(ctx).effects[0]!
    expect(allowed.incident.startedDay).toBe(proposed.startedDay)
    expect(RiskCompanyStateSchema.safeParse({ ...risk, incidents: [...risk.incidents, allowed.incident] }).success).toBe(true)
  })
  it(`ERROR R10 #8 harmless cards and later starts block overlapping cyber, not unrelated threats seed=${overlapSeed} week=8`, () => {
    const ctx = input(overlapSeed, 8)
    const proposed = resolveCyberIncidents(ctx).effects[0]!.incident
    ctx.companies[0]!.risk.incidents.push({
      ...proposed, id: 'old-card', source: { kind: 'CARD', cardId: 'malware', playId: 'old-play' },
      startedDay: proposed.startedDay + 1, endsDayExclusive: proposed.startedDay + 2,
      lostVolumePacks: 0, recoveryFeeVnd: 0,
    })
    expect(resolveCyberIncidents(ctx).skipped[0]?.code).toBe('ACTIVE_INCIDENT')
    ctx.companies[0]!.risk.incidents[0]!.source = { kind: 'CYBER', threat: 'web_break' }
    const allowed = resolveCyberIncidents(ctx).effects[0]!
    expect(RiskCompanyStateSchema.safeParse({ ...ctx.companies[0]!.risk, incidents: [...ctx.companies[0]!.risk.incidents, allowed.incident] }).success).toBe(true)
  })
  it('ERROR deterministic, never mutates inputs, validates exposure and impacts seed=hit week=10', () => {
    const seed = hit[0]!
    const context = input(seed)
    const frozen = JSON.stringify(context)
    expect(resolveCyberIncidents(context)).toEqual(resolveCyberIncidents(context))
    expect(JSON.stringify(context)).toBe(frozen)
    expect(() => resolveCyberIncidents(input(seed, 10, { exposureBps: 30000 }))).toThrow('exposure')
    expect(() => resolveCyberIncidents(input(seed, 10, { impacts: {} }))).toThrow('impact')
    expect(() => resolveCyberIncidents(input(seed, 53))).toThrow()
  })
})
