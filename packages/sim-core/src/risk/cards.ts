import { z } from 'zod'
import {
  BpsSchema, CompanyIdSchema, IdSchema, MoneyVndSchema, QtySchema,
  RiskCardIdSchema, RiskCommandSchemas, RiskCounterSchema,
  RiskMatchStateSchema, RiskPublicTargetSchema, TechEffectSchema, mulDivFloor,
  type RiskCompanyState, type RiskContent, type RiskMatchState,
} from '@tc/contracts'
import { createRng, seedFor } from '../rng/index.ts'
import { capCyberMitigatedLoss } from './defenses.ts'
import { RiskContentInputSchema } from './content.ts'

const RoundSchema = z.number().int().min(1).max(52)
const PlaySchema = z.strictObject({
  id: IdSchema, attackerCompanyId: CompanyIdSchema, command: RiskCommandSchemas[0],
})
const CompanySchema = z.strictObject({
  companyId: CompanyIdSchema, openingCashVnd: MoneyVndSchema, cashVnd: MoneyVndSchema,
  mandatoryObligationsVnd: MoneyVndSchema, insolvent: z.boolean(),
  exposures: RiskPublicTargetSchema.shape.exposures,
  affectedWeeklyVolumePacks: z.record(RiskCardIdSchema, QtySchema),
  // Vendor residuals are separate from family coefficients so they never change prevention.
  counterEffects: z.array(z.strictObject({ ...RiskCounterSchema.shape, reductionBps: BpsSchema })).max(14),
  vendorEffects: z.array(TechEffectSchema).max(16).optional(),
})
const ContextSchema = z.strictObject({
  round: RoundSchema, content: RiskContentInputSchema, state: RiskMatchStateSchema,
  companies: z.array(CompanySchema).min(1).max(8),
})

export type DisruptionCardPlay = z.infer<typeof PlaySchema>
export type DisruptionCardContext = z.infer<typeof ContextSchema>
export type DisruptionCardRejection =
  | 'DISABLED' | 'NOT_UNLOCKED' | 'UNKNOWN_ATTACKER' | 'UNKNOWN_TARGET' | 'SELF_TARGET'
  | 'ATTACKER_INSOLVENT' | 'TARGET_INSOLVENT' | 'TARGET_SHIELDED' | 'MISSING_EXPOSURE'
  | 'ACTIVE_INCIDENT' | 'COOLDOWN' | 'SPEND_CAP' | 'INSUFFICIENT_CASH' | 'DUPLICATE_CARD'
export type DisruptionCardEffect = {
  playId: string
  targetCompanyId: string
  cardId: RiskContent['cards'][number]['id']
  startedDay: number
  endsDayExclusive: number
  throughputCutBps: number
  capacityCutBps: number
  stopsNewOrders: boolean
  manualMode: boolean
  disablesAutomation: boolean
  maxLostVolumePacks: number
  recoveryFeeVnd: number
}
export type DisruptionCardResult = {
  state: RiskMatchState
  rejected: { id: string; code: DisruptionCardRejection }[]
  effects: DisruptionCardEffect[]
  /** After card charges/refunds and capped recovery fees, before host settlement of trace fines. */
  cash: { companyId: string; cashVnd: number }[]
  /** Assessments to the system, not transfers to victims; host pays from headroom or creates a payable. */
  tracePenalties: { playId: string; attackerCompanyId: string; fineVnd: number; trustPenaltyRounds: number }[]
}
type Card = RiskContent['cards'][number]
type Company = z.infer<typeof CompanySchema>

function parseContext(input: DisruptionCardContext): DisruptionCardContext {
  const context = ContextSchema.parse(input)
  const { state, round, companies } = context
  const ids = new Set(companies.map(company => company.companyId))
  if (ids.size !== companies.length || companies.length !== state.companies.length
    || state.companies.some(company => !ids.has(company.companyId))) {
    throw new Error('Card context requires exactly one row per match company')
  }
  if (state.cardResolutions.some(play => play.round >= round)) throw new Error('Card round already resolved or future history supplied')
  for (const risk of state.companies) {
    if (risk.counterWindow.resolveRound !== round || (risk.lastCardRound !== null && risk.lastCardRound >= round)) {
      throw new Error('Card counter window or cooldown history does not match opening round')
    }
    const company = companies.find(row => row.companyId === risk.companyId)!
    if (new Set(company.exposures).size !== company.exposures.length) throw new Error('Duplicate exposure')
    const keys = company.counterEffects.map(effect => `${effect.family}:${effect.stage}`)
    if (new Set(keys).size !== keys.length) throw new Error('Duplicate counter effect')
    for (const effect of company.counterEffects) {
      RiskCounterSchema.parse({ family: effect.family, stage: effect.stage })
      if (!risk.counterWindow.counters.some(counter => counter.family === effect.family)) {
        throw new Error('Counter effect requires equipment effective before the attacked week')
      }
    }
  }
  return context
}

