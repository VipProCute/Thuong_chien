import { expect, it } from 'vitest'
import { z } from 'zod'
import {
  RiskCardContentSchema, RiskCardIdSchema, RiskCardResolutionSchema, RiskCommandSchema, RiskCommandSchemas,
  RiskCompanyStateSchema, RiskContentSchema, RiskCounterSchema, RiskCounterWindowSchema,
  RiskEstimateSchema, RiskHazardContentSchema, RiskHazardIdSchema, RiskHazardScheduleSchema,
  RiskIncidentSchema, RiskInsuranceClaimSchema, RiskInsuranceStateSchema, RiskMatchStateSchema,
  RiskOwnerProjectionSchema, RiskPublicTargetSchema, RiskScopeSchema, RiskSeasonWindowSchema,
  RiskSettingsSchema, RiskTraceNoticeSchema, RiskWarningSchema,
  type RiskCompanyState, type RiskContent, type RiskMatchState, type RiskOwnerProjection,
} from '../src/risk.ts'

const content: RiskContent = {
  cards: [
    { id: 'channel_jam', name: 'Gây nghẽn kênh số', needs: 'digital_order_channel', costVnd: 6_000_000, recoveryFeeVnd: 4_000_000, days: 2, throughputCutBps: 6000, counters: [{ family: 'Anti-DDoS', stage: 'impact' }, { family: 'Cloud', stage: 'recovery' }] },
    { id: 'web_break', name: 'Phá cổng web', needs: 'd2c_web', costVnd: 6_000_000, recoveryFeeVnd: 4_000_000, days: 2, stopsNewOrders: true, counters: [{ family: 'WAF', stage: 'prevention' }, { family: 'SOC/SIEM', stage: 'recovery' }] },
    { id: 'malware', name: 'Sự cố máy trạm', needs: 'any', costVnd: 8_000_000, recoveryFeeVnd: 6_000_000, days: 3, capacityCutBps: 5000, counters: [{ family: 'EDR', stage: 'prevention' }] },
    { id: 'data_lock', name: 'Khóa dữ liệu', needs: 'vendor_app', costVnd: 12_000_000, recoveryFeeVnd: 10_000_000, days: 3, manualMode: true, disablesAutomation: true, counters: [{ family: 'EDR', stage: 'prevention' }, { family: 'Backup/DR', stage: 'recovery' }] },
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
      { id: 'datacenter_outage', name: 'Sự cố hạ tầng dữ liệu', scope: 'COMPANY', days: [1, 3], needs: 'vendor_app', orderCapacityCutBps: 4000, manualMode: true, disablesAutomation: true, stopsNewD2cOrders: true },
    ],
    seasonWindowRounds: 6, seasonEveryRounds: 26, warningLeadRounds: 1, warningHitBps: 7000,
    earlyProtectionRounds: 3, majorEventCooldownRounds: 4, directLossCapBpsOfPositiveEquity: 1000,
  },
  insurance: { weeklyPremiumBpsOfAverageInventory: 30, payoutBpsOfLostCost: 8000, payoutDelayDays: 14 },
}
const settings = { disruptionEnabled: true, cyberEnabled: true, hazardsEnabled: true, peace: false }
const flood: z.infer<typeof RiskIncidentSchema> = {
  id: 'incident-1', source: { kind: 'HAZARD', hazardId: 'warehouse_flood', eventId: 'event-1' },
  scope: { kind: 'WAREHOUSE', regionId: 'R01', companyId: 'C01', warehouseId: 'W01' },
  startedDay: 49, endsDayExclusive: 50, affectedWeeklyVolumePacks: 100, lostVolumePacks: 0,
  lostStockPacks: 15, exposedStockCostVnd: 1_000_000, lostStockCostVnd: 150_000,
  recoveryFeeVnd: 0, directLossCapVnd: 200_000,
}
const claim: z.infer<typeof RiskInsuranceClaimSchema> = {
  id: 'claim-1', eventId: 'event-1', peril: 'warehouse_flood', incurredDay: 49, dueDay: 63,
  coveredLostCostVnd: 150_000, payoutVnd: 120_000, paidDay: null,
}
const company: RiskCompanyState = {
  companyId: 'C01', lastCardRound: null, shieldThroughRound: 0, lastMajorIncidentRound: 8,
  counterWindow: { resolveRound: 8, equipmentThroughRound: 7, counters: [{ family: 'EDR', star: 1 }] },
  incidents: [flood], insurance: { enabled: true, coveredRound: 8, averageInventoryCostVnd: 1_000_000, premiumVnd: 3000, claims: [claim] },
}
const play: z.infer<typeof RiskCardResolutionSchema> = {
  id: 'play-1', round: 8, attackerCompanyId: 'C01', targetCompanyId: 'C02', cardId: 'channel_jam',
  outcome: 'SUCCEEDED', chargedVnd: 6_000_000, refundedVnd: 0, traced: false,
}
const match: RiskMatchState = {
  settings, companies: [{ ...company, lastCardRound: 8 }, { ...company, companyId: 'C02', shieldThroughRound: 10, lastMajorIncidentRound: null, incidents: [], insurance: { ...company.insurance, claims: [] } }],
  seasonWindows: [{ startRound: 5, endRound: 10 }, { startRound: 31, endRound: 36 }],
  hazardSchedule: [{ id: 'event-1', hazardId: 'warehouse_flood', scope: flood.scope, startsDay: 49, durationDays: 1 }],
  cardResolutions: [play],
}
const owner: RiskOwnerProjection = {
  ...company, lastCardRound: 8, matchWeeks: 52, asOfRound: 8, asOfDay: 55, settings,
  targets: [{ companyId: 'C02', defenseBand: 'thin', exposures: ['digital_order_channel'], insolvent: false, shieldThroughRound: 0 }],
  estimates: [{ threat: 'malware', exposed: true, residualRiskBand: 'low', counterFamilies: ['EDR'], lossPreventedVnd: 0 }],
  outgoingCards: [play], warnings: [{ issuedRound: 8, forRound: 9, regionId: 'R01', band: 'medium' }],
  seasonWindows: match.seasonWindows, traceNotices: [{ round: 8, attackerCompanyId: 'C01', cardId: 'channel_jam' }],
}

