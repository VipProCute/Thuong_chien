import { TechCommandSchema, type Command, type Content, type MatchConfig, type MatchState, type WeeklyReport } from '@tc/contracts'
import { riskFixedReserve, techEffects, validateCommands } from '@tc/sim-core'
import { service2Player } from './service2-player.ts'
import { paidTechStep } from './tech-player.ts'

export const b4Portfolio = [
  { productId: 'vin_dms', stars: 1 }, { productId: 'vin_erp', stars: 1 },
  { productId: 'vin_wms', stars: 2 }, { productId: 'vin_tms', stars: 2 },
] as const
export type B4Schedule = Record<number, Command[]>
export const b4RunKey = (seat: string, seed: number, shift = 0) => `${seat}|${seed}|${shift}`

/** Fixed order, never ROI-dependent; replay uses the base's exact commands and weeks. */
export function b4EquippedPlayer(state: MatchState, content: Content, config: MatchConfig,
  previous?: WeeklyReport, coverDays = 14, replay?: Command[]) {
  const player = state.companies.find(row => row.profile === 'PLAYER')!
  const commands = service2Player(state, content, previous, coverDays)
  let tech = state.techState!.companies.find(row => row.companyId === player.id)!
  const catalogue = content.tech!
  const ctx = { seed: config.seed, content: catalogue, durationWeeks: state.techState!.durationWeeks,
    business: { company: player, content, channels: state.channelsState?.companies.find(row => row.companyId === player.id) } }
  const upkeep = (slice: typeof tech) => slice.products.filter(row => row.equipped).reduce((sum, row) => sum
    + BigInt(catalogue.families.find(family => family.id === row.familyId)!.stars[row.stars - 1]!.weeklyFeeVnd), 0n)
  const wages = player.workforce.reduce((sum, row) => sum + BigInt(row.headcount) * BigInt(row.weeklyWageVnd), 0n)
  const pending = state.purchaseOrders.filter(row => row.companyId === player.id)
    .reduce((sum, row) => sum + BigInt(row.qty) * BigInt(row.unitCostVnd), 0n)
  const due = state.payables.filter(row => row.companyId === player.id && row.dueDay <= state.round * 7)
    .reduce((sum, row) => sum + BigInt(row.outstandingVnd), 0n)
  let remaining = BigInt(player.cash) - riskFixedReserve(state, player, content) - due - upkeep(tech) - 2n * wages - pending
  for (const command of commands) {
    if (command.type === 'PLACE_PO') {
      const offer = content.suppliers.find(row => row.id === command.supplierId)!.offers.find(row => row.skuId === command.skuId)!
      remaining -= BigInt(command.qty) * BigInt(offer.unitCostVnd)
    } else if (command.type === 'HIRE') {
      const wage = state.hrmsState?.companies.find(row => row.companyId === player.id)?.wagePolicies
        .find(row => row.role === command.role && row.regionId === player.regionId)?.weeklyVnd
        ?? content.regions.find(row => row.id === player.regionId)?.baseWeeklyWageVndByRole?.[command.role]
        ?? content.roles.find(row => row.role === command.role)!.baseWeeklyWageVnd
      remaining -= BigInt(command.count) * (BigInt(content.operations?.hrms?.staffingRules.find(row => row.role === command.role)?.hireCostPerHeadVnd ?? 0) + 2n * BigInt(wage))
    }
  }
  const schedule: Command[] = []
  let failure = ''
  const buy = (input: Command) => {
    try {
      const command = TechCommandSchema.parse(input)
      if (remaining < 0n) throw new Error('Protected operating surplus exhausted')
      const step = paidTechStep(ctx, tech, command, Number(remaining))
      const cost = remaining - BigInt(step.cashVnd) + upkeep(step.company) - upkeep(tech)
      if (cost > remaining) throw new Error('Purchase plus upkeep exceeds protected operating surplus')
      const rejected = validateCommands(state, player.id, [...commands, command], content, config).rejected
      if (rejected.length) throw new Error(rejected.map(row => row.reason).join('; '))
      commands.push(command); schedule.push(command); remaining -= cost; tech = step.company
      return true
    } catch (error) { failure = error instanceof Error ? error.message : String(error); return false }
  }
  if (replay !== undefined) {
    for (const command of replay) if (!buy(command)) break
  } else {
    for (;;) {
      const target = b4Portfolio.find(target => (tech.products.find(row => row.productId === target.productId)?.stars ?? 0) < target.stars)
      if (!target) break
      const owned = tech.products.find(row => row.productId === target.productId)
      const offer = tech.shop.offers.find(row => row.status === 'AVAILABLE' && row.productId === target.productId)
      if (offer?.status === 'AVAILABLE') {
        if (!buy({ type: 'BUY_OFFER', offerId: offer.offerId, equip: true })) break
        continue
      }
      if (!owned && (target.productId === 'vin_dms' || target.productId === 'vin_erp')) {
        if (!buy({ type: 'BUY_DIRECT_ACTIVE', productId: target.productId, equip: true })) break
        continue
      }
      const focus = owned ? target.productId : null
      if (tech.shop.focusProductId !== focus && !buy({ type: 'SET_TECH_FOCUS', productId: focus })) break
      if (tech.shop.rerollsUsed >= catalogue.rules.maxRerollsPerWeek) { failure = 'Awaiting a legal offer'; break }
      if (!buy({ type: 'REROLL_SHOP' })) break
    }
  }
  return { commands, schedule, failure, complete: b4Portfolio.every(target => tech.products.some(row => row.productId === target.productId
    && row.stars === target.stars && row.equipped)) }
}

// Read opening equipment: draft purchases only become effective the following week.
export function b4Equipment(state: MatchState, content: Content, config: MatchConfig) {
  const player = state.companies.find(row => row.profile === 'PLAYER')!
  const tech = state.techState!.companies.find(row => row.companyId === player.id)!
  return techEffects({ seed: config.seed, content: content.tech!, durationWeeks: state.techState!.durationWeeks,
    business: { company: player, content, channels: state.channelsState?.companies.find(row => row.companyId === player.id) } }, tech)
}