function headroom(company: Company): number {
  return Math.max(0, company.cashVnd - company.mandatoryObligationsVnd)
}

function rejection(context: DisruptionCardContext, play: DisruptionCardPlay): DisruptionCardRejection | null {
  const { round, state, content, companies } = context
  if (!state.settings.disruptionEnabled || state.settings.peace) return 'DISABLED'
  if (round < content.disruption.enabledFromRound) return 'NOT_UNLOCKED'
  const attacker = companies.find(row => row.companyId === play.attackerCompanyId)
  const target = companies.find(row => row.companyId === play.command.targetCompanyId)
  if (!attacker) return 'UNKNOWN_ATTACKER'
  if (!target) return 'UNKNOWN_TARGET'
  if (attacker.companyId === target.companyId) return 'SELF_TARGET'
  if (attacker.insolvent) return 'ATTACKER_INSOLVENT'
  if (target.insolvent) return 'TARGET_INSOLVENT'
  const attackerRisk = state.companies.find(row => row.companyId === attacker.companyId)!
  const targetRisk = state.companies.find(row => row.companyId === target.companyId)!
  const shieldThroughRound = Math.max(targetRisk.shieldThroughRound, ...state.cardResolutions
    .filter(row => row.targetCompanyId === target.companyId && row.outcome === 'SUCCEEDED')
    .map(row => row.round + content.disruption.targetShieldRounds))
  if (round <= shieldThroughRound) return 'TARGET_SHIELDED'
  const card = content.cards.find(row => row.id === play.command.cardId)!
  const exposed = card.needs === 'any' || target.exposures.includes(card.needs)
    || (card.needs === 'digital_order_channel' && target.exposures.includes('d2c_web'))
  if (!exposed) return 'MISSING_EXPOSURE'
  if (targetRisk.incidents.some(incident => incident.endsDayExclusive > (round - 1) * 7
    && ((incident.source.kind === 'CARD' && incident.source.cardId === card.id)
      || (incident.source.kind === 'CYBER' && incident.source.threat === card.id)))) return 'ACTIVE_INCIDENT'
  const lastRound = Math.max(attackerRisk.lastCardRound ?? 0, ...state.cardResolutions
    .filter(row => row.attackerCompanyId === attacker.companyId && row.outcome !== 'REFUNDED').map(row => row.round))
  if (lastRound > 0 && round - lastRound < content.disruption.attackerCooldownRounds) return 'COOLDOWN'
  if (card.costVnd > mulDivFloor(attacker.openingCashVnd, content.disruption.attackerSpendCapBpsOfOpeningCash, 10000)) return 'SPEND_CAP'
  if (card.costVnd > headroom(attacker)) return 'INSUFFICIENT_CASH'
  return null
}

/** Opening-state check for the T235 command validator; malformed boundary data throws. */
export function getDisruptionCardRejection(context: DisruptionCardContext, play: DisruptionCardPlay): DisruptionCardRejection | null {
  return rejection(parseContext(context), PlaySchema.parse(play))
}

/** Apply to cumulative requested loss for this affected weekly bucket, not to each order separately. */
export function capDisruptionCardVolumeLoss(affectedWeeklyVolumePacks: number, requestedLostVolumePacks: number): number {
  const affected = QtySchema.parse(affectedWeeklyVolumePacks)
  const requested = QtySchema.parse(requestedLostVolumePacks)
  return Math.min(requested, mulDivFloor(affected, 2500, 10000))
}