it('ERROR risk catalogue and state fixtures round-trip without adding defaults', () => {
  for (const [schema, fixture] of [[RiskContentSchema, content], [RiskMatchStateSchema, match], [RiskOwnerProjectionSchema, owner]] as const) {
    expect(schema.parse(JSON.parse(JSON.stringify(fixture)))).toEqual(fixture)
  }
  expect(RiskSettingsSchema.parse({ ...settings, peace: true }).peace).toBe(true)
})

it('ERROR risk exported leaf schemas accept bounded fixtures', () => {
  const fixtures: [z.ZodType, unknown][] = [
    [RiskCardIdSchema, 'data_lock'], [RiskHazardIdSchema, 'power_outage'],
    [RiskCounterSchema, { family: 'SOC/SIEM', stage: 'recovery' }],
    [RiskCardContentSchema, content.cards[0]], [RiskHazardContentSchema, content.hazards.events[0]],
    [RiskScopeSchema, { kind: 'ROUTE', regionId: 'R01', routeId: 'route-1' }],
    [RiskScopeSchema, { kind: 'COMPANY', companyId: 'C01' }],
    [RiskCounterWindowSchema, company.counterWindow], [RiskInsuranceClaimSchema, claim],
    [RiskInsuranceStateSchema, company.insurance], [RiskIncidentSchema, flood], [RiskCardResolutionSchema, play],
    [RiskCompanyStateSchema, company], [RiskHazardScheduleSchema, match.hazardSchedule[0]],
    [RiskSeasonWindowSchema, match.seasonWindows[0]], [RiskPublicTargetSchema, owner.targets[0]],
    [RiskWarningSchema, owner.warnings[0]], [RiskEstimateSchema, owner.estimates[0]], [RiskTraceNoticeSchema, owner.traceNotices[0]],
  ]
  for (const [schema, fixture] of fixtures) {
    expect(schema.safeParse(fixture).success).toBe(true)
    if (typeof fixture === 'object') expect(schema.safeParse({ ...fixture, seed: 42 }).success).toBe(false)
  }
})

