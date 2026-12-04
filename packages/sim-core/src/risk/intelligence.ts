import { z } from 'zod'
import {
  CompanyIdSchema, RiskCounterWindowSchema, RiskMatchStateSchema,
  type Content, type RiskCardResolutionSchema, type RiskContent, type RiskMatchState,
} from '@tc/contracts'
import { createRng, seedFor } from '../rng/index.ts'
import {
  getDisruptionCardRejection, type DisruptionCardContext, type DisruptionCardPlay, type DisruptionCardRejection,
} from './cards.ts'

type Window = z.infer<typeof RiskCounterWindowSchema>
type Resolution = z.infer<typeof RiskCardResolutionSchema>
type Band = 'thin' | 'medium' | 'thick'

/** Public band cut-offs on the sum of equipped defense stars. Values are "to measure" (publicDefenseBandThresholds); no default is invented. */
export type DefenseBandRule = { mediumMinScore: number; thickMinScore: number }
const BandRuleSchema = z.strictObject({ mediumMinScore: z.number().int().min(1), thickMinScore: z.number().int().min(2) })
  .refine(rule => rule.mediumMinScore < rule.thickMinScore, 'Band cut-offs must increase')

export function defenseBand(window: Window, ruleInput: DefenseBandRule): Band {
  const rule = BandRuleSchema.parse(ruleInput)
  const score = RiskCounterWindowSchema.parse(window).counters.reduce((sum, counter) => sum + counter.star, 0)
  return score >= rule.thickMinScore ? 'thick' : score >= rule.mediumMinScore ? 'medium' : 'thin'
}

/** Previous-lock snapshot, effective at the start of `round`; one counter per family, best star wins. */
export function counterWindowFor(round: number, equipment: { family: Window['counters'][number]['family']; star: number; activeFromRound: number }[]): Window {
  const best = new Map<string, Window['counters'][number]>()
  for (const item of equipment) {
    if (item.activeFromRound > round) continue
    const kept = best.get(item.family)
    if (!kept || item.star > kept.star) best.set(item.family, { family: item.family, star: item.star })
  }
  const counters = [...best.values()].sort((a, b) => a.family < b.family ? -1 : 1)
  return RiskCounterWindowSchema.parse({ resolveRound: round, equipmentThroughRound: round - 1, counters })
}

/** Target picker: only legal targets with their public band; shields and ineligible rivals are a bare count (S4 decision). */
export function legalTargets(context: DisruptionCardContext, attackerCompanyId: string, cardId: DisruptionCardPlay['command']['cardId'], rule: DefenseBandRule) {
  const attacker = CompanyIdSchema.parse(attackerCompanyId)
  const rivals = context.companies.filter(company => company.companyId !== attacker)
    .sort((a, b) => a.companyId < b.companyId ? -1 : 1)
  const targets = rivals.filter(rival => getDisruptionCardRejection(context, {
    id: 'probe', attackerCompanyId: attacker, command: { type: 'PLAY_DISRUPTION_CARD', cardId, targetCompanyId: rival.companyId },
  }) === null).map(rival => ({
    companyId: rival.companyId, exposures: [...rival.exposures],
    defenseBand: defenseBand(context.state.companies.find(row => row.companyId === rival.companyId)!.counterWindow, rule),
  }))
  return { targets, hiddenCount: rivals.length - targets.length }
}

export type CardAuditEntry = { order: number; playId: string; attackerCompanyId: string; targetCompanyId: string; decision: 'ACCEPTED' | 'REJECTED' | 'REFUNDED'; code: DisruptionCardRejection | 'TARGET_ALREADY_HIT' | null }
export type CardRoundPlan = {
  /** Submit exactly these to resolveDisruptionCards: at most the per-target limit per rival, so it never refunds itself. */
  accepted: DisruptionCardPlay[]
  /** Excess same-target cards, refunded in full before any roll; append to state.cardResolutions and credit refundedVnd. */
  refunds: Resolution[]
  rejected: { id: string; code: DisruptionCardRejection }[]
  audit: CardAuditEntry[]
}