function remainingBps(effects: { reductionBps: number }[], cap: number): number {
  let numerator = 10000n, denominator = 1n
  for (const effect of effects) {
    numerator *= BigInt(10000 - effect.reductionBps)
    denominator *= 10000n
  }
  return Math.max(10000 - cap, Number(numerator / denominator))
}

function modifiers(card: Card, company: Company, risk: RiskCompanyState) {
  const applicable = card.counters.filter(counter => risk.counterWindow.counters.some(row => row.family === counter.family))
    .map(counter => {
      const effect = company.counterEffects.find(row => row.family === counter.family && row.stage === counter.stage)
      if (!effect) throw new Error(`Missing authoritative counter effect ${counter.family}:${counter.stage}`)
      return effect
    })
  // Backup's data-lock impact is downtime reduction, not another discount on the same lost-volume bucket.
  const duration = applicable.filter(effect => effect.stage === 'recovery'
    || ('manualMode' in card && effect.family === 'Backup/DR' && effect.stage === 'impact'
      && !applicable.some(other => other.family === effect.family && other.stage === 'recovery')))
  // Backup protects data loss, not malware's admin/warehouse processing capacity.
  const impact: { reductionBps: number }[] = applicable.filter(effect => effect.stage === 'impact' && effect.family !== 'Backup/DR')
  const recovery: { reductionBps: number }[] = [...duration]
  if (applicable.length) for (const effect of company.vendorEffects ?? []) {
    const reductionBps = Math.min(effect.value, effect.cap)
    if (effect.metric === 'residual_cyber_loss') impact.push({ reductionBps })
    else if (effect.metric === 'cyber_recovery_time' && duration.length) recovery.push({ reductionBps })
  }
  return {
    preventionBps: remainingBps(applicable.filter(effect => effect.stage === 'prevention'), 9500),
    impactBps: remainingBps(impact, 9700),
    durationDays: Math.max(1, Math.ceil(card.days * remainingBps(recovery, 8500) / 10000)),
  }
}