it('ERROR risk commands compose into the coordinator union without client economics', () => {
  const union = z.discriminatedUnion('type', [z.strictObject({ type: z.literal('OTHER') }), ...RiskCommandSchemas])
  for (const command of [
    { type: 'PLAY_DISRUPTION_CARD', cardId: 'malware', targetCompanyId: 'C02' },
    { type: 'SET_INVENTORY_INSURANCE', enabled: true },
    { type: 'SET_INVENTORY_INSURANCE', enabled: false },
  ]) {
    expect(RiskCommandSchema.parse(command)).toEqual(command)
    expect(union.parse(command)).toEqual(command)
  }
  for (const command of [
    { type: 'PLAY_DISRUPTION_CARD', cardId: 'unknown', targetCompanyId: 'C02' },
    { type: 'PLAY_DISRUPTION_CARD', cardId: 'malware', targetCompanyId: 'https://example.com' },
    { type: 'PLAY_DISRUPTION_CARD', cardId: 'malware', targetCompanyId: 'C02', costVnd: 0 },
    { type: 'PLAY_DISRUPTION_CARD', cardId: 'malware', targetCompanyId: 'C02', successBps: 10000 },
    { type: 'SET_INVENTORY_INSURANCE', enabled: 1 }, { type: 'SET_INVENTORY_INSURANCE', enabled: true, payoutVnd: 123 },
    { type: 'SET_PEACE', enabled: true },
  ]) expect(RiskCommandSchema.safeParse(command).success).toBe(false)
})

it('ERROR risk catalogue rejects changed safety seeds, duplicate IDs and wrong counters', () => {
  const invalid = [
    { ...content, cards: [content.cards[0], ...content.cards.slice(0, 3)] },
    { ...content, cards: content.cards.slice(1) },
    { ...content, cyber: { ...content.cyber, totalWeeklyBaseHazardBps: 15 * 5 } },
    { ...content, disruption: { ...content.disruption, impactCapBpsOfAffectedWeeklyVolume: 2501 } },
    { ...content, hazards: { ...content.hazards, events: Array(4).fill(content.hazards.events[0]) } },
    { ...content, insurance: { ...content.insurance, payoutBpsOfLostCost: 10000 } },
    { ...content, cards: [{ ...content.cards[0], counters: [{ family: 'WAF', stage: 'prevention' }] }, ...content.cards.slice(1)] },
    { ...content, cards: [{ ...content.cards[0], counters: [content.cards[0].counters[0], content.cards[0].counters[0]] }, ...content.cards.slice(1)] },
    { ...content, cards: [{ ...content.cards[0], name: 'x'.repeat(121) }, ...content.cards.slice(1)] },
  ]
  for (const fixture of invalid) expect(RiskContentSchema.safeParse(fixture).success).toBe(false)
  for (const family of ['Anti-DDoS', 'Backup/DR', 'SOC/SIEM', 'Cloud']) {
    expect(RiskCounterSchema.safeParse({ family, stage: 'prevention' }).success).toBe(false)
  }
  expect(RiskCounterSchema.safeParse({ family: 'WAF', stage: 'impact' }).success).toBe(false)
})

it('ERROR risk card recovery fee is tunable within 1M..100M VND (T377, B-8)', () => {
  const withFee = (recoveryFeeVnd: number) => ({ ...content, cards: [{ ...content.cards[0], recoveryFeeVnd }, ...content.cards.slice(1)] })
  for (const fee of [1_000_000, 24_000_000, 100_000_000]) expect(RiskContentSchema.safeParse(withFee(fee)).success).toBe(true)
  for (const fee of [999_999, 100_000_001, 1.5e6 + 0.5]) expect(RiskContentSchema.safeParse(withFee(fee)).success).toBe(false)
})

