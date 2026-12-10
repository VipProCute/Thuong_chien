import {
  LedgerEntrySchema, MoneyVndSchema, TechCompanyStateSchema, TechEffectSchema, TechMatchStateSchema,
  type LedgerEntry, type TechCompanyState, type TechContent, type TechEffect, type TechMatchState,
} from '@tc/contracts'
import { reducedTechCost } from './equipment.ts'
import { TechContentInputSchema } from './content.ts'

export type TechCapacityInput = {
  company: TechCompanyState
  content: TechContent
  durationWeeks: TechMatchState['durationWeeks']
}
// Upkeep, rerolls and IT capacity are expenses (decisions.md tech accounting, T273b).
export const TECH_EXPENSE_ACCOUNT = 'tech_fees'

/** Shared with maintenance.ts: parse through the match schema so S3/Beta slot caps and 3-star gates apply. */
export function readTechCompany(input: TechCapacityInput) {
  const content = TechContentInputSchema.parse(input.content)
  const company = TechMatchStateSchema.parse({
    profile: content.profile, durationWeeks: input.durationWeeks, companies: [input.company],
  }).companies[0]!
  return { company, content }
}

/** Next-level quote, or null at the profile's top level. Unlock weeks are absolute (same for 12/26/52). */
export function quoteItCapacityUpgrade(input: TechCapacityInput & { effects?: TechEffect[] }) {
  const { company, content } = readTechCompany(input)
  const effects = TechEffectSchema.array().max(56).parse(input.effects ?? []).filter(effect => effect.metric === 'infra_cost')
  const top = content.profile === 'S3' ? 3 : 6
  if (company.capacityLevel >= top) return null
  const index = company.capacityLevel - 1
  return {
    fromLevel: company.capacityLevel, toLevel: company.capacityLevel + 1,
    costVnd: reducedTechCost(content.rules.capacityUpgradeCostsVnd[index]!, effects, content.rules.caps.costReductionBps),
    unlockWeek: content.rules.capacityUnlockWeeks[index]!,
    slots: content.rules.capacitySlots[index + 1]!,
  }
}

/** One level per week, gated by its unlock week; the caller persists company, cash and entry atomically. */
export function upgradeItCapacity(input: TechCapacityInput & { cashVnd: number; effects?: TechEffect[] }): {
  company: TechCompanyState; cashVnd: number; costVnd: number; entry: LedgerEntry
} {
  const cashVnd = MoneyVndSchema.parse(input.cashVnd)
  const quote = quoteItCapacityUpgrade(input)
  const { company } = readTechCompany(input)
  const week = company.shop.week
  if (!quote) throw new Error('IT capacity is already at its maximum level')
  if (week < quote.unlockWeek) throw new Error('IT capacity level is not unlocked yet')
  if (company.capacityUpgradeWeek === week) throw new Error('IT capacity can be upgraded once per week')
  if (cashVnd < quote.costVnd) throw new Error('Insufficient cash for IT capacity upgrade')
  const upgraded = TechMatchStateSchema.parse({
    profile: input.content.profile, durationWeeks: input.durationWeeks,
    companies: [{ ...company, capacityLevel: quote.toLevel, capacityUpgradeWeek: week }],
  }).companies[0]!
  const entry = LedgerEntrySchema.parse({
    txId: `tech_capacity_${company.companyId}_l${quote.toLevel}`,
    companyId: company.companyId, week, day: 1, cause: `IT capacity level ${quote.toLevel}`,
    lines: [{ account: TECH_EXPENSE_ACCOUNT, debit: quote.costVnd, credit: 0 }, { account: 'cash', debit: 0, credit: quote.costVnd }],
  })
  return { company: TechCompanyStateSchema.parse(upgraded), cashVnd: cashVnd - quote.costVnd, costVnd: quote.costVnd, entry }
}