/** Pure card-local resolution. Host applies effects to operations and records actual capped loss incidents. */
export function resolveDisruptionCards(input: DisruptionCardContext & { seed: number; plays: DisruptionCardPlay[] }): DisruptionCardResult {
  const { seed, plays: rawPlays, ...rawContext } = input
  z.number().int().min(0).max(0xffffffff).parse(seed)
  const context = parseContext(rawContext)
  const plays = z.array(PlaySchema).max(8).parse(rawPlays)
  if (new Set(plays.map(play => play.id)).size !== plays.length
    || plays.some(play => context.state.cardResolutions.some(row => row.id === play.id))) throw new Error('Duplicate card play id')
  const { round, content, state } = context
  const compareIds = (a: string, b: string) => a < b ? -1 : a > b ? 1 : 0
  plays.sort((a, b) => compareIds(a.attackerCompanyId, b.attackerCompanyId) || compareIds(a.id, b.id))
  const result: DisruptionCardResult = {
    state, rejected: [], effects: [], tracePenalties: [],
    cash: context.companies.map(company => ({ companyId: company.companyId, cashVnd: company.cashVnd }))
      .sort((a, b) => compareIds(a.companyId, b.companyId)),
  }
  state.companies.sort((a, b) => compareIds(a.companyId, b.companyId))
  const openingRejections = plays.map(play => plays.filter(other => other.attackerCompanyId === play.attackerCompanyId).length > 1
    ? 'DUPLICATE_CARD' as const : rejection(context, play))
  const targets = new Set<string>()
  const successful: { play: DisruptionCardPlay; card: Card; impactBps: number; durationDays: number }[] = []
  for (const [index, play] of plays.entries()) {
    const code = openingRejections[index]
    if (code) { result.rejected.push({ id: play.id, code }); continue }
    const card = content.cards.find(row => row.id === play.command.cardId)!
    const targetId = play.command.targetCompanyId
    const refunded = targets.has(targetId)
    const resolution: RiskMatchState['cardResolutions'][number] = {
      id: play.id, round, attackerCompanyId: play.attackerCompanyId, targetCompanyId: targetId,
      cardId: card.id, outcome: 'REFUNDED', chargedVnd: card.costVnd, refundedVnd: refunded ? card.costVnd : 0, traced: false,
    }
    if (!refunded) {
      targets.add(targetId)
      const target = context.companies.find(company => company.companyId === targetId)!
      const targetRisk = state.companies.find(company => company.companyId === targetId)!
      const modifier = modifiers(card, target, targetRisk)
      const stream = `${play.attackerCompanyId}:${targetId}:${card.id}`
      const successBps = mulDivFloor(content.disruption.baseSuccessBps, modifier.preventionBps, 10000)
      const succeeded = createRng(seedFor(seed, `risk.cards.success:${stream}`, round)).nextInt(10000) < successBps
      const soc = targetRisk.counterWindow.counters.find(counter => counter.family === 'SOC/SIEM')
      const traceBps = soc ? content.disruption.trace.socBpsByStar[soc.star - 1] : content.disruption.trace.baseBps
      resolution.outcome = succeeded ? 'SUCCEEDED' : 'FAILED'
      resolution.traced = createRng(seedFor(seed, `risk.cards.trace:${stream}`, round)).nextInt(10000) < traceBps
      result.cash.find(company => company.companyId === play.attackerCompanyId)!.cashVnd -= card.costVnd
      state.companies.find(company => company.companyId === play.attackerCompanyId)!.lastCardRound = round
      if (resolution.traced) result.tracePenalties.push({
        playId: play.id, attackerCompanyId: play.attackerCompanyId,
        fineVnd: mulDivFloor(card.costVnd, content.disruption.trace.fineMultiplier, 1),
        trustPenaltyRounds: content.disruption.trace.trustPenaltyRounds,
      })
      if (succeeded) {
        targetRisk.shieldThroughRound = round + content.disruption.targetShieldRounds
        successful.push({ play, card, ...modifier })
      }
    }
    state.cardResolutions.push(resolution)
  }
  // Debit every outgoing card first, so a victim's fee cannot spend cash reserved for their own card.
  for (const { play, card, impactBps, durationDays: defendedDays } of successful) {
    let durationDays = defendedDays
    const company = context.companies.find(row => row.companyId === play.command.targetCompanyId)!
    const cash = result.cash.find(row => row.companyId === company.companyId)!
    // Catalogue fees are fixed; recovery duration changes operational loss, not this separate fee bucket.
    const recoveryFeeVnd = Math.min(card.recoveryFeeVnd, Math.max(0, cash.cashVnd - company.mandatoryObligationsVnd))
    cash.cashVnd -= recoveryFeeVnd
    const affected = company.affectedWeeklyVolumePacks[card.id]
    const baseCutBps = 'throughputCutBps' in card ? card.throughputCutBps : 'capacityCutBps' in card ? card.capacityCutBps : 0
    let cutBps = mulDivFloor(baseCutBps, impactBps, 10000)
    const noDefenseLoss = capDisruptionCardVolumeLoss(affected, mulDivFloor(affected, baseCutBps * card.days, 70_000))
    const actualLoss = mulDivFloor(affected, cutBps * durationDays, 70_000)
    const guardedLoss = capCyberMitigatedLoss(noDefenseLoss, actualLoss, 9700)
    if (guardedLoss > actualLoss) {
      // Raise the directive, not just its ceiling; restore days if whole packs would require a cut above the base.
      while (durationDays < card.days && mulDivFloor(affected, baseCutBps * durationDays, 70_000) < guardedLoss) durationDays++
      const denominator = BigInt(affected) * BigInt(durationDays)
      cutBps = Number((BigInt(guardedLoss) * 70_000n + denominator - 1n) / denominator)
    }
    result.effects.push({
      playId: play.id, targetCompanyId: company.companyId, cardId: card.id,
      startedDay: (round - 1) * 7, endsDayExclusive: (round - 1) * 7 + durationDays,
      throughputCutBps: 'throughputCutBps' in card ? cutBps : 0,
      capacityCutBps: 'capacityCutBps' in card ? cutBps : 0,
      stopsNewOrders: 'stopsNewOrders' in card && card.stopsNewOrders,
      manualMode: 'manualMode' in card && card.manualMode,
      disablesAutomation: 'disablesAutomation' in card && card.disablesAutomation,
      maxLostVolumePacks: capDisruptionCardVolumeLoss(company.affectedWeeklyVolumePacks[card.id], company.affectedWeeklyVolumePacks[card.id]),
      recoveryFeeVnd,
    })
  }
  RiskMatchStateSchema.parse(state)
  return result
}