it('ERROR risk counter window excludes purchases in the attacked week and duplicate families', () => {
  expect(RiskCounterWindowSchema.safeParse({ ...company.counterWindow, equipmentThroughRound: 8 }).success).toBe(false)
  expect(RiskCounterWindowSchema.safeParse({ ...company.counterWindow, counters: Array(2).fill({ family: 'EDR', star: 1 }) }).success).toBe(false)
  expect(RiskCounterWindowSchema.safeParse({ resolveRound: 1, equipmentThroughRound: 0, counters: [] }).success).toBe(true)
  expect(RiskCounterWindowSchema.safeParse({ resolveRound: 52, equipmentThroughRound: 51, counters: [{ family: 'SOC/SIEM', star: 3 }] }).success).toBe(true)
  expect(RiskCounterWindowSchema.safeParse({ ...company.counterWindow, counters: [{ family: 'EDR', star: 4 }] }).success).toBe(false)
})

it('ERROR risk incidents enforce flood stock cap, exposed value and financial protection', () => {
  expect(RiskIncidentSchema.safeParse({ ...flood, lostStockCostVnd: 150_001 }).success).toBe(false)
  expect(RiskIncidentSchema.safeParse({ ...flood, directLossCapVnd: 149_999 }).success).toBe(false)
  expect(RiskIncidentSchema.safeParse({ ...flood, recoveryFeeVnd: 50_001 }).success).toBe(false)
  expect(RiskIncidentSchema.safeParse({ ...flood, scope: { kind: 'COMPANY', companyId: 'C01' } }).success).toBe(false)
  expect(RiskIncidentSchema.safeParse({ ...flood, endsDayExclusive: 49 }).success).toBe(false)
  expect(RiskIncidentSchema.safeParse({ ...flood, startedDay: 20, endsDayExclusive: 21 }).success).toBe(false)
  expect(RiskIncidentSchema.safeParse({ ...flood, lostStockCostVnd: 0, recoveryFeeVnd: 0, directLossCapVnd: 0 }).success).toBe(true)
})

it('ERROR risk card and cyber volume caps apply to the affected weekly volume only', () => {
  const incident = { ...flood, scope: { kind: 'COMPANY', companyId: 'C01' }, source: { kind: 'CARD', cardId: 'channel_jam', playId: 'play-1' }, lostVolumePacks: 25 }
  expect(RiskIncidentSchema.safeParse(incident).success).toBe(true)
  expect(RiskIncidentSchema.safeParse({ ...incident, lostVolumePacks: 26 }).success).toBe(false)
  expect(RiskIncidentSchema.safeParse({ ...incident, startedDay: 48, endsDayExclusive: 49 }).success).toBe(false)
  const cyber = { ...incident, source: { kind: 'CYBER', threat: 'network_incident' }, startedDay: 21, endsDayExclusive: 23, lostVolumePacks: 30 }
  expect(RiskIncidentSchema.safeParse(cyber).success).toBe(true)
  expect(RiskIncidentSchema.safeParse({ ...cyber, lostVolumePacks: 31 }).success).toBe(false)
  expect(RiskIncidentSchema.safeParse({ ...cyber, affectedWeeklyVolumePacks: 0, lostVolumePacks: 1 }).success).toBe(false)
})

it('ERROR risk claims insure only 80% of cost with exactly 14-day settlement and no early payment', () => {
  expect(RiskInsuranceClaimSchema.parse({ ...claim, paidDay: 63 }).paidDay).toBe(63)
  for (const patch of [{ payoutVnd: 150_000 }, { dueDay: 62 }, { paidDay: 62 }, { peril: 'datacenter_outage' }, { lostRevenueVnd: 1 }]) {
    expect(RiskInsuranceClaimSchema.safeParse({ ...claim, ...patch }).success).toBe(false)
  }
  expect(RiskInsuranceClaimSchema.safeParse({ ...claim, coveredLostCostVnd: 1, payoutVnd: 0 }).success).toBe(true)
  expect(RiskInsuranceClaimSchema.safeParse({ ...claim, incurredDay: 363, dueDay: 377, paidDay: 377 }).success).toBe(true)
  expect(RiskInsuranceClaimSchema.safeParse({ ...claim, incurredDay: 364, dueDay: 378 }).success).toBe(false)
})

