import { z } from 'zod'
import {
  IdSchema, LedgerLineSchema, MoneyVndSchema, RiskContentSchema, RiskInsuranceStateSchema, RiskCompanyStateSchema,
  mulDivFloor, type RiskCompanyState, type RiskContent,
} from '@tc/contracts'

type Insurance = RiskCompanyState['insurance']
type Line = z.infer<typeof LedgerLineSchema>
/** Perils the scenario rules cover (betaRiskScenarioRules.insurance.coveredHazardIds); lost revenue is never covered. */
const COVERED = ['warehouse_flood', 'power_outage'] as const
/** Deductible and payout ceiling are unmeasured; the frozen claim schema (covered = lost cost, payout = 80 %) cannot hold them yet. */
export const INSURANCE_TERMS_TO_MEASURE = { deductibleVnd: 'to measure', ceilingVnd: 'to measure' } as const
// shortcut: premiums and payouts net in the hazard-loss account; split to a dedicated account when the ledger gets one.
export const INSURANCE_ACCOUNT = 'spoilage'

const Round = z.number().int().min(1).max(52)
const parse = <T>(schema: z.ZodType<T>, value: unknown): T => schema.parse(value)
const pay = (amount: number, cashDebit: boolean): Line[] => [
  { account: 'cash', debit: cashDebit ? amount : 0, credit: cashDebit ? 0 : amount },
  { account: INSURANCE_ACCOUNT, debit: cashDebit ? 0 : amount, credit: cashDebit ? amount : 0 },
]

/** Covered only for a week whose premium was charged at its start; enrolling during a week never covers that week. */
export function isInsured(insurance: Insurance, round: number): boolean {
  return insurance.enabled && insurance.coveredRound === round && insurance.averageInventoryCostVnd > 0
}

/** Enrolment starts next week: coveredRound holds the enrolment round with no premium until the next week-start charge. */
export function setInventoryInsurance(insuranceInput: Insurance, enabled: boolean, roundInput: number): Insurance {
  const insurance = parse(RiskInsuranceStateSchema, insuranceInput)
  const round = Round.parse(roundInput)
  if (!enabled) return { ...insurance, enabled: false, coveredRound: null, averageInventoryCostVnd: 0, premiumVnd: 0 }
  if (insurance.enabled) return insurance
  return { ...insurance, enabled: true, coveredRound: round, averageInventoryCostVnd: 0, premiumVnd: 0 }
}

export type PremiumResult = {
  insurance: Insurance
  status: 'NOT_ENROLLED' | 'PENDING' | 'COVERED' | 'LAPSED'
  premiumVnd: number
  lines: Line[]
}
/** Week-start premium: 0.3 % of average inventory cost, paid only from cash above mandatory obligations, else the week lapses. */
export function chargeWeeklyPremium(input: {
  content: RiskContent; round: number; insurance: Insurance; averageInventoryCostVnd: number; headroomVnd: number
}): PremiumResult {
  const content = parse(RiskContentSchema, input.content)
  const round = Round.parse(input.round)
  const insurance = parse(RiskInsuranceStateSchema, input.insurance)
  const average = MoneyVndSchema.parse(input.averageInventoryCostVnd)
  const headroom = MoneyVndSchema.parse(input.headroomVnd)
  const none = (status: PremiumResult['status']): PremiumResult => ({ insurance, status, premiumVnd: 0, lines: [] })
  if (!insurance.enabled || insurance.coveredRound === null) return none('NOT_ENROLLED')
  if (insurance.coveredRound >= round) return none('PENDING')
  const premiumVnd = mulDivFloor(average, content.insurance.weeklyPremiumBpsOfAverageInventory, 10000)
  if (premiumVnd > headroom) return none('LAPSED')
  return {
    insurance: { ...insurance, coveredRound: round, averageInventoryCostVnd: average, premiumVnd },
    status: 'COVERED', premiumVnd, lines: premiumVnd > 0 ? pay(premiumVnd, false) : [],
  }
}

/** One aggregate claim per company/event from the recorded incident's lost stock cost only (never revenue, volume or fees). */
export function openInsuranceClaim(input: { content: RiskContent; risk: RiskCompanyState; eventId: string; round: number }): RiskCompanyState {
  const content = parse(RiskContentSchema, input.content)
  const risk = structuredClone(parse(RiskCompanyStateSchema, input.risk))
  const eventId = IdSchema.parse(input.eventId)
  const round = Round.parse(input.round)
  const incident = risk.incidents.find(row => row.source.kind === 'HAZARD' && row.source.eventId === eventId)
  if (!incident || incident.source.kind !== 'HAZARD') throw new Error('Claim needs a recorded hazard incident')
  const peril = incident.source.hazardId
  if (risk.insurance.claims.some(claim => claim.eventId === eventId)) return risk
  if (!(COVERED as readonly string[]).includes(peril) || incident.lostStockCostVnd === 0
    || Math.floor(incident.startedDay / 7) + 1 !== round || !isInsured(risk.insurance, round)) return risk
  const incurredDay = incident.startedDay
  risk.insurance.claims.push({
    id: `claim-${eventId}`, eventId, peril: peril as (typeof COVERED)[number], incurredDay,
    dueDay: incurredDay + content.insurance.payoutDelayDays, coveredLostCostVnd: incident.lostStockCostVnd,
    payoutVnd: mulDivFloor(incident.lostStockCostVnd, content.insurance.payoutBpsOfLostCost, 10000), paidDay: null,
  })
  return parse(RiskCompanyStateSchema, risk)
}

/** Pays each due, unpaid claim exactly once; the payout is below the loss, so insurance cannot profit. */
export function settleDueClaims(input: { risk: RiskCompanyState; day: number }): { risk: RiskCompanyState; paid: { claimId: string; lines: Line[] }[] } {
  const risk = structuredClone(parse(RiskCompanyStateSchema, input.risk))
  const day = z.number().int().min(0).max(378).parse(input.day)
  const paid: { claimId: string; lines: Line[] }[] = []
  for (const claim of [...risk.insurance.claims].sort((a, b) => a.dueDay - b.dueDay || (a.id < b.id ? -1 : 1))) {
    if (claim.paidDay !== null || claim.dueDay > day) continue
    claim.paidDay = day
    if (claim.payoutVnd > 0) paid.push({ claimId: claim.id, lines: pay(claim.payoutVnd, true) })
  }
  return { risk: parse(RiskCompanyStateSchema, risk), paid }
}
