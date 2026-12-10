import { z } from 'zod'
import {
  CommandSchema, MoneyVndSchema, OwnerMatchStateSchema, PublicContentSchema,
  RiskPublicTargetSchema, WeeklyReportSchema, mulDivFloor,
  type Command, type CommandValidationResult, type OnlineChannelKind, type Rng, type RiskContent,
} from '@tc/contracts'
import type { legalTargets } from '../risk/intelligence.ts'
import { npcParams } from './utility-v2.ts'

const InputSchema = z.strictObject({
  state: OwnerMatchStateSchema, content: PublicContentSchema,
  previousReport: WeeklyReportSchema.optional(),
  baseCommands: z.array(CommandSchema).max(50),
  // Authoritative headroom AFTER baseCommands and all mandatory obligations, not opening cash.
  cashHeadroomVnd: MoneyVndSchema,
  cardObservation: z.strictObject({ round: z.number().int().min(1).max(52),
    shelfValueSold: MoneyVndSchema, marketShareBps: z.number().int().min(0).max(10_000) }).optional(),
  cardTuning: PublicContentSchema.shape.npcCardTuning.unwrap()
    .partial({ cashBufferWeeks: true, tieBreak: true, defenseBandThresholds: true }).optional(),
})
const TargetPickerSchema = z.strictObject({
  targets: z.array(z.strictObject({ companyId: RiskPublicTargetSchema.shape.companyId,
    defenseBand: RiskPublicTargetSchema.shape.defenseBand, exposures: RiskPublicTargetSchema.shape.exposures })).max(7),
  hiddenCount: z.number().int().min(0).max(7),
})
export type NpcChannelRiskInput = z.infer<typeof InputSchema>
export type NpcChannelRiskAccess = {
  /** Bind the SAME cumulative draft validator used for human commands; do not accept candidates independently. */
  validate: (commands: Command[]) => CommandValidationResult
  /** Bind risk/intelligence.ts legalTargets on the authoritative opening snapshot; never pass that snapshot to the policy. */
  legalTargets: (cardId: RiskContent['cards'][number]['id']) => ReturnType<typeof legalTargets>
}
const byId = (a: { id: string }, b: { id: string }) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0
const checkedMoney = (value: bigint) => {
  if (value < 0n || value > BigInt(Number.MAX_SAFE_INTEGER)) throw new RangeError('NPC channel/risk money overflow')
  return value
}

const PolicyInputSchema = InputSchema.omit({ state: true, content: true })

/** Public/owner inputs only; returns additions to baseCommands, with no registry or round side effects. */
export function decideChannelRiskCommands(input: NpcChannelRiskInput, rng: Rng, access: NpcChannelRiskAccess): Command[] {
  return decide(InputSchema.parse(input), rng, access)
}

/** Internal composition seam; owner and whitelisted public projections have already been parsed. */
export function decideChannelRiskCommandsValidated(input: NpcChannelRiskInput, rng: Rng, access: NpcChannelRiskAccess): Command[] {
  const { state, content, ...policy } = input
  return decide({ state, content, ...PolicyInputSchema.parse(policy) }, rng, access)
}