it('ERROR risk premiums round down and event claims cannot be duplicated or fabricated', () => {
  const insurance = company.insurance
  expect(RiskInsuranceStateSchema.safeParse({ ...insurance, averageInventoryCostVnd: 999, premiumVnd: 2 }).success).toBe(true)
  expect(RiskInsuranceStateSchema.safeParse({ ...insurance, premiumVnd: 3001 }).success).toBe(false)
  expect(RiskInsuranceStateSchema.safeParse({ ...insurance, coveredRound: null, premiumVnd: 0 }).success).toBe(true)
  expect(RiskInsuranceStateSchema.safeParse({ ...insurance, coveredRound: null }).success).toBe(false)
  expect(RiskInsuranceStateSchema.safeParse({ ...insurance, claims: [claim, { ...claim, id: 'claim-2' }] }).success).toBe(false)
  expect(RiskCompanyStateSchema.safeParse({ ...company, incidents: [] }).success).toBe(false)
  expect(RiskCompanyStateSchema.safeParse({ ...company, insurance: { ...insurance, claims: [{ ...claim, coveredLostCostVnd: 100_000, payoutVnd: 80_000 }] } }).success).toBe(false)
})

it('ERROR risk money and packs reject unsafe integers, fractions and overflow at exact boundaries', () => {
  for (const value of [-1, 0.5, Number.MAX_SAFE_INTEGER + 1, Number.NaN, Number.POSITIVE_INFINITY]) {
    expect(RiskInsuranceClaimSchema.safeParse({ ...claim, coveredLostCostVnd: value }).success).toBe(false)
    expect(RiskIncidentSchema.safeParse({ ...flood, lostStockPacks: value }).success).toBe(false)
  }
  const maximum = Number.MAX_SAFE_INTEGER
  const payoutVnd = Number(BigInt(maximum) * 8000n / 10000n)
  expect(RiskInsuranceClaimSchema.safeParse({ ...claim, coveredLostCostVnd: maximum, payoutVnd }).success).toBe(true)
  const premiumVnd = Number(BigInt(maximum) * 30n / 10000n)
  expect(RiskInsuranceStateSchema.safeParse({ ...company.insurance, averageInventoryCostVnd: maximum, premiumVnd }).success).toBe(true)
  expect(RiskIncidentSchema.safeParse({ ...flood, lostStockCostVnd: maximum, recoveryFeeVnd: maximum, exposedStockCostVnd: maximum, directLossCapVnd: maximum }).success).toBe(false)
})

it('ERROR risk attacker cooldown, target shield, per-target limit and refund boundaries', () => {
  const next = { ...play, id: 'play-2', round: 11 }
  expect(RiskMatchStateSchema.safeParse({ ...match, cardResolutions: [play, next] }).success).toBe(true)
  expect(RiskMatchStateSchema.safeParse({ ...match, cardResolutions: [play, { ...next, round: 10 }] }).success).toBe(false)
  const third = { ...match.companies[1], companyId: 'C03' }
  const fromThird = { ...next, attackerCompanyId: 'C03', round: 10 }
  expect(RiskMatchStateSchema.safeParse({ ...match, companies: [...match.companies, third], cardResolutions: [play, fromThird] }).success).toBe(false)
  const extra = { ...fromThird, round: 8, outcome: 'REFUNDED', refundedVnd: 6_000_000 }
  expect(RiskMatchStateSchema.safeParse({ ...match, companies: [...match.companies, third], cardResolutions: [play, extra] }).success).toBe(true)
  expect(RiskMatchStateSchema.safeParse({ ...match, companies: [...match.companies, third], cardResolutions: [play, { ...extra, outcome: 'FAILED', refundedVnd: 0 }] }).success).toBe(false)
  for (const patch of [{ round: 7 }, { refundedVnd: 1 }, { chargedVnd: 0 }, { targetCompanyId: 'C01' }, { outcome: 'REFUNDED', refundedVnd: 6_000_000, traced: true }]) {
    expect(RiskCardResolutionSchema.safeParse({ ...play, ...patch }).success).toBe(false)
  }
  expect(RiskCardResolutionSchema.safeParse({ ...play, outcome: 'FAILED', traced: true }).success).toBe(true)
})

