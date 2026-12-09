import { z } from 'zod'
import {
  ChannelOpeningRulesSchema, CompanyIdSchema, IdSchema, LedgerEntrySchema, MatchChannelStateSchema,
  MoneyVndSchema, OpenRetailSiteCommandSchema, QtySchema, RegionIdSchema, RetailSiteContentSchema,
} from '@tc/contracts'
import type { LedgerEntry, MatchChannelState, RetailSiteState } from '@tc/contracts'
import { createRng, seedFor } from '../rng/index.ts'

const WeekSchema = z.number().int().min(1).max(52)
const ActivationWeekSchema = z.number().int().min(1).max(53)
const SeedSchema = z.number().int()
const StarSchema = z.number().int().min(0).max(3).nullable()
const HandlingSchema = RetailSiteContentSchema.shape.permittedHandling.element

// Gate facts come from the authoritative locked-week resolver; this module never reads technology state itself.
const CompanyGateSchema = z.strictObject({
  companyId: CompanyIdSchema,
  activeStars: z.strictObject({ DMS: StarSchema, ERP: StarSchema, TMS: StarSchema }),
  cashVnd: MoneyVndSchema, // cash not already reserved elsewhere
  staffAvailable: QtySchema, staffRequired: QtySchema, // staff per site is to measure: explicit input
  requiredHandling: z.array(HandlingSchema).max(4),
})
const BidSchema = OpenRetailSiteCommandSchema.omit({ type: true }).extend({ companyId: CompanyIdSchema })

export type SiteRejection =
  | 'UNKNOWN_SITE' | 'REGION_CLOSED' | 'SITE_TAKEN' | 'RENT_ABOVE_CEILING'
  | 'TECH_GATE' | 'FUNDS' | 'STAFF' | 'STORAGE'
export type SiteOpeningInput = {
  seed: number; week: number
  rules: z.input<typeof ChannelOpeningRulesSchema>
  sites: readonly z.input<typeof RetailSiteContentSchema>[]
  openRegionIds: readonly string[]
  state: MatchChannelState
  companies: readonly z.input<typeof CompanyGateSchema>[]
  bids: readonly z.input<typeof BidSchema>[]
}
export type SiteOpeningResult = {
  state: MatchChannelState; entries: LedgerEntry[]
  signed: { companyId: string; siteId: string; weeklyRentVnd: number; activationWeek: number }[]
  rejected: { companyId: string; siteId: string; reason: SiteRejection }[]
  // Contest losers: the whole reservation (opening capex) goes back to the company.
  released: { companyId: string; siteId: string; amountVnd: number }[]
}

function safe(value: bigint): number {
  if (value < 0n || value > BigInt(Number.MAX_SAFE_INTEGER)) throw new RangeError('Site arithmetic overflow')
  return Number(value)
}
const byKey = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0)

/**
 * Resolves one lock's OPEN_RETAIL_SITE bids. Gates (DMS2+ERP2+TMS2, funds, staff, storage) apply to new openings only.
 * Uncontested sites sign at the catalogue rent; a contested site goes to the highest committed rent
 * (seed-rotated on ties) and the winner signs at its own committed rent (first price).
 */
export function resolveSiteOpenings(input: SiteOpeningInput): SiteOpeningResult {
  const seed = SeedSchema.parse(input.seed)
  const week = WeekSchema.parse(input.week)
  const rules = ChannelOpeningRulesSchema.parse(input.rules)
  const sites = input.sites.map(s => RetailSiteContentSchema.parse(s))
  if (new Set(sites.map(s => s.id)).size !== sites.length) throw new Error('Duplicate site id')
  const openRegionIds = input.openRegionIds.map(r => RegionIdSchema.parse(r))
  const state = MatchChannelStateSchema.parse(input.state)
  const companies = input.companies.map(c => CompanyGateSchema.parse(c))
  const bids = input.bids.map(b => BidSchema.parse(b))
  const result = resolveSiteOpeningsValidated({ seed, week, rules, sites, openRegionIds, state, companies, bids })
  return { ...result, state: MatchChannelStateSchema.parse(result.state) }
}

