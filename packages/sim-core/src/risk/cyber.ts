import { z } from 'zod'
import {
  BpsSchema, CompanyIdSchema, MoneyVndSchema, QtySchema, RiskCompanyStateSchema, RiskContentSchema, RiskIncidentSchema,
  RiskSettingsSchema, SignedMoneyVndSchema, TechContentSchema, TechEffectSchema, mulDivFloor,
  type RiskCompanyState,
} from '@tc/contracts'
import { createRng, seedFor } from '../rng/index.ts'
import {
  applyCyberDefenseReduction, capCyberMitigatedLoss, getCyberDefenseProfile, getCyberRecoveryDays,
  type CyberCounterEffect, type CyberThreat,
} from './defenses.ts'

const ThreatSchema = z.enum(['channel_jam', 'web_break', 'malware', 'data_lock', 'network_incident'])
// Per-threat severity is a host/content input (to measure): the contract fixes no durations, cuts or fees for random cyber.
const ImpactSchema = z.strictObject({
  baseDays: z.number().int().min(1).max(28), affectedWeeklyVolumePacks: QtySchema,
  throughputCutBps: BpsSchema, dataLossVnd: MoneyVndSchema, recoveryFeeVnd: MoneyVndSchema,
})
const CompanySchema = z.strictObject({
  companyId: CompanyIdSchema,
  risk: RiskCompanyStateSchema, equityVnd: SignedMoneyVndSchema, openingCashVnd: MoneyVndSchema,
  cashVnd: MoneyVndSchema, mandatoryObligationsVnd: MoneyVndSchema,
  /** Authoritative exposure multiplier within the content range; threats the company is not exposed to carry weight 0. */
  exposureBps: QtySchema.max(100_000), exposedThreats: z.array(ThreatSchema).max(5),
  impacts: z.partialRecord(ThreatSchema, ImpactSchema),
  vendorEffects: z.array(TechEffectSchema).max(16),
  cloudCounterEffects: z.array(z.strictObject({
    family: z.literal('Cloud'), stage: z.enum(['impact', 'recovery']), reductionBps: BpsSchema,
  })).max(2),
})
const InputSchema = z.strictObject({
  seed: z.number().int().min(0).max(0xffffffff), round: z.number().int().min(1).max(52),
  matchWeeks: z.union([z.literal(12), z.literal(26), z.literal(52)]), tutorial: z.boolean(),
  settings: RiskSettingsSchema, content: RiskContentSchema.shape.cyber, techContent: TechContentSchema,
  companies: z.array(CompanySchema).min(1).max(8),
})

export type CyberIncidentInput = z.infer<typeof InputSchema>
type Incident = RiskCompanyState['incidents'][number]
export type CyberEffect = {
  companyId: string
  threat: CyberThreat
  /** Append to the company's risk incidents; already validated against RiskIncidentSchema. */
  incident: Incident
  baseDays: number
  durationDays: number
  lostVolumePacks: number
  recoveryFeeVnd: number
  directLossCapVnd: number
  /** Reserve the shared four-round cooldown when applying this directive. */
  majorIncidentRound: number | null
}
export type CyberResult = { effects: CyberEffect[]; skipped: { companyId: string; threat: CyberThreat; code: 'COOLDOWN' | 'ACTIVE_INCIDENT' }[] }

const PROBABILITY_ONE = 100_000_000 // roll resolution 1e-8, so 15 bps x 0.5..2 keeps its precision
const compareIds = (a: string, b: string) => a < b ? -1 : a > b ? 1 : 0

function lastMajorRound(risk: RiskCompanyState): number {
  return Math.max(risk.lastMajorIncidentRound ?? 0, ...risk.incidents
    .filter(row => row.source.kind !== 'CARD' && (row.lostVolumePacks > 0 || row.lostStockCostVnd > 0 || row.recoveryFeeVnd > 0))
    .map(row => Math.floor(row.startedDay / 7) + 1))
}

/**
 * One exposure-gated roll per company and round on its own `risk.cyber` stream; the 15 bps total is split over the
 * exposed threats, each share reduced by that threat's prevention stack. Returns directives only: the host applies them
 * once, posts the recovery fee, and records the incident. Abstract game mechanics; nothing here touches a real network.
 */