it('ERROR risk background incidents share four-round spacing and cannot overlap the same threat', () => {
  const later = { ...flood, id: 'incident-2', source: { kind: 'HAZARD' as const, hazardId: 'warehouse_flood' as const, eventId: 'event-2' }, startedDay: 77, endsDayExclusive: 78 }
  expect(RiskCompanyStateSchema.safeParse({ ...company, incidents: [later, flood] }).success).toBe(true)
  expect(RiskCompanyStateSchema.safeParse({ ...company, incidents: [flood, { ...later, startedDay: 70, endsDayExclusive: 71 }] }).success).toBe(false)
  expect(RiskCompanyStateSchema.safeParse({ ...company, incidents: [flood, { ...later, startedDay: 49, endsDayExclusive: 51 }] }).success).toBe(false)
  expect(RiskCompanyStateSchema.safeParse({ ...company, incidents: [flood, flood] }).success).toBe(false)
  expect(RiskCompanyStateSchema.safeParse({ ...company, lastMajorIncidentRound: 3 }).success).toBe(false)
})

it('ERROR risk hazard scopes, quiet weeks, seasonal blocks and terminal days are bounded', () => {
  const event = match.hazardSchedule[0]
  const valid = [
    event,
    { ...event, hazardId: 'storm_flood', scope: { kind: 'ROUTE', routeId: 'route-1', regionId: 'R01' }, durationDays: 4 },
    { ...event, hazardId: 'power_outage', scope: { kind: 'REGION', regionId: 'R01' }, durationDays: 2 },
    { ...event, hazardId: 'datacenter_outage', scope: { kind: 'COMPANY', companyId: 'C01' }, durationDays: 3 },
    { ...event, startsDay: 363 },
  ]
  for (const fixture of valid) expect(RiskHazardScheduleSchema.safeParse(fixture).success).toBe(true)
  for (const patch of [{ startsDay: 20 }, { durationDays: 2 }, { startsDay: 364 }, { scope: { kind: 'COMPANY', companyId: 'C01' } }]) {
    expect(RiskHazardScheduleSchema.safeParse({ ...event, ...patch }).success).toBe(false)
  }
  expect(RiskSeasonWindowSchema.safeParse({ startRound: 22, endRound: 27 }).success).toBe(false)
  expect(RiskSeasonWindowSchema.safeParse({ startRound: 47, endRound: 52 }).success).toBe(true)
  expect(RiskMatchStateSchema.safeParse({ ...match, seasonWindows: [match.seasonWindows[0], match.seasonWindows[0]] }).success).toBe(false)
})

it('ERROR risk match references, unique histories and array caps reject malformed state', () => {
  for (const fixture of [
    { ...match, companies: [...match.companies, company] },
    { ...match, companies: [] }, { ...match, companies: Array(9).fill(company) },
    { ...match, hazardSchedule: [match.hazardSchedule[0], match.hazardSchedule[0]] },
    { ...match, hazardSchedule: [{ ...match.hazardSchedule[0], scope: { ...flood.scope, companyId: 'missing' } }] },
    { ...match, cardResolutions: [{ ...play, targetCompanyId: 'missing' }] },
    { ...match, cardResolutions: [play, { ...play, id: 'play-2', outcome: 'REFUNDED', refundedVnd: 6_000_000 }] },
    { ...match, cardResolutions: Array(361).fill(play) },
    { ...match, hazardSchedule: Array(53).fill(match.hazardSchedule[0]) },
  ]) expect(RiskMatchStateSchema.safeParse(fixture).success).toBe(false)
})