/** Internal engine transition; catalogue and channel history have already crossed their validation boundaries. */
export function resolveSiteOpeningsValidated(input: SiteOpeningInput): SiteOpeningResult {
  const seed = SeedSchema.parse(input.seed)
  const week = WeekSchema.parse(input.week)
  const state = input.state
  const need = input.rules.ownedStore.requiredActiveStars
  const sites = new Map(input.sites.map(s => [s.id, s]))
  if (sites.size !== input.sites.length) throw new Error('Duplicate site id')
  const regions = new Set(input.openRegionIds)
  const gates = new Map(input.companies.map(c => CompanyGateSchema.parse(c)).map(c => [c.companyId, c]))
  const taken = new Set(state.companies.flatMap(c => c.retailSites.filter(s => s.status !== 'CLOSED').map(s => s.siteId)))
  const bids = input.bids.map(b => BidSchema.parse(b)).sort((a, b) => byKey(a.siteId, b.siteId) || byKey(a.companyId, b.companyId))
  if (new Set(bids.map(b => `${b.companyId}:${b.siteId}`)).size !== bids.length) throw new Error('Duplicate site bid')

  const rejected: SiteOpeningResult['rejected'] = []
  const reserved = new Map<string, bigint>()
  const valid: (typeof bids[number] & { site: ReturnType<typeof RetailSiteContentSchema.parse> })[] = []
  for (const bid of bids) {
    const site = sites.get(bid.siteId)
    const gate = gates.get(bid.companyId)
    const company = state.companies.find(c => c.companyId === bid.companyId)
    if (!gate || !company) throw new Error('Unknown bidding company')
    const reject = (reason: SiteRejection) => { rejected.push({ companyId: bid.companyId, siteId: bid.siteId, reason }) }
    if (!site) { reject('UNKNOWN_SITE'); continue }
    if (!regions.has(site.regionId)) { reject('REGION_CLOSED'); continue }
    if (taken.has(site.id)) { reject('SITE_TAKEN'); continue }
    if (bid.maxWeeklyRentVnd < site.weeklyRentVnd) { reject('RENT_ABOVE_CEILING'); continue }
    if ((['DMS', 'ERP', 'TMS'] as const).some(f => (gate.activeStars[f] ?? 0) < need[f])) { reject('TECH_GATE'); continue }
    if (gate.staffAvailable < gate.staffRequired) { reject('STAFF'); continue }
    if (gate.requiredHandling.some(h => !site.permittedHandling.includes(h))) { reject('STORAGE'); continue }
    const total = (reserved.get(bid.companyId) ?? 0n) + BigInt(site.openingCostVnd)
    if (total > BigInt(gate.cashVnd)) { reject('FUNDS'); continue }
    reserved.set(bid.companyId, total)
    valid.push({ ...bid, site })
  }

  const signed: SiteOpeningResult['signed'] = []
  const released: SiteOpeningResult['released'] = []
  const entries: LedgerEntry[] = []
  const added = new Map<string, RetailSiteState[]>()
  const committedStaff = new Map<string, bigint>()
  for (const siteId of [...new Set(valid.map(b => b.siteId))]) {
    const contenders = valid.filter(b => b.siteId === siteId).filter(bid => {
      const gate = gates.get(bid.companyId)!
      if ((committedStaff.get(bid.companyId) ?? 0n) + BigInt(gate.staffRequired) <= BigInt(gate.staffAvailable)) return true
      rejected.push({ companyId: bid.companyId, siteId, reason: 'STAFF' })
      released.push({ companyId: bid.companyId, siteId, amountVnd: bid.site.openingCostVnd })
      return false
    })
    if (!contenders.length) continue
    const top = Math.max(...contenders.map(b => b.maxWeeklyRentVnd))
    const tied = contenders.filter(b => b.maxWeeklyRentVnd === top) // already companyId-sorted
    const winner = contenders.length === 1 ? contenders[0]
      : tied[createRng(seedFor(seed, `site-contest:${siteId}`, week)).nextInt(tied.length)]
    committedStaff.set(winner.companyId, (committedStaff.get(winner.companyId) ?? 0n) + BigInt(gates.get(winner.companyId)!.staffRequired))
    const site = winner.site
    const rent = contenders.length === 1 ? site.weeklyRentVnd : winner.maxWeeklyRentVnd
    const fixed = safe(BigInt(site.weeklyFixedCashCostVnd) - BigInt(site.weeklyRentVnd) + BigInt(rent))
    added.set(winner.companyId, [...(added.get(winner.companyId) ?? []), {
      siteId, companyId: winner.companyId, status: 'BUILDING', signedWeek: week, activationWeek: week + 1,
      closedWeek: null, openingCostVnd: site.openingCostVnd, weeklyRentVnd: rent, weeklyFixedCashCostVnd: fixed,
    }])
    signed.push({ companyId: winner.companyId, siteId, weeklyRentVnd: rent, activationWeek: week + 1 })
    if (site.openingCostVnd > 0) {
      entries.push(LedgerEntrySchema.parse({
        txId: IdSchema.parse(`site-open-${winner.companyId}-${siteId}-w${week}`), companyId: winner.companyId, week, day: 1,
        cause: 'Retail site opening capex',
        lines: [{ account: 'fixed_asset', debit: site.openingCostVnd, credit: 0 }, { account: 'cash', debit: 0, credit: site.openingCostVnd }],
      }))
    }
    for (const loser of contenders) {
      if (loser !== winner) released.push({ companyId: loser.companyId, siteId, amountVnd: loser.site.openingCostVnd })
    }
  }
  const next = {
    companies: state.companies.map(c => added.has(c.companyId) ? {
      ...c, retailSites: [...c.retailSites.filter(s => !added.get(c.companyId)!.some(row => row.siteId === s.siteId)), ...added.get(c.companyId)!],
    } : c),
  }
  if (next.companies.some(c => c.retailSites.length > 1000)) MatchChannelStateSchema.parse(next)
  return { state: next, entries, signed, rejected, released }
}

