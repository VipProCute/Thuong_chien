import { z } from 'zod'
import {
  CategoryIdSchema, CompanySchema, CompanySectorStateSchema, MoneyVndSchema, RegionIdSchema,
  SectorContentSchema, SignedMoneyVndSchema, SimulationDaySchema, SwitchSectorCommandSchema,
  type SwitchSectorCommand,
} from '@tc/contracts'
import { validateSectorSwitch } from '../sector.ts'

const CandidateSchema = z.strictObject({
  targetCategoryId: CategoryIdSchema,
  costs: z.strictObject({
    refitVnd: MoneyVndSchema, storageVnd: MoneyVndSchema,
    openingStockVnd: MoneyVndSchema, twoWeekOperatingVnd: MoneyVndSchema,
  }),
  targetStorageAvailable: z.boolean(),
  weeklyContributionVnd: SignedMoneyVndSchema,
  liquidationLossVnd: MoneyVndSchema,
})
const InputSchema = z.strictObject({
  company: CompanySchema,
  sector: CompanySectorStateSchema,
  content: SectorContentSchema,
  day: SimulationDaySchema,
  reservedCashVnd: MoneyVndSchema,
  weeksRemaining: z.number().int().min(0).max(52),
  /** Use the profile's existing payback window; no new unmeasured default. */
  evaluationWeeks: z.number().int().min(1).max(52),
  /** Player-visible estimates, not rival accounts, hidden demand or future event rolls. */
  publicFacts: z.strictObject({
    regionId: RegionIdSchema,
    observedDay: SimulationDaySchema,
    /** Best legal stay/region/channel alternative, on the same contribution basis as candidates. */
    stayWeeklyContributionVnd: SignedMoneyVndSchema,
    candidates: z.array(CandidateSchema).max(19),
  }).refine(facts => new Set(facts.candidates.map(row => row.targetCategoryId)).size === facts.candidates.length,
    { message: 'Duplicate sector candidate' }),
})

export type NpcSectorPolicyInput = z.infer<typeof InputSchema>

function checked(value: bigint): bigint {
  if (value < BigInt(Number.MIN_SAFE_INTEGER) || value > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new RangeError('NPC sector policy money overflow')
  }
  return value
}

/** Standalone proposal only; the final combined draft must still pass the human command validator. */
export function decideNpcSectorCommands(input: NpcSectorPolicyInput): SwitchSectorCommand[] {
  const parsed = InputSchema.parse(input)
  const { company, sector, content, day, publicFacts: facts } = parsed
  const context = {
    company, sector, content, day, reservedCashVnd: parsed.reservedCashVnd,
    weeksRemaining: parsed.weeksRemaining, paybackWeeks: null,
  }
  // Even an empty opportunity list must validate the canonical context and reservations.
  validateSectorSwitch({ ...context, commands: [], targetStorageAvailable: true,
    costs: { refitVnd: 0, storageVnd: 0, openingStockVnd: 0, twoWeekOperatingVnd: 0 } })
  if (facts.regionId !== company.regionId || facts.observedDay > day) {
    throw new Error('NPC sector facts must describe the current region and already observed activity')
  }
  // shortcut: upstream must publish comparable contribution/liquidation estimates before round integration.
  if (day - facts.observedDay > 7 || facts.observedDay < (sector.lastCompletedDay ?? 0)
    || sector.activeProject !== null
    || (sector.lastCompletedDay !== null && day < sector.lastCompletedDay + content.cooldownDays)) return []

  const horizon = Math.min(parsed.evaluationWeeks, parsed.weeksRemaining)
  const stay = BigInt(facts.stayWeeklyContributionVnd)
  let best: { targetCategoryId: string; gain: bigint } | undefined
  for (const candidate of facts.candidates) {
    const command = SwitchSectorCommandSchema.parse({ type: 'SWITCH_SECTOR', targetCategoryId: candidate.targetCategoryId })
    const validation = validateSectorSwitch({
      ...context, commands: [command], costs: candidate.costs,
      targetStorageAvailable: candidate.targetStorageAvailable,
    })
    const quote = validation.quote
    // The policy is deliberately stricter than human eligibility: fund the whole two-week preview.
    if (validation.blockers.length || !quote || quote.blockers.length) continue
    const preparationWeeks = (quote.readyDay - day) / 7
    if (horizon <= preparationWeeks) continue
    const target = BigInt(candidate.weeklyContributionVnd)
    // A zero calibrated target can still recover investment by ending an owner's recurring losses.
    if (target < 0n || target <= stay) continue
    const investment = checked(BigInt(quote.switchFeeVnd) + BigInt(quote.refitVnd)
      + BigInt(quote.storageVnd) + BigInt(candidate.liquidationLossVnd))
    const foregone = checked((stay > 0n ? stay : 0n) * BigInt(preparationWeeks))
    const improvement = checked(checked(target - stay) * BigInt(horizon - preparationWeeks))
    // Keep positive-surplus hysteresis plus an investment-sized safety margin; working capital is not an expense.
    const gain = checked(checked(improvement - foregone) - investment)
    if (gain > 0n && gain >= investment && (!best || gain > best.gain
      || (gain === best.gain && candidate.targetCategoryId < best.targetCategoryId))) {
      best = { targetCategoryId: candidate.targetCategoryId, gain }
    }
  }
  return best ? [SwitchSectorCommandSchema.parse({ type: 'SWITCH_SECTOR', targetCategoryId: best.targetCategoryId })] : []
}