it('ERROR risk owner DTO rejects hidden state, rival equipment, future outcomes and spoofed ownership', () => {
  for (const secret of ['seed', 'rng', 'roll', 'hiddenPool', 'hazardSchedule', 'companies']) {
    expect(RiskOwnerProjectionSchema.safeParse({ ...owner, [secret]: match.hazardSchedule }).success).toBe(false)
  }
  const invalid = [
    { ...owner, targets: [{ ...owner.targets[0], counters: company.counterWindow.counters }] },
    { ...owner, targets: [{ ...owner.targets[0], companyId: 'C01' }] },
    { ...owner, targets: Array(8).fill(owner.targets[0]) },
    { ...owner, targets: [{ ...owner.targets[0], exposures: ['vendor_app', 'vendor_app'] }] },
    { ...owner, outgoingCards: [{ ...play, attackerCompanyId: 'C02', targetCompanyId: 'C01' }] },
    { ...owner, outgoingCards: [{ ...play, round: 9 }] },
    { ...owner, warnings: [{ ...owner.warnings[0], willOccur: true }] },
    { ...owner, warnings: [{ ...owner.warnings[0], issuedRound: 9, forRound: 10 }] },
    { ...owner, incidents: [{ ...flood, startedDay: 56, endsDayExclusive: 57 }] },
    { ...owner, incidents: [{ ...flood, scope: { ...flood.scope, companyId: 'C02' } }] },
    { ...owner, insurance: { ...company.insurance, claims: [{ ...claim, paidDay: 63 }] } },
    { ...owner, traceNotices: [{ ...owner.traceNotices[0], round: 9 }] },
    { ...owner, lastCardRound: 9 }, { ...owner, estimates: [owner.estimates[0], owner.estimates[0]] },
  ]
  for (const fixture of invalid) expect(RiskOwnerProjectionSchema.safeParse(fixture).success).toBe(false)
})

it('ERROR risk owner setup, 12/52 duration, post-match claims and warning boundaries', () => {
  const emptyCompany = { ...company, lastMajorIncidentRound: null, incidents: [], insurance: { enabled: false, coveredRound: null, averageInventoryCostVnd: 0, premiumVnd: 0, claims: [] } }
  const setup = { ...owner, ...emptyCompany, asOfRound: 0, asOfDay: 0, outgoingCards: [], warnings: [], traceNotices: [], counterWindow: { resolveRound: 1, equipmentThroughRound: 0, counters: [] } }
  expect(RiskOwnerProjectionSchema.safeParse(setup).success).toBe(true)
  expect(RiskOwnerProjectionSchema.safeParse({ ...owner, matchWeeks: 12, seasonWindows: owner.seasonWindows.slice(0, 1) }).success).toBe(true)
  expect(RiskOwnerProjectionSchema.safeParse({ ...owner, matchWeeks: 12 }).success).toBe(false)
  expect(RiskOwnerProjectionSchema.safeParse({ ...owner, asOfRound: 53 }).success).toBe(false)
  expect(RiskOwnerProjectionSchema.safeParse({ ...owner, matchWeeks: 12, asOfRound: 13 }).success).toBe(false)
  const finished = { ...owner, ...emptyCompany, asOfRound: 52, asOfDay: 378, outgoingCards: [], warnings: [], counterWindow: { resolveRound: 52, equipmentThroughRound: 51, counters: [] } }
  expect(RiskOwnerProjectionSchema.safeParse(finished).success).toBe(true)
  expect(RiskWarningSchema.safeParse({ issuedRound: 51, forRound: 52, regionId: 'R01', band: 'high' }).success).toBe(true)
  expect(RiskWarningSchema.safeParse({ issuedRound: 52, forRound: 53, regionId: 'R01', band: 'high' }).success).toBe(false)
  expect(RiskEstimateSchema.safeParse({ ...owner.estimates[0], exposed: false, residualRiskBand: 'none' }).success).toBe(true)
  expect(RiskEstimateSchema.safeParse({ ...owner.estimates[0], exposed: false }).success).toBe(false)
})
