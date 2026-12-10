import { z } from 'zod'
import {
  BpsSchema, QtySchema, RiskCounterSchema, RiskCounterWindowSchema, TechEffectSchema,
  type RiskCompanyState, type TechContent, type TechEffect,
} from '@tc/contracts'
import { TechContentInputSchema } from '../tech/content.ts'

type CyberSource = Extract<RiskCompanyState['incidents'][number]['source'], { kind: 'CYBER' }>
export type CyberThreat = CyberSource['threat']
const ThreatSchema = z.enum(['channel_jam', 'web_break', 'malware', 'data_lock', 'network_incident'])
const CounterEffectSchema = z.strictObject({ ...RiskCounterSchema.shape, reductionBps: BpsSchema })
export type CyberCounterEffect = z.infer<typeof CounterEffectSchema>

export type CyberDefenseInput = {
  round: number
  content: TechContent
  /** Previous-lock eligible, unsuspended equipment effective at this round's start, never this week's draft. */
  counterWindow: RiskCompanyState['counterWindow']
  /** T292's highest eligible vendor thresholds from the same pre-week snapshot; not cumulative tiers. */
  vendorEffects: TechEffect[]
  /** Cloud resilience has no catalogue coefficient; supply measured stages explicitly, or leave empty. */
  cloudCounterEffects: CyberCounterEffect[]
}
const InputSchema = z.strictObject({
  round: z.number().int().min(1).max(52), content: TechContentInputSchema, counterWindow: RiskCounterWindowSchema,
  vendorEffects: z.array(TechEffectSchema).max(16), cloudCounterEffects: z.array(CounterEffectSchema).max(2),
})

const families = {
  'Anti-DDoS': ['anti_ddos', 'ddos_impact', ['impact']],
  WAF: ['waf', 'web_incident_risk', ['prevention']],
  EDR: ['edr', 'malware_risk', ['prevention']],
  'Backup/DR': ['backup_dr', 'data_loss', ['impact', 'recovery']],
  NGFW: ['ngfw', 'network_risk', ['prevention']],
  'SOC/SIEM': ['soc_siem', 'cyber_recovery_time', ['recovery']],
} as const

function readInput(input: CyberDefenseInput): CyberDefenseInput {
  const parsed = InputSchema.parse(input)
  if (parsed.counterWindow.resolveRound !== parsed.round) throw new Error('Defense snapshot does not match resolve round')
  const keys = parsed.cloudCounterEffects.map(effect => effect.stage)
  if (new Set(keys).size !== keys.length || parsed.cloudCounterEffects.some(effect => effect.family !== 'Cloud'
    || !['impact', 'recovery'].includes(effect.stage))
    || (keys.length > 0 && !parsed.counterWindow.counters.some(counter => counter.family === 'Cloud'))) {
    throw new Error('Cloud coefficients require distinct typed stages and pre-week equipment')
  }
  return parsed
}

function counterEffects(input: CyberDefenseInput): CyberCounterEffect[] {
  const effects: CyberCounterEffect[] = []
  for (const counter of input.counterWindow.counters) {
    if (counter.family === 'Cloud') { effects.push(...input.cloudCounterEffects); continue }
    const [familyId, metric, stages] = families[counter.family]
    const family = input.content.families.find(row => row.id === familyId)
    if (!family?.enabled || family.kind !== 'PASSIVE') throw new Error(`Unavailable defense family ${familyId}`)
    const effect = family.stars[counter.star - 1]!.effects.find(row => row.metric === metric)
    if (!effect) throw new Error(`Missing defense coefficient ${familyId}:${metric}`)
    for (const stage of stages) effects.push({ family: counter.family, stage, reductionBps: Math.min(effect.value, effect.cap) })
  }
  return effects.sort((a, b) => a.family < b.family ? -1 : a.family > b.family ? 1 : a.stage < b.stage ? -1 : 1)
}

/** Base family coefficients for T234's counterEffects; vendor residual loss must remain a separate bucket. */
export function getCyberCounterEffects(input: CyberDefenseInput): CyberCounterEffect[] {
  return counterEffects(readInput(input))
}

export type CyberDefenseReduction = { reductionsBps: number[]; capBps: number }
export type CyberDefenseProfile = {
  /** Probability only: Anti-DDoS, Backup and SOC never enter this bucket. */
  prevention: CyberDefenseReduction
  /** Per-duration-unit throughput/workflow loss; excludes Backup's duration/data mitigation. */
  impact: CyberDefenseReduction
  /** Separate, nonduration data damage only; do not apply to an already shortened downtime loss. */
  dataLoss: CyberDefenseReduction
  /** Apply once to the combined detection/handling/recovery interval. */
  recovery: CyberDefenseReduction
}

