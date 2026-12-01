import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import {
  ContentSchema, RiskCardContentSchema, RiskCardIdSchema, RiskContentSchema,
  RiskCounterSchema, RiskHazardContentSchema, RiskHazardIdSchema, StorageSchema, fixtureBetaContent,
} from '@tc/contracts'
import { betaRisk, betaRiskScenarioRules, riskToMeasure } from '../src/beta-risk.ts'
import { betaTech } from '../src/beta-tech.ts'

const rationale = readFileSync(new URL('../../../docs/seed-rationale.md', import.meta.url), 'utf8')
  .split('## Beta: Disruption cards, hazards and insurance seed data')[1]!

function numericLeaves(value: unknown, path: string): [string, number][] {
  if (typeof value === 'number') return [[path, value]]
  if (Array.isArray(value)) return value.flatMap((item: unknown, index) => {
    const key = item && typeof item === 'object' && 'id' in item ? String(item.id) : String(index)
    return numericLeaves(item, `${path}.${key}`)
  })
  if (value && typeof value === 'object') return Object.entries(value).flatMap(([key, item]) => numericLeaves(item, `${path}.${key}`))
  return []
}

describe('T239 Beta risk seed data', () => {
  it('ERROR T239 parses the risk section, each schema piece and assembled Beta fixture', () => {
    expect(RiskContentSchema.parse(betaRisk)).toEqual(betaRisk)
    expect(ContentSchema.parse({ ...fixtureBetaContent, risk: betaRisk }).risk).toEqual(betaRisk)
    for (const card of betaRisk.cards) expect(RiskCardContentSchema.parse(card)).toEqual(card)
    for (const hazard of betaRisk.hazards.events) expect(RiskHazardContentSchema.parse(hazard)).toEqual(hazard)
    for (const section of ['disruption', 'cyber', 'hazards', 'insurance'] as const) {
      expect(RiskContentSchema.shape[section].parse(betaRisk[section])).toEqual(betaRisk[section])
    }
  })

  it('ERROR T239 has all unique card/hazard ids and rejects duplicate catalogue entries', () => {
    expect(betaRisk.cards.map(card => card.id)).toEqual(RiskCardIdSchema.options)
    expect(betaRisk.hazards.events.map(hazard => hazard.id)).toEqual(RiskHazardIdSchema.options)
    const ids = [...betaRisk.cards, ...betaRisk.hazards.events].map(row => row.id)
    expect(new Set(ids).size).toBe(ids.length)
    expect(RiskContentSchema.safeParse({ ...betaRisk, cards: [betaRisk.cards[0], ...betaRisk.cards.slice(0, 3)] }).success).toBe(false)
    expect(RiskContentSchema.safeParse({ ...betaRisk, hazards: {
      ...betaRisk.hazards, events: [betaRisk.hazards.events[0], ...betaRisk.hazards.events.slice(0, 3)],
    } }).success).toBe(false)
  })

  it('ERROR T239 preserves target conditions and correct-type counter stages', () => {
    expect(betaRisk.cards.map(card => [card.id, card.needs, card.counters])).toEqual([
      ['channel_jam', 'digital_order_channel', [{ family: 'Anti-DDoS', stage: 'impact' }, { family: 'Cloud', stage: 'recovery' }]],
      ['web_break', 'd2c_web', [{ family: 'WAF', stage: 'prevention' }, { family: 'SOC/SIEM', stage: 'recovery' }]],
      ['malware', 'any', [{ family: 'EDR', stage: 'prevention' }, { family: 'SOC/SIEM', stage: 'recovery' }, { family: 'Backup/DR', stage: 'impact' }]],
      ['data_lock', 'vendor_app', [{ family: 'EDR', stage: 'prevention' }, { family: 'Backup/DR', stage: 'recovery' }]],
    ])
    for (const card of betaRisk.cards) for (const counter of card.counters) {
      expect(RiskCounterSchema.parse(counter)).toEqual(counter)
      expect(betaTech.families.some(family => family.name === counter.family), `ERROR T239 family reference ${counter.family}`).toBe(true)
    }
    expect(RiskCardContentSchema.safeParse({ ...betaRisk.cards[0], counters: [{ family: 'WAF', stage: 'prevention' }] }).success).toBe(false)
  })

  it('ERROR T239 references only defined insurable hazards and storage capabilities', () => {
    expect(betaRiskScenarioRules.insurance.coveredHazardIds).toEqual(['warehouse_flood', 'power_outage'])
    for (const id of betaRiskScenarioRules.insurance.coveredHazardIds) {
      expect(RiskHazardIdSchema.parse(id)).toBe(id)
      expect(betaRisk.hazards.events.some(hazard => hazard.id === id)).toBe(true)
    }
    for (const hazard of betaRisk.hazards.events) {
      if ('affectsStorage' in hazard) for (const storage of hazard.affectsStorage) expect(StorageSchema.parse(storage)).toBe(storage)
    }
  })

  it('ERROR T239 keeps the total cyber rate and distinct safety caps', () => {
    expect(betaRisk.cyber).toEqual({
      totalWeeklyBaseHazardBps: 15, exposureMultiplierBps: [5000, 20000], earlyProtectionRounds: 3,
      majorIncidentCooldownRounds: 4, weeklyCapacityLossCapBps: 3000,
      directLossCapBpsOfPositiveEquity: 500, directLossCapBpsOfOpeningCash: 3000,
    })
    expect(betaRisk.disruption.attackerSpendCapBpsOfOpeningCash).toBe(1000)
    expect(betaRiskScenarioRules.cardSpendCashBasis).toBe('start_of_round')
    expect(betaRisk.hazards.directLossCapBpsOfPositiveEquity).toBe(1000)
    expect(betaRisk.disruption.impactCapBpsOfAffectedWeeklyVolume).toBe(2500)
  })

  it('ERROR T239 retains hazard count targets without converting them into weekly probabilities', () => {
    expect(betaRiskScenarioRules.hazards).toEqual({
      tutorialEnabled: false,
      shortMatch: { matchWeeks: 12, optionalScenario: true, eventCount: 1, eventRoundRange: [5, 10] },
      expectedEvents: [{ matchWeeks: 26, range: [1, 1.5] }, { matchWeeks: 52, range: [2, 3] }],
    })
    expect([betaRisk.hazards.seasonWindowRounds, betaRisk.hazards.seasonEveryRounds]).toEqual([6, 26])
    expect(riskToMeasure.hazardWeeklyProbabilitiesAndTypeWeights).toBe('to measure')
    expect(riskToMeasure.seasonCalendarPlacementAndRegionRouteWeights).toBe('to measure')
  })

  it('ERROR T239 retains next-week insurance, premium/payout/delay and unresolved deductible/ceiling', () => {
    expect(betaRisk.insurance).toEqual({ weeklyPremiumBpsOfAverageInventory: 30, payoutBpsOfLostCost: 8000, payoutDelayDays: 14 })
    expect(betaRiskScenarioRules.insurance.activationDelayRounds).toBe(1)
    expect(betaRiskScenarioRules.insurance.requiredErpStars).toBe(0)
    expect(betaRiskScenarioRules.insurance.coversLostRevenue).toBe(false)
    expect(riskToMeasure.insuranceDeductibleVnd).toBe('to measure')
    expect(riskToMeasure.insurancePayoutCeilingVnd).toBe('to measure')
    expect(betaRisk.insurance).not.toHaveProperty('deductibleVnd')
    expect(betaRisk.insurance).not.toHaveProperty('payoutCeilingVnd')
  })

  it('ERROR T239 has no real vendor name anywhere in the risk data or sidecars', () => {
    const serialized = JSON.stringify({ betaRisk, betaRiskScenarioRules, riskToMeasure })
    expect(serialized).not.toMatch(/\b(?:viettel|vnpt|fpt|cmc|misa|vin|vingroup|vng|bkav|shopee|lazada|tiki)\b/i)
    for (const row of [...betaRisk.cards, ...betaRisk.hazards.events]) expect(row.name.trim().length).toBeGreaterThan(0)
  })

  it('ERROR T239 documents every numeric seed and every unresolved field with provenance', () => {
    expect(rationale).toBeDefined()
    const rows = rationale.split('\n')
    for (const [path, value] of [
      ...numericLeaves(betaRisk, 'betaRisk'),
      ...numericLeaves(betaRiskScenarioRules, 'betaRiskScenarioRules'),
    ]) {
      const row = rows.find(line => line.startsWith(`| \`${path}\` |`))
      expect(row, `ERROR T239 missing rationale ${path}`).toBeDefined()
      expect(row, `ERROR T239 value ${path}`).toContain(`| \`${value}\` |`)
      expect(row, `ERROR T239 provenance ${path}`).toMatch(/GDD §|game assumption|S4 decision/)
    }
    for (const [field, value] of Object.entries(riskToMeasure)) {
      expect(value, `ERROR T239 unresolved ${field}`).toBe('to measure')
      const row = rows.find(line => line.startsWith(`| \`riskToMeasure.${field}\` |`))
      expect(row, `ERROR T239 unresolved rationale ${field}`).toContain('| `to measure` |')
    }
  })
})