export function resolveCyberIncidents(input: CyberIncidentInput): CyberResult {
  const { seed, round, matchWeeks, tutorial, settings, content, techContent, companies } = InputSchema.parse(input)
  if (round > matchWeeks) throw new Error('Cyber round exceeds match duration')
  if (new Set(companies.map(row => row.companyId)).size !== companies.length) throw new Error('Duplicate cyber company')
  const result: CyberResult = { effects: [], skipped: [] }
  const [minExposure, maxExposure] = content.exposureMultiplierBps
  for (const company of companies) {
    const { risk } = company
    const threats = [...new Set(company.exposedThreats)].sort(compareIds)
    if (risk.companyId !== company.companyId || risk.counterWindow.resolveRound !== round
      || risk.incidents.some(row => row.startedDay >= round * 7)) throw new Error('Cyber history or counter window is future dated')
    if (threats.length > 0 && (company.exposureBps < minExposure || company.exposureBps > maxExposure)) throw new Error('Cyber exposure outside the content range')
    if (threats.some(threat => !company.impacts[threat])) throw new Error('Missing explicit cyber impact inputs for an exposed threat')
  }
  if (tutorial || !settings.cyberEnabled || round <= content.earlyProtectionRounds) return result
  for (const company of [...companies].sort((a, b) => compareIds(a.companyId, b.companyId))) {
    const threats = [...new Set(company.exposedThreats)].sort(compareIds)
    if (threats.length === 0) continue // no exposure, no hazard
    const rng = createRng(seedFor(seed, `risk.cyber:${company.companyId}`, round))
    // bps x exposure bps = probability in 1e-8 units; the total is split evenly over exposed threats (weights to measure)
    const share = Math.floor(content.totalWeeklyBaseHazardBps * company.exposureBps / threats.length)
    const roll = rng.nextInt(PROBABILITY_ONE)
    const profiles = new Map(threats.map(threat => [threat, getCyberDefenseProfile({
      round, content: techContent, counterWindow: company.risk.counterWindow, vendorEffects: company.vendorEffects,
      cloudCounterEffects: company.cloudCounterEffects as CyberCounterEffect[], threat, exposed: true,
    })]))
    let cumulative = 0
    const threat = threats.find(candidate => {
      cumulative += applyCyberDefenseReduction(share, profiles.get(candidate)!.prevention)
      return roll < cumulative
    })
    if (!threat) continue
    const major = lastMajorRound(company.risk)
    if (major > 0 && round - major < content.majorIncidentCooldownRounds) {
      result.skipped.push({ companyId: company.companyId, threat, code: 'COOLDOWN' })
      continue
    }
    const impact = company.impacts[threat]!, profile = profiles.get(threat)!
    const positiveEquity = Math.max(0, company.equityVnd)
    const equityCap = Math.max(0, Number((BigInt(positiveEquity) * BigInt(content.directLossCapBpsOfPositiveEquity) + 9999n) / 10000n) - 1)
    const directLossCapVnd = Math.min(equityCap, mulDivFloor(company.openingCashVnd, content.directLossCapBpsOfOpeningCash, 10000))
    const budgetVnd = Math.min(directLossCapVnd, Math.max(0, company.cashVnd - company.mandatoryObligationsVnd))
    const durationDays = getCyberRecoveryDays(impact.baseDays, profile.recovery)
    const volume = (days: number) => mulDivFloor(impact.affectedWeeklyVolumePacks, impact.throughputCutBps * days, 70_000)
    const volumeCap = mulDivFloor(impact.affectedWeeklyVolumePacks, content.weeklyCapacityLossCapBps, 10000)
    // Recovery shortens the duration once; impact then cuts that remaining loss; the 3% no-defense floor applies last.
    const lostVolumePacks = Math.min(volumeCap, capCyberMitigatedLoss(Math.min(volumeCap, volume(impact.baseDays)),
      applyCyberDefenseReduction(volume(durationDays), profile.impact), techContent))
    const fee = capCyberMitigatedLoss(impact.dataLossVnd + impact.recoveryFeeVnd,
      applyCyberDefenseReduction(impact.dataLossVnd, profile.dataLoss) + impact.recoveryFeeVnd, techContent)
    const recoveryFeeVnd = Math.min(fee, budgetVnd)
    const startedDay = (round - 1) * 7 + rng.nextInt(7)
    const endsDayExclusive = Math.min(startedDay + durationDays, matchWeeks * 7)
    if (company.risk.incidents.some(row => row.startedDay < endsDayExclusive && row.endsDayExclusive > startedDay
      && ((row.source.kind === 'CYBER' && row.source.threat === threat)
        || (row.source.kind === 'CARD' && row.source.cardId === threat)))) {
      result.skipped.push({ companyId: company.companyId, threat, code: 'ACTIVE_INCIDENT' })
      continue
    }
    const incident = RiskIncidentSchema.parse({
      id: `cyber_${company.companyId}_r${round}`, source: { kind: 'CYBER', threat }, scope: { kind: 'COMPANY', companyId: company.companyId },
      startedDay, endsDayExclusive,
      affectedWeeklyVolumePacks: impact.affectedWeeklyVolumePacks, lostVolumePacks, lostStockPacks: 0,
      exposedStockCostVnd: 0, lostStockCostVnd: 0, recoveryFeeVnd, directLossCapVnd,
    })
    result.effects.push({
      companyId: company.companyId, threat, incident, baseDays: impact.baseDays, durationDays, lostVolumePacks,
      recoveryFeeVnd, directLossCapVnd, majorIncidentRound: lostVolumePacks > 0 || recoveryFeeVnd > 0 ? round : null,
    })
  }
  return result
}