/** Exposure is an authoritative threat-local business fact; this module does not invent exposure weights. */
export function getCyberDefenseProfile(input: CyberDefenseInput & { threat: CyberThreat; exposed: boolean }): CyberDefenseProfile {
  const { threat: rawThreat, exposed: rawExposed, ...rawInput } = input
  const context = readInput(rawInput)
  const threat = ThreatSchema.parse(rawThreat), exposed = z.boolean().parse(rawExposed)
  const caps = context.content.rules.caps
  const profile: CyberDefenseProfile = {
    prevention: { reductionsBps: [], capBps: caps.cyberPreventionBps },
    impact: { reductionsBps: [], capBps: caps.cyberImpactReductionBps },
    dataLoss: { reductionsBps: [], capBps: caps.cyberImpactReductionBps },
    recovery: { reductionsBps: [], capBps: caps.recoveryTimeReductionBps },
  }
  if (!exposed) return profile
  const applicable = counterEffects(context).filter(effect => {
    switch (effect.family) {
      case 'Anti-DDoS': case 'Cloud': return threat === 'channel_jam'
      case 'WAF': return threat === 'web_break'
      case 'EDR': return threat === 'malware' || threat === 'data_lock'
      case 'Backup/DR': return threat === 'data_lock' || (threat === 'malware' && effect.stage === 'impact')
      case 'NGFW': return threat === 'network_incident'
      case 'SOC/SIEM': return threat !== 'channel_jam'
    }
  })
  if (threat === 'channel_jam' && context.counterWindow.counters.some(counter => counter.family === 'Cloud')
    && context.cloudCounterEffects.length === 0) throw new Error('Cloud resilience coefficients are to measure; supply explicit stages')
  for (const effect of applicable) {
    if (effect.family === 'Backup/DR' && effect.stage === 'impact') profile.dataLoss.reductionsBps.push(effect.reductionBps)
    else if (effect.stage === 'prevention') profile.prevention.reductionsBps.push(effect.reductionBps)
    else if (effect.stage === 'recovery') profile.recovery.reductionsBps.push(effect.reductionBps)
    else profile.impact.reductionsBps.push(effect.reductionBps)
  }
  // Synergy needs a correct-scope counter, not just any defense or vendor items on the board.
  if (applicable.length > 0) {
    for (const effect of context.vendorEffects) {
      const value = Math.min(effect.value, effect.cap)
      if (effect.metric === 'residual_cyber_loss') {
        profile.impact.reductionsBps.push(value)
        profile.dataLoss.reductionsBps.push(value)
      } else if (effect.metric === 'cyber_recovery_time' && applicable.some(counter => counter.stage === 'recovery')) {
        profile.recovery.reductionsBps.push(value)
      }
    }
  }
  return profile
}

const ReductionSchema = z.strictObject({ reductionsBps: z.array(BpsSchema).max(32), capBps: BpsSchema })
function remainder(reduction: CyberDefenseReduction): { numerator: bigint; denominator: bigint } {
  const { reductionsBps, capBps } = ReductionSchema.parse(reduction)
  let numerator = 1n, denominator = 1n
  for (const bps of reductionsBps) { numerator *= BigInt(10000 - bps); denominator *= 10000n }
  // Clamp the exact rational once, before rounding the eligible base.
  return numerator * 10000n < BigInt(10000 - capBps) * denominator
    ? { numerator: BigInt(10000 - capBps), denominator: 10000n } : { numerator, denominator }
}

/** VND, packs or probability bps: multiply exact remaining fractions and floor only the final result. */
export function applyCyberDefenseReduction(base: number, reduction: CyberDefenseReduction): number {
  const value = QtySchema.parse(base)
  const { numerator, denominator } = remainder(reduction)
  return Number(BigInt(value) * numerator / denominator)
}

/** Ceil to whole game days, minimum one; SOC's coefficient is not applied again to duration-based cost. */
export function getCyberRecoveryDays(baseDays: number, reduction: CyberDefenseReduction): number {
  const days = QtySchema.positive().parse(baseDays)
  const { numerator, denominator } = remainder(reduction)
  return Math.max(1, Number((BigInt(days) * numerator + denominator - 1n) / denominator))
}

/** Final damage guard after duration and impact: preserve the global 3% no-defense loss floor. */
export function capCyberMitigatedLoss(noDefenseLoss: number, mitigatedLoss: number, content: TechContent | number): number {
  const base = QtySchema.parse(noDefenseLoss), actual = QtySchema.parse(mitigatedLoss)
  const cap = typeof content === 'number' ? BpsSchema.parse(content) : TechContentInputSchema.parse(content).rules.caps.cyberImpactReductionBps
  const minimum = (BigInt(base) * BigInt(10000 - cap) + 9999n) / 10000n
  return Math.min(base, Math.max(actual, Number(minimum)))
}