/** BUILDING sites whose activation week has arrived become OPEN. Needs no technology: downgrades never close sites. */
export function activateSites(input: MatchChannelState, week: number): MatchChannelState {
  const state = MatchChannelStateSchema.parse(input)
  return activateSitesValidated(state, week)
}

/** Internal engine transition on an already validated channel slice. */
export function activateSitesValidated(state: MatchChannelState, week: number): MatchChannelState {
  const w = ActivationWeekSchema.parse(week)
  return {
    companies: state.companies.map(c => ({
      ...c, retailSites: c.retailSites.map(s => s.status === 'BUILDING' && s.activationWeek <= w ? { ...s, status: 'OPEN' as const } : s),
    })),
  }
}

/** Rent posts separately so it is never counted again in the remaining channel fixed cost. */
export function weeklySiteCosts(input: MatchChannelState, week: number): LedgerEntry[] {
  return weeklySiteCostsValidated(MatchChannelStateSchema.parse(input), week)
}

/** Internal engine costs on an already validated channel slice. */
export function weeklySiteCostsValidated(state: MatchChannelState, week: number): LedgerEntry[] {
  const w = WeekSchema.parse(week)
  return state.companies.flatMap(c => {
    const open = c.retailSites.filter(s => s.status === 'OPEN' && s.activationWeek <= w)
    const rent = open.reduce((sum, s) => sum + BigInt(s.weeklyRentVnd), 0n)
    const other = open.reduce((sum, s) => sum + BigInt(s.weeklyFixedCashCostVnd) - BigInt(s.weeklyRentVnd), 0n)
    const total = rent + other
    if (total === 0n) return []
    const lines = [
      ...(rent > 0n ? [{ account: 'rent' as const, debit: safe(rent), credit: 0 }] : []),
      ...(other > 0n ? [{ account: 'channel_fees' as const, debit: safe(other), credit: 0 }] : []),
      { account: 'cash' as const, debit: 0, credit: safe(total) },
    ]
    return [LedgerEntrySchema.parse({
      txId: IdSchema.parse(`site-fixed-${c.companyId}-w${w}`), companyId: c.companyId, week: w, day: 1,
      cause: 'Retail site weekly fixed cost', lines,
    })]
  })
}

/** Closing refuses remaining shelf stock and writes off the asset's full carrying value (no Beta depreciation). */
export function closeSite(input: MatchChannelState, companyId: string, siteId: string, week: number): { state: MatchChannelState; entries: LedgerEntry[] } {
  const result = closeSiteValidated(MatchChannelStateSchema.parse(input), companyId, siteId, week)
  return { ...result, state: MatchChannelStateSchema.parse(result.state) }
}

/** Internal engine transition; stock checks and generated postings remain authoritative. */
export function closeSiteValidated(state: MatchChannelState, companyId: string, siteId: string, week: number): { state: MatchChannelState; entries: LedgerEntry[] } {
  const w = WeekSchema.parse(week)
  const company = state.companies.find(c => c.companyId === companyId)
  const site = company?.retailSites.find(s => s.siteId === siteId)
  if (!company || !site || site.status === 'CLOSED') throw new Error('Site is not owned or already closed')
  if (company.ownedShelfLots.some(l => l.location.siteId === siteId && l.qty > 0)) throw new Error('Site still holds stock')
  return {
    state: {
      companies: state.companies.map(c => c !== company ? c : {
        ...c, retailSites: c.retailSites.map(s => s === site ? { ...s, status: 'CLOSED' as const, closedWeek: Math.max(w, s.signedWeek) } : s),
      }),
    },
    entries: site.openingCostVnd > 0 ? [LedgerEntrySchema.parse({
      txId: IdSchema.parse(`site-close-${companyId}-${siteId}-w${w}`), companyId, week: w, day: 1,
      cause: 'Retail site closing write-off',
      lines: [{ account: 'channel_fees', debit: site.openingCostVnd, credit: 0 }, { account: 'fixed_asset', debit: 0, credit: site.openingCostVnd }],
    })] : [],
  }
}