/** Seed-ordered anti-teaming: shuffle by a per-play seeded key (not company id), first legal card per target wins, the rest are refunded. */
export function planCardRound(context: DisruptionCardContext, seed: number, plays: DisruptionCardPlay[]): CardRoundPlan {
  z.number().int().min(0).max(0xffffffff).parse(seed)
  if (new Set(plays.map(play => play.id)).size !== plays.length) throw new Error('Duplicate card play id')
  const limit = context.content.disruption.maxImpactIncidentsPerTargetPerRound
  const key = (play: DisruptionCardPlay) => createRng(seedFor(seed, `risk.cards.order:${play.id}`, context.round)).nextU32()
  const ordered = plays.map(play => ({ play, key: key(play) }))
    .sort((a, b) => a.key - b.key || (a.play.id < b.play.id ? -1 : 1)).map(row => row.play)
  const hits = new Map<string, number>()
  const plan: CardRoundPlan = { accepted: [], refunds: [], rejected: [], audit: [] }
  ordered.forEach((play, index) => {
    const targetCompanyId = play.command.targetCompanyId
    // cards.ts rejects every card of an attacker that submitted more than one.
    const code = plays.filter(other => other.attackerCompanyId === play.attackerCompanyId).length > 1
      ? 'DUPLICATE_CARD' as const : getDisruptionCardRejection(context, play)
    const entry = { order: index + 1, playId: play.id, attackerCompanyId: play.attackerCompanyId, targetCompanyId }
    if (code) { plan.rejected.push({ id: play.id, code }); plan.audit.push({ ...entry, decision: 'REJECTED', code }); return }
    if ((hits.get(targetCompanyId) ?? 0) >= limit) {
      const card = context.content.cards.find(row => row.id === play.command.cardId)!
      plan.refunds.push({ id: play.id, round: context.round, attackerCompanyId: play.attackerCompanyId, targetCompanyId,
        cardId: card.id, outcome: 'REFUNDED', chargedVnd: card.costVnd, refundedVnd: card.costVnd, traced: false })
      plan.audit.push({ ...entry, decision: 'REFUNDED', code: 'TARGET_ALREADY_HIT' })
      return
    }
    hits.set(targetCompanyId, (hits.get(targetCompanyId) ?? 0) + 1)
    plan.accepted.push(play)
    plan.audit.push({ ...entry, decision: 'ACCEPTED', code: null })
  })
  return plan
}

/** Public bulletin: only traced plays, naming the attacker (GDD §7.5); untraced and refunded plays stay private. */
export function traceNotices(stateInput: RiskMatchState, throughRound: number) {
  const state = RiskMatchStateSchema.parse(stateInput)
  return state.cardResolutions.filter(play => play.traced && play.round <= throughRound)
    .map(play => ({ round: play.round, attackerCompanyId: play.attackerCompanyId, cardId: play.cardId }))
}

/** Dealer order modifiers are derived from history, never persisted or applied to household choice. */
export function traceReorderMultipliers(state: RiskMatchState | undefined, round: number, content: Content): Record<string, number> | undefined {
  const { risk, traceTrustPenaltyBps } = content
  if (!state || !risk || !traceTrustPenaltyBps) return undefined
  return Object.fromEntries(state.cardResolutions.filter(play => play.outcome === 'SUCCEEDED' && play.traced
    && round > play.round && round <= play.round + risk.disruption.trace.trustPenaltyRounds)
    .map(play => [play.attackerCompanyId, 10000 - traceTrustPenaltyBps]))
}

/** Trace window only, including failed attempts; applied dealer penalties use traceReorderMultipliers. */
export function trustPenaltyActive(state: RiskMatchState, attackerCompanyId: string, round: number, content: RiskContent): boolean {
  return state.cardResolutions.some(play => play.traced && play.attackerCompanyId === attackerCompanyId
    && round > play.round && round <= play.round + content.disruption.trace.trustPenaltyRounds)
}
