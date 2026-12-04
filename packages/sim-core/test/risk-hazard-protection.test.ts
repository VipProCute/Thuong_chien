import { expect, test, vi } from 'vitest'
import { fixtureBetaContent, type RiskContent } from '@tc/contracts'
import { resolveHazards, type HazardContext } from '../src/risk/hazards.ts'

// Current contracts prohibit W1–3 events; extend only the test window to exercise the protected branch.
vi.mock('@tc/contracts', async importOriginal => {
  const actual = await importOriginal<typeof import('@tc/contracts')>()
  const { z } = await import('zod')
  return { ...actual, RiskContentSchema: { ...actual.RiskContentSchema, shape: { ...actual.RiskContentSchema.shape,
    hazards: actual.RiskContentSchema.shape.hazards.extend({ earlyProtectionRounds: z.literal(5) }),
  } } }
})

function context(round = 5): HazardContext {
  const companyIds = ['a', 'b', 'outside']
  return {
    round, matchWeeks: 26, tutorial: false,
    content: { ...fixtureBetaContent.risk!.hazards, earlyProtectionRounds: 5 as RiskContent['hazards']['earlyProtectionRounds'] },
    state: {
      settings: { disruptionEnabled: false, cyberEnabled: false, hazardsEnabled: true, peace: false },
      companies: companyIds.map(companyId => ({ companyId, lastCardRound: null, shieldThroughRound: 0, lastMajorIncidentRound: null,
        counterWindow: { resolveRound: round, equipmentThroughRound: round - 1, counters: [] }, incidents: [],
        insurance: { enabled: false, coveredRound: null, averageInventoryCostVnd: 0, premiumVnd: 0, claims: [] } })),
      seasonWindows: [], cardResolutions: [],
      hazardSchedule: [
        { id: 'storm', hazardId: 'storm_flood', scope: { kind: 'REGION', regionId: 'industrial' }, startsDay: 28, durationDays: 2 },
        { id: 'dc', hazardId: 'datacenter_outage', scope: { kind: 'COMPANY', companyId: 'a' }, startsDay: 29, durationDays: 1 },
        { id: 'next-week', hazardId: 'storm_flood', scope: { kind: 'REGION', regionId: 'industrial' }, startsDay: 35, durationDays: 2 },
      ],
    },
    companies: companyIds.map(companyId => ({ companyId, equityVnd: 1_000_000, cashVnd: 1_000_000,
      mandatoryObligationsVnd: 0, regionIds: [companyId === 'outside' ? 'residential' : 'industrial'],
      routes: [], warehouses: [], inventory: [], hasVendorApp: false, recoveryEffects: [] })),
    impacts: [],
  }
}

test('ERROR early-protection reports exactly exposed current-week events without effects or input mutation seed=17 week=5', () => {
  const input = context(), saved = JSON.stringify(input)
  const result = resolveHazards(input)
  expect(result).toEqual({ effects: [], skipped: [
    { eventId: 'storm', companyId: 'a', code: 'EARLY_PROTECTION' },
    { eventId: 'storm', companyId: 'b', code: 'EARLY_PROTECTION' },
    { eventId: 'dc', companyId: 'a', code: 'EARLY_PROTECTION' },
  ] })
  expect(JSON.stringify(input)).toBe(saved)
  input.state.hazardSchedule.reverse()
  input.companies.reverse()
  expect(resolveHazards(input)).toEqual(result)
  for (const flag of ['tutorial', 'peace', 'hazardsEnabled'] as const) {
    const disabled = context()
    if (flag === 'tutorial') disabled.tutorial = true
    else disabled.state.settings[flag] = flag === 'peace'
    expect(resolveHazards(disabled)).toEqual({ effects: [], skipped: [] })
  }
  expect(() => resolveHazards(context(6))).toThrow('Missing explicit hazard impact')
})