function decide(input: NpcChannelRiskInput, rng: Rng, access: NpcChannelRiskAccess): Command[] {
  const { state, content, previousReport, baseCommands, cashHeadroomVnd, cardTuning, cardObservation } = input
  const company = state.company
  if (state.phase !== 'PREPARE' || company.profile === 'PLAYER' || !company.regionId || !company.categoryId) return []
  if (previousReport && (previousReport.companyId !== company.id || previousReport.matchId !== state.matchId
    || previousReport.round !== state.round - 1)) throw new Error('NPC report must be its own previous week')
  if (cardObservation && cardObservation.round !== state.round - 1) throw new Error('NPC card observation must be its own previous week')
  if (state.contentVersion !== content.contentVersion) throw new Error('NPC content version mismatch')
  const commands: Command[] = []
  const safetyWeeks = BigInt(npcParams(company.profile).safetyWeeks)
  const fixed = BigInt(content.regions.find(row => row.id === company.regionId)?.weeklyRentVnd ?? 0)
    + company.workforce.reduce((sum, row) => sum + BigInt(row.headcount) * BigInt(row.weeklyWageVnd), 0n)
    + (state.channels?.retailSites.filter(row => row.status !== 'CLOSED')
      .reduce((sum, row) => sum + BigInt(row.weeklyFixedCashCostVnd), 0n) ?? 0n)
    + (state.channels?.onlineChannels.filter(row => row.status !== 'CLOSED').reduce((sum, row) =>
      sum + BigInt(content.channels?.onlineChannels.find(channel => channel.kind === row.kind)?.weeklyFixedVnd ?? 0), 0n) ?? 0n)
  const unknownFixed = state.channels?.onlineChannels.some(row => row.status !== 'CLOSED'
    && content.channels?.onlineChannels.find(channel => channel.kind === row.kind)?.weeklyFixedVnd == null)
  let remaining = unknownFixed ? 0n : BigInt(cashHeadroomVnd) - safetyWeeks * checkedMoney(fixed)
  const offer = (command: Command, reservation = 0n): boolean => {
    if (baseCommands.length + commands.length >= 50 || reservation > (remaining > 0n ? remaining : 0n)) return false
    const parsed = CommandSchema.safeParse(command)
    if (!parsed.success) return false
    const draft = [...baseCommands, ...commands, parsed.data]
    const result = access.validate(structuredClone(draft))
    if (result.rejected.length || result.accepted.length !== draft.length
      || result.accepted.some((row, index) => row.companyId !== company.id
        || JSON.stringify(row.command) !== JSON.stringify(draft[index]))) return false
    commands.push(parsed.data)
    remaining -= reservation
    return true
  }
  const skus = content.skus.filter(row => row.categoryId === company.categoryId).sort(byId)
  const channels = content.channels
  const own = state.channels
  const startDay = (state.round - 1) * 7 + 1
  const landedCost = (skuId: string) => {
    const offers = content.suppliers.flatMap(row => row.offers).filter(row => row.skuId === skuId)
    return offers.length ? checkedMoney(BigInt(Math.min(...offers.map(row => row.unitCostVnd)))
      + BigInt(content.logisticsPerPackVnd ?? 300)) : null
  }
  const weeklyPacks = (sku: typeof skus[number]) => {
    const observed = previousReport?.clusterSku.filter(row => row.skuId === sku.id)
    const audience = content.regions.find(row => row.id === company.regionId)?.households ?? 0
    const demand = observed?.length ? observed.reduce((sum, row) => sum + BigInt(row.shelfSold), 0n)
      : BigInt(Math.floor(audience / sku.pack.standardUnits / skus.length))
    const picking = company.workforce.filter(row => row.role === 'warehouse' && row.effectiveDay <= startDay)
      .reduce((sum, row) => sum + BigInt(row.headcount) * BigInt(content.roles.find(role => role.role === 'warehouse')!.dailyCapacity) * 7n, 0n)
    const storage = BigInt(Math.floor(company.warehouseCapacityUnits / sku.pack.capacityUnits / skus.length))
    // shortcut: public households proxy weekly buyers; quarter-share covers the existing four-way equal mix until channel demand is reported.
    return [checkedMoney(demand), picking / BigInt(skus.length), storage].reduce((min, value) => value < min ? value : min) / 4n
  }
  const onlineContribution = (kind: OnlineChannelKind, sku: typeof skus[number]) => {
    const row = channels?.onlineChannels.find(channel => channel.kind === kind)
    const cost = landedCost(sku.id)
    if (!row || cost === null || Object.values(row.fulfilment).some(value => value === null)) return 0n
    const orders = own?.onlineOrders.filter(order => order.kind === kind && order.dispatchedDay !== null
      && order.dispatchedDay >= startDay - 7 && order.dispatchedDay < startDay
      && order.lines.length === 1 && order.lines[0]!.skuId === sku.id) ?? []
    // No own basket history: use 1 pack/order, the smallest basket content permits, never standardUnits packs.
    const basket = BigInt(orders.length ? Math.min(...orders.map(order => order.lines[0]!.qty)) : 1)
    const gross = checkedMoney(BigInt(mulDivFloor(sku.shelfPriceVnd, company.policies.priceIndexBps, 10_000)) * basket)
    const fee = gross * BigInt(row.kind === 'MARKETPLACE' ? row.platformFeeBps : row.paymentFeeBps) / 10_000n
    const f = row.fulfilment
    const returns = BigInt(f.returnRateBps!)
    const unit = (gross - fee) * (10_000n - returns) / 10_000n - cost * basket
      - BigInt(f.packingPerOrderVnd!) - BigInt(f.sellerShippingPerOrderVnd!)
      - BigInt(kind === 'D2C' ? f.newCustomerMarketingPerOrderVnd! : 0)
      - BigInt(f.returnHandlingPerOrderVnd!) * returns / 10_000n
    const contribution = unit * (orders.length ? BigInt(orders.length) : weeklyPacks(sku) / basket)
    checkedMoney(contribution < 0n ? -contribution : contribution)
    return contribution
  }
  const profitableOnline = (kind: OnlineChannelKind) => {
    const fixed = channels?.onlineChannels.find(row => row.kind === kind)?.weeklyFixedVnd
    if (fixed == null) return false
    const contribution = skus.filter(sku => channels!.onlineSkuEligibility.some(row => row.skuId === sku.id && row.onlineAllowed))
      .reduce((sum, sku) => {
        const value = onlineContribution(kind, sku)
        return sum + (value > 0n ? value : 0n)
      }, 0n)
    return checkedMoney(contribution) > BigInt(fixed)
  }
  const shelfContribution = (site: NonNullable<typeof channels>['retailSites'][number], sku: typeof skus[number]) => {
    const handling = content.categories.find(row => row.id === sku.categoryId)?.storage
    const cost = landedCost(sku.id)
    if (cost === null || !handling || !site.permittedHandling.includes(handling)) return 0n
    const siteCount = channels!.retailSites.filter(row => row.regionId === site.regionId).length
    const packs = [weeklyPacks(sku) / BigInt(siteCount), BigInt(Math.floor(site.shelfCapacityPacks / skus.length)),
      BigInt(Math.floor(site.dailyServiceCapacityPacks / skus.length)) * 7n].reduce((min, value) => value < min ? value : min)
    const contribution = packs * (BigInt(mulDivFloor(sku.shelfPriceVnd, company.policies.priceIndexBps, 10_000)) - cost)
    checkedMoney(contribution < 0n ? -contribution : contribution)
    return contribution
  }
  const profitableSite = (site: NonNullable<typeof channels>['retailSites'][number], fixed = site.weeklyFixedCashCostVnd) =>
    checkedMoney(skus.reduce((sum, sku) => {
      const value = shelfContribution(site, sku)
      return sum + (value > 0n ? value : 0n)
    }, 0n)) > BigInt(fixed)
  // shortcut: reports lack channel COGS/fees and the composer has no report history; two-week measured-loss suppression needs an owner-report contract.
  const onlineReady = (kind: OnlineChannelKind) => {
    const row = channels?.onlineChannels.find(channel => channel.kind === kind)
    return row && row.weeklyFixedVnd !== null && Object.values(row.fulfilment).every(value => value !== null)
  }
  const openKinds = new Set(own?.onlineChannels.filter(row => row.status === 'OPEN'
    && row.activationWeek <= state.round && onlineReady(row.kind)).map(row => row.kind))
  if (channels && own) {
    const eligible = skus.filter(sku => channels.onlineSkuEligibility.some(row => row.skuId === sku.id && row.onlineAllowed))
    for (const row of [...channels.onlineChannels].sort((a, b) => a.kind < b.kind ? -1 : 1)) {
      // Nulls are unresolved costs, never free fulfilment; this policy uses prepaid D2C, not unmeasured COD.
      if (!eligible.length || !onlineReady(row.kind) || !profitableOnline(row.kind) || row.weeklyFixedVnd === null
        || own.onlineChannels.some(channel => channel.kind === row.kind && channel.status !== 'CLOSED')
        || baseCommands.some(command => command.type === 'OPEN_ONLINE_CHANNEL' && command.kind === row.kind)
        || (row.buildDays > 0 && state.round >= (state.weeks ?? 12))) continue
      if (offer({ type: 'OPEN_ONLINE_CHANNEL', kind: row.kind }, BigInt(row.setupVnd) + safetyWeeks * BigInt(row.weeklyFixedVnd))
        && row.buildDays === 0) openKinds.add(row.kind)
    }
    if (state.round < (state.weeks ?? 12)) {
      const sites = channels.retailSites.filter(site => site.regionId === company.regionId
        && !own.retailSites.some(signed => signed.siteId === site.id)
        && !baseCommands.some(command => command.type === 'OPEN_RETAIL_SITE' && command.siteId === site.id))
        .sort((a, b) => a.weeklyFixedCashCostVnd - b.weeklyFixedCashCostVnd || a.openingCostVnd - b.openingCostVnd || byId(a, b))
      for (const site of sites) {
        if (!profitableSite(site)) continue
        if (offer({ type: 'OPEN_RETAIL_SITE', siteId: site.id, maxWeeklyRentVnd: site.weeklyRentVnd },
          BigInt(site.openingCostVnd) + safetyWeeks * BigInt(site.weeklyFixedCashCostVnd))) break
      }
    }
    for (const sku of skus) {
      const online = channels.onlineSkuEligibility.some(row => row.skuId === sku.id && row.onlineAllowed)
      const usable = new Set<OnlineChannelKind>()
      if (online) for (const kind of [...openKinds].sort()) {
        if (!profitableOnline(kind) || onlineContribution(kind, sku) <= 0n) continue
        const priceVnd = mulDivFloor(sku.shelfPriceVnd, company.policies.priceIndexBps, 10_000)
        if (own.onlinePrices.some(row => row.skuId === sku.id && row.kind === kind && row.priceVnd === priceVnd)
          || offer({ type: 'SET_ONLINE_PRICE', skuId: sku.id, kind, priceVnd })) usable.add(kind)
      }
      const handling = content.categories.find(row => row.id === sku.categoryId)?.storage
      const sites = own.retailSites.filter(row => row.status === 'OPEN' && row.activationWeek <= state.round)
        .flatMap(row => channels.retailSites.filter(site => site.id === row.siteId && handling && site.permittedHandling.includes(handling))
          .map(site => ({ site, fixed: row.weeklyFixedCashCostVnd })))
      const owned = sites.length > 0 && sites.every(({ site, fixed }) => profitableSite(site, fixed) && shelfContribution(site, sku) > 0n)
      // shortcut: equal shares among usable channels; replace with measured channel returns at the balance gate.
      const mix = { skuId: sku.id, gtBps: 0, ownedStoreBps: 0, marketplaceBps: 0, d2cBps: 0 }
      const keys: (keyof Omit<typeof mix, 'skuId'>)[] = ['gtBps']
      if (owned) keys.push('ownedStoreBps')
      if (usable.has('MARKETPLACE')) keys.push('marketplaceBps')
      if (usable.has('D2C')) keys.push('d2cBps')
      keys.forEach((key, index) => { mix[key] = Math.floor(10_000 / keys.length) + (index < 10_000 % keys.length ? 1 : 0) })
      const old = own.channelMix.find(row => row.skuId === sku.id)
      if (!old || Object.keys(mix).some(key => old[key as keyof typeof old] !== mix[key as keyof typeof mix])) offer({ type: 'SET_CHANNEL_MIX', ...mix })
    }
  }
  const risk = state.risk
  if (risk && content.risk) {
    const stockCost = checkedMoney(state.inventoryLots.filter(lot => lot.owner.kind === 'COMPANY' && lot.owner.companyId === company.id)
      .reduce((sum, lot) => sum + BigInt(lot.qty) * BigInt(lot.unitCostVnd) + BigInt(lot.costRemainderVnd), 0n)
      + (own?.ownedShelfLots.reduce((sum, lot) => sum + BigInt(lot.qty) * BigInt(lot.unitCostVnd) + BigInt(lot.costRemainderVnd), 0n) ?? 0n))
    const premium = stockCost * BigInt(content.risk.insurance.weeklyPremiumBpsOfAverageInventory) / 10_000n
    if (!risk.settings.peace && risk.settings.hazardsEnabled && !risk.insurance.enabled && stockCost > 0n
      && state.round < (state.weeks ?? 12) && !baseCommands.some(command => command.type === 'SET_INVENTORY_INSURANCE')) {
      offer({ type: 'SET_INVENTORY_INSURANCE', enabled: true }, premium)
    }
    const threshold = cardTuning?.costThresholdBps[company.profile]
    const share = cardObservation?.marketShareBps ?? previousReport?.kpi.marketShareBps
    const sold = cardObservation?.shelfValueSold ?? previousReport?.shelfValueSold
    const cardCash = remaining - BigInt(Math.max(0, (cardTuning?.cashBufferWeeks ?? 0) - Number(safetyWeeks))) * checkedMoney(fixed)
    if (threshold == null || !cardTuning || !share || sold == null || risk.settings.peace
      || !risk.settings.disruptionEnabled || state.round < content.risk.disruption.enabledFromRound
      || (risk.lastCardRound !== null && state.round - risk.lastCardRound < content.risk.disruption.attackerCooldownRounds)
      || baseCommands.some(command => command.type === 'PLAY_DISRUPTION_CARD')) return commands
    const choices: { command: Command; cost: number; score: bigint }[] = []
    for (const card of [...content.risk.cards].sort(byId)) {
      if (BigInt(card.costVnd) > cardCash || card.costVnd > mulDivFloor(company.cash, content.risk.disruption.attackerSpendCapBpsOfOpeningCash, 10_000)) continue
      for (const target of TargetPickerSchema.parse(access.legalTargets(card.id)).targets) {
        const rival = state.competitors.find(row => row.companyId === target.companyId)
        if (!rival?.marketShareBps || rival.regionId !== company.regionId || rival.categoryId !== company.categoryId) continue
        // GDD §7.5: estimate from public shares and OUR observed sell-out, never a rival's ledger or future RNG.
        const revenue = checkedMoney(BigInt(sold) * BigInt(rival.marketShareBps) / BigInt(share))
        const cut = 'throughputCutBps' in card ? card.throughputCutBps : 'capacityCutBps' in card ? card.capacityCutBps : 10_000
        const volumeBps = Math.min(content.risk.disruption.impactCapBpsOfAffectedWeeklyVolume, Math.floor(cut * card.days / 7))
        const damage = revenue * BigInt(volumeBps) * BigInt(content.risk.disruption.baseSuccessBps)
          * BigInt(cardTuning.defenseDamageBps[target.defenseBand]) / 10_000n ** 3n
        if (damage * 10_000n <= BigInt(card.costVnd) * BigInt(threshold)) continue
        const ownRank = 1 + state.competitors.filter(other => (other.marketShareBps ?? 0) > share).length
        const rivalRank = 1 + state.competitors.filter(other => (other.marketShareBps ?? 0) > rival.marketShareBps!).length
          + (share > rival.marketShareBps ? 1 : 0)
        choices.push({ command: { type: 'PLAY_DISRUPTION_CARD', cardId: card.id, targetCompanyId: target.companyId }, cost: card.costVnd,
          score: damage * BigInt(1 + Math.abs(ownRank - rivalRank)) })
      }
    }
    while (choices.length) {
      const best = choices.reduce((max, row) => row.score > max ? row.score : max, 0n)
      const ties = choices.filter(row => row.score === best)
      const chosen = ties[ties.length > 1 ? rng.nextInt(ties.length) : 0]!
      choices.splice(choices.indexOf(chosen), 1)
      if (offer(chosen.command, BigInt(chosen.cost))) break
    }
  }
  return commands
}
