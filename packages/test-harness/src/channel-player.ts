import { MAX_COMMAND_QTY, mulDivFloor, type Command, type Content, type MatchState, type OnlineChannelContent, type OwnerOnlineOrder, type TechCommand, type TechOwnedProduct, type WeeklyReport } from '@tc/contracts'
import { applyTechCommand, techEffects, type TechContext } from '@tc/sim-core'
import { applySupplyPassiveEffects, type SupplyEffectBases } from '../../sim-core/src/tech/supply.ts'
import { getResearchOwnerView } from '../../sim-core/src/tech/data.ts'
import { playerCommands } from './match.ts'
import { servicePlayer } from './service-player.ts'

export type ChannelBuild = 'gt-only' | 'gt-owned' | 'cluster-chain' | 'hybrid' | 'replace-one' | 'chain' | 'gt-marketplace' | 'gt-d2c'
export type CanonicalChannelBuild = Exclude<ChannelBuild, 'chain'>

export const canonicalChannelBuild = (build: ChannelBuild): CanonicalChannelBuild => build === 'chain' ? 'replace-one' : build

export type OnlinePolicyHistory = Map<string, { orders: bigint; packs: bigint; cogsVnd: bigint; newCustomers: bigint; firstDay: number }>
export type OnlinePolicyDecision = { openingRejection: 'no-tech' | 'no-surplus' | 'cash' | 'forecast' | null; admittedSkus: string[] }

/** The caller records each finalized owner order once, before the engine prunes its snapshots. */
export function recordOnlineHistory(history: OnlinePolicyHistory, orders: readonly OwnerOnlineOrder[]): void {
  for (const order of orders) {
    if (!order.transitLots || order.status === 'CANCELLED') continue
    for (const line of order.lines) {
      const key = `${order.kind}:${line.skuId}`
      const row = history.get(key) ?? { orders: 0n, packs: 0n, cogsVnd: 0n, newCustomers: 0n, firstDay: order.placedDay }
      row.orders++; row.packs += BigInt(line.qty)
      row.cogsVnd += order.transitLots.filter(lot => lot.skuId === line.skuId)
        .reduce((sum, lot) => sum + BigInt(lot.qty) * BigInt(lot.unitCostVnd) + BigInt(lot.costRemainderVnd), 0n)
      row.newCustomers += order.fees.marketingVnd > 0 ? 1n : 0n
      row.firstDay = Math.min(row.firstDay, order.placedDay)
      history.set(key, row)
    }
  }
}

function forecastContribution(terms: OnlineChannelContent, priceVnd: number, cost: bigint, admin: number,
  history: ReturnType<OnlinePolicyHistory['get']>) {
  const f = terms.fulfilment
  const packs = history?.packs ?? 1n, orders = history?.orders ?? 1n
  if (Object.values(f).some(value => value === null)) return { net: 0n, packs }
  const returns = BigInt(f.returnRateBps!)
  const feeBps = terms.kind === 'D2C' ? terms.paymentFeeBps : terms.platformFeeBps
  const gross = BigInt(priceVnd) * packs
  const fee = (gross * BigInt(feeBps) + 9999n) / 10_000n
  const variable = (BigInt(f.packingPerOrderVnd!) + BigInt(f.sellerShippingPerOrderVnd!) + BigInt(admin)) * orders
    + (terms.kind === 'D2C' ? BigInt(f.newCustomerMarketingPerOrderVnd!) * (history?.newCustomers ?? 1n) : 0n)
  // Before evidence, assume one pack/new customer and no recovery; observed orders support actual lot COGS and returned inventory.
  const net = (gross - fee) * (10_000n - returns) - (history?.cogsVnd ?? cost) * (history ? 10_000n - returns : 10_000n)
    - variable * 10_000n - BigInt(f.returnHandlingPerOrderVnd!) * returns * orders
  return { net, packs }
}

/** Baseline replenishment plus one regional store and a marketplace, using only public/owner facts. */
export function channelPlayer(state: MatchState, content: Content, previous?: WeeklyReport, build?: ChannelBuild,
  observation?: { history?: OnlinePolicyHistory; observe?: (decision: OnlinePolicyDecision) => void }): Command[] {
  const player = state.companies.find(row => row.profile === 'PLAYER')!
  const channels = state.channelsState?.companies.find(row => row.companyId === player.id)
  if (!content.channels || !channels || state.phase !== 'PREPARE') return playerCommands(state, content, previous)
  const catalogue = content.channels
  const arm = build && canonicalChannelBuild(build)
  const additive = arm === 'gt-owned' || arm === 'cluster-chain' || arm === 'hybrid'
  const onlineOnly = arm === 'gt-marketplace' || arm === 'gt-d2c'
  const commands: Command[] = []
  const wages = player.workforce.reduce((sum, row) => sum + BigInt(row.headcount) * BigInt(row.weeklyWageVnd), 0n)
  const payables = state.payables.filter(row => row.companyId === player.id && row.dueDay <= state.round * 7)
    .reduce((sum, row) => sum + BigInt(row.outstandingVnd), 0n)
  const pending = state.purchaseOrders.filter(row => row.companyId === player.id)
    .reduce((sum, row) => sum + BigInt(row.qty) * BigInt(row.unitCostVnd), 0n)
  let fixed = BigInt(content.regions.find(row => row.id === player.regionId)?.weeklyRentVnd ?? 0)
    + channels.retailSites.filter(row => row.status !== 'CLOSED').reduce((sum, row) => sum + BigInt(row.weeklyFixedCashCostVnd), 0n)
  let unknownFixed = false
  for (const channel of channels.onlineChannels.filter(row => row.status !== 'CLOSED')) {
    const cost = catalogue.onlineChannels.find(row => row.kind === channel.kind)?.weeklyFixedVnd
    if (cost == null) unknownFixed = true
    else fixed += BigInt(cost)
  }
  let tech = state.techState?.companies.find(row => row.companyId === player.id)
  // These transitions never draw RNG; no match seed, future shop or hidden research enters the policy.
  const ctx: TechContext | undefined = tech && content.tech && state.techState ? {
    seed: 0, content: content.tech, durationWeeks: state.techState.durationWeeks,
    business: { company: player, content, channels: { companyId: player.id,
      retailSites: channels.retailSites, onlineChannels: channels.onlineChannels } },
  } : undefined
  const upkeep = () => tech?.products.filter(row => row.equipped).reduce((sum, row) =>
    sum + BigInt(content.tech!.families.find(family => family.id === row.familyId)!.stars[row.stars - 1]!.weeklyFeeVnd), 0n) ?? 0n
  let fees = upkeep()
  let remaining = unknownFixed ? -1n : BigInt(player.cash) - payables - pending - 2n * wages - fixed - fees
  let spent = 0n
  const equipment = tech && ctx ? techEffects(ctx, tech) : undefined
  const active = equipment?.activeProducts ?? []
  const needs = catalogue.openingRules.ownedStore.requiredActiveStars
  const handling = content.categories.find(row => row.id === player.categoryId)?.storage
  const sales = player.workforce.filter(row => row.role === 'sales' && row.effectiveDay <= (state.round - 1) * 7 + 1)
    .reduce((sum, row) => sum + row.headcount, 0)
  const signed = channels.retailSites.filter(row => row.status !== 'CLOSED')
  const committed = signed.reduce((sum, row) => sum + (catalogue.retailSites.find(site => site.id === row.siteId)?.staffRequired ?? 0), 0)
  const homeSites = catalogue.retailSites.filter(row => row.regionId === player.regionId && row.staffRequired !== undefined
    && handling && row.permittedHandling.includes(handling))
    .sort((a, b) => a.openingCostVnd - b.openingCostVnd || a.id.localeCompare(b.id))
  const routeStaff = additive ? content.startingWorkforce.sales : 0
  const legacySite = homeSites.find(row => row.id === `site_${player.regionId}`) ?? homeSites[0]
  const site = (arm === 'cluster-chain' || !signed.length) && content.regions.some(row => row.id === player.regionId && row.open)
    ? homeSites.find(row => ((arm && arm !== 'replace-one') || row.id === legacySite?.id) && (additive || row.staffRequired! <= sales)
      && (!build || !state.channelsState!.companies.some(company => company.retailSites.some(site => site.siteId === row.id && site.status !== 'CLOSED')))) : undefined
  const rights = (['dms', 'erp', 'tms'] as const).every(id => (active.find(row => row.familyId === id)?.stars ?? 0)
    >= needs[id === 'dms' ? 'DMS' : id === 'erp' ? 'ERP' : 'TMS'])
  const staffTarget = content.startingWorkforce.sales + (additive ? committed
    + (site && rights && state.round < (ctx?.durationWeeks ?? 52) ? site.staffRequired! : 0) : 0)
  const staffingContent = additive ? { ...content, startingWorkforce: { ...content.startingWorkforce, sales: staffTarget } } : content
  const hires = build ? servicePlayer({ companies: [{ ...player, cash: Number(remaining > 0n ? remaining + 2n * wages : 0n) }],
    inventoryLots: state.inventoryLots, purchaseOrders: state.purchaseOrders, round: state.round, hrmsState: state.hrmsState } as MatchState,
    staffingContent, previous, 14).filter(command => command.type === 'HIRE') : []
  let hiringReserve = 0n
  for (const hire of hires) {
    const rule = content.operations?.hrms?.staffingRules.find(row => row.role === hire.role)
    const wage = state.hrmsState?.companies.find(row => row.companyId === player.id)?.wagePolicies
      .find(row => row.regionId === player.regionId && row.role === hire.role)?.weeklyVnd
      ?? content.regions.find(row => row.id === player.regionId)?.baseWeeklyWageVndByRole?.[hire.role]
      ?? content.roles.find(row => row.role === hire.role)!.baseWeeklyWageVnd
    hiringReserve += BigInt(hire.count) * (BigInt(rule?.hireCostPerHeadVnd ?? 0) + 2n * BigInt(wage))
  }
  remaining -= hiringReserve
  const tryTech = (command: TechCommand): boolean => {
    if (!tech || !ctx || remaining < 0n) return false
    try {
      const step = applyTechCommand(ctx, tech, command, Number(remaining))
      const old = tech
      tech = step.company
      const nextFees = upkeep()
      const cost = remaining - BigInt(step.cashVnd)
      if (cost + nextFees - fees > remaining) { tech = old; return false }
      remaining -= cost + nextFees - fees
      spent += cost
      fees = nextFees
      commands.push(command)
      return true
    } catch {
      // Visible offers can be stale/ineligible; never buy around the authoritative lifecycle's gates.
      return false
    }
  }
  if (site && ctx && tech && state.round < ctx.durationWeeks) {
    for (const familyId of ['dms', 'erp', 'tms'] as const) {
      const required = needs[familyId === 'dms' ? 'DMS' : familyId === 'erp' ? 'ERP' : 'TMS']
      let owned: TechOwnedProduct | undefined = tech.products.filter(row => row.familyId === familyId)
        .sort((a, b) => Number(b.equipped) - Number(a.equipped) || b.stars - a.stars || a.productId.localeCompare(b.productId))[0]
      if (owned && !owned.equipped) tryTech({ type: 'EQUIP_TECH', productId: owned.productId, sellReplaced: false })
      if (owned && owned.stars >= required) continue
      const offer = tech.shop.offers.filter(row => row.status === 'AVAILABLE'
        && content.tech!.products.some(product => product.id === row.productId && product.familyId === familyId)
        && (!owned || row.productId === owned.productId) && row.targetStars <= required)
        .sort((a, b) => a.slot - b.slot)[0]
      if (offer?.status === 'AVAILABLE') tryTech({ type: 'BUY_OFFER', offerId: offer.offerId, equip: true })
      else if (!owned && familyId !== 'tms' && !tech.everOwnedActiveFamilies.includes(familyId)) {
        const product = content.tech!.products.filter(row => row.enabled && row.familyId === familyId
          && content.tech!.vendors.some(vendor => vendor.id === row.vendorId && vendor.enabled))
          .sort((a, b) => a.id.localeCompare(b.id))[0]
        if (product) tryTech({ type: 'BUY_DIRECT_ACTIVE', productId: product.id, equip: true })
      }
      owned = tech.products.find(row => row.familyId === familyId)
      if (owned && owned.stars < required && tech.shop.focusProductId !== owned.productId
        && !commands.some(row => row.type === 'SET_TECH_FOCUS')) tryTech({ type: 'SET_TECH_FOCUS', productId: owned.productId })
    }
    // The engine freezes opening rights before draft purchases; wait until the following week.
    if ((['dms', 'erp', 'tms'] as const).every(id => (active.find(row => row.familyId === id)?.stars ?? 0)
      >= needs[id === 'dms' ? 'DMS' : id === 'erp' ? 'ERP' : 'TMS'])
      && arm !== 'gt-only' && !onlineOnly && sales >= routeStaff + committed + site.staffRequired!
      && BigInt(site.openingCostVnd) + BigInt(site.weeklyFixedCashCostVnd) <= remaining) {
      commands.push({ type: 'OPEN_RETAIL_SITE', siteId: site.id, maxWeeklyRentVnd: site.weeklyRentVnd })
      remaining -= BigInt(site.openingCostVnd) + BigInt(site.weeklyFixedCashCostVnd)
      spent += BigInt(site.openingCostVnd)
      fixed += BigInt(site.weeklyFixedCashCostVnd)
    }
  }
  const eligible = catalogue.onlineSkuEligibility.filter(row => row.categoryId === player.categoryId && row.onlineAllowed
    && (!onlineOnly || player.categoryId !== 'C05' || row.packClass === 'LARGE'))
  // Paired experiment arms share prerequisite purchases, including the GT control, to isolate channel commands.
  if (build && eligible.length && tech && !tech.products.some(row => row.familyId === 'crm' && row.equipped)) {
    const owned = tech.products.find(row => row.familyId === 'crm')
    const offer = tech.shop.offers.find(row => row.status === 'AVAILABLE' && row.targetStars === 1
      && content.tech!.products.some(product => product.id === row.productId && product.familyId === 'crm'))
    if (owned) tryTech({ type: 'EQUIP_TECH', productId: owned.productId, sellReplaced: false })
    else if (offer?.status === 'AVAILABLE') tryTech({ type: 'BUY_OFFER', offerId: offer.offerId, equip: true })
  }
  if (onlineOnly) {
    const kind = arm === 'gt-marketplace' ? 'MARKETPLACE' : 'D2C'
    const terms = catalogue.onlineChannels.find(row => row.kind === kind)!
    const report = previous?.companyId === player.id && previous.round === state.round - 1 ? previous : undefined
    const day = (state.round - 1) * 7 + 1
    const lots = state.inventoryLots.filter(lot => lot.location.kind === 'WAREHOUSE' && lot.location.companyId === player.id)
    const delivered = channels.onlineOrders.filter(order => order.status === 'DELIVERED'
      && order.deliveredDay !== null && order.deliveredDay >= day - 7 && order.deliveredDay < day)
    const replenishment = report && { ...report, clusterSku: [...report.clusterSku, ...delivered.flatMap(order => order.lines.map(line => ({
      clusterId: content.clusters.find(row => row.regionId === player.regionId)!.id, skuId: line.skuId,
      delivered: 0, shelfSold: line.qty, warehouseStock: 0, shelfStock: 0, stockoutDays: 0,
    })))] }
    const operations = () => servicePlayer({ companies: [{ ...player, cash: Number(!unknownFixed && BigInt(player.cash) > spent + payables + fixed + fees
      ? BigInt(player.cash) - spent - payables - fixed - fees : 0n) }], inventoryLots: state.inventoryLots,
      purchaseOrders: state.purchaseOrders, round: state.round, hrmsState: state.hrmsState } as MatchState, content, replenishment, 14)
    const planned = operations()
    const procurement = planned.filter(row => row.type === 'PLACE_PO').reduce((sum, row) => sum + BigInt(row.qty)
      * BigInt(content.suppliers.find(supplier => supplier.id === row.supplierId)!.offers.find(offer => offer.skuId === row.skuId)!.unitCostVnd), 0n)
    const history: OnlinePolicyHistory = observation?.history ?? new Map()
    if (!observation?.history) recordOnlineHistory(history, channels.onlineOrders.filter(order =>
      order.status === 'RETURNED' || (order.status === 'REFUSED' && order.returnedDay !== null)
      || (order.status === 'DELIVERED' && order.settlement?.outstandingVnd === 0
        && order.settlement.dueDay < day && (terms.fulfilment.returnRateBps === 0
          || order.deliveredDay! + (terms.fulfilment.returnDelayDays ?? 0) < day))))
    let admin = 0
    if (content.techOperatingBases) {
      const bases: SupplyEffectBases = { processLossPacks: 0, theftLossPacks: 0, expiredLossPacks: 0,
        warehousePickCapacityPacks: 0, otherFulfilmentCapacityPacks: 0, variableFreightVnd: 0, fixedFreightVnd: 0,
        warehouseCostVnd: 0, variableAdminVnd: 0, fixedWagesVnd: 0, adminWorkloadUnits: 0, supplierDelayRiskBps: 0 }
      const effects = [...active.flatMap(product => {
        const family = content.tech!.families.find(row => row.id === product.familyId)!
        return family.kind === 'PASSIVE' ? family.stars[product.stars - 1]!.effects : []
      }), ...(equipment?.vendors.flatMap(vendor => vendor.effects) ?? [])]
        .filter(effect => ['admin_cost', 'admin_workload'].includes(effect.metric))
      const historyWeeks = effects.some(effect => effect.requires.minHistoryWeeks > 0) && state.researchState && content.research
        ? getResearchOwnerView(state.researchState, player.id, active.find(row => row.familyId === 'dwh')?.stars ?? null,
          content.research).history.filter(row => row.round < state.round).length : 0
      const paidApps = content.tech?.families.filter(family => family.kind === 'ACTIVE' && active.some(row => row.familyId === family.id)).length ?? 0
      const applicable = effects.filter(effect => effect.requires.minHistoryWeeks <= historyWeeks
        && effect.requires.minPaidActiveApps <= paidApps && effect.requires.equippedFamilyIds.every(id => active.some(row => row.familyId === id)))
      const apply = (values: Partial<SupplyEffectBases>) => content.tech
        ? applySupplyPassiveEffects({ effects: applicable, caps: content.tech.rules.caps, bases: { ...bases, ...values } }) : { ...bases, ...values }
      const seconds = apply({ adminWorkloadUnits: mulDivFloor(content.techOperatingBases.adminMinutesPerOrder, 60, 1) }).adminWorkloadUnits
      admin = apply({ variableAdminVnd: mulDivFloor(seconds, content.techOperatingBases.variableAdminVndPerMinute, 60) }).variableAdminVnd
    }
    let projectedContribution = 0n, hasSurplus = false
    const mixes = content.skus.filter(sku => sku.categoryId === player.categoryId).map(sku => {
      const stock = lots.filter(lot => lot.skuId === sku.id)
      const total = stock.reduce((sum, lot) => sum + BigInt(lot.qty), 0n)
      const durable = stock.filter(lot => lot.expiryDay >= day + 7 + 14).reduce((sum, lot) => sum + BigInt(lot.qty), 0n)
      const inbound = state.purchaseOrders.filter(po => po.companyId === player.id && po.skuId === sku.id)
        .reduce((sum, po) => sum + BigInt(po.qty), 0n)
      const capacity = BigInt(player.warehouseCapacityUnits) / BigInt(sku.pack.capacityUnits)
      const returns = channels.onlineOrders.flatMap(order => order.transitLots ?? []).filter(lot => lot.skuId === sku.id)
        .reduce((sum, lot) => sum + BigInt(lot.qty), 0n)
      const committed = state.gtOrders.filter(order => order.companyId === player.id && order.skuId === sku.id)
        .reduce((sum, order) => sum + BigInt(order.remainingQty), 0n)
      const observed = report?.clusterSku.filter(row => row.skuId === sku.id).reduce((sum, row) => sum + BigInt(row.shelfSold), 0n) ?? 0n
      const estimate = report?.clusterSku.filter(row => row.skuId === sku.id).reduce((sum, row) => {
        const days = BigInt(Math.max(1, 7 - row.stockoutDays))
        return sum + (BigInt(row.shelfSold) * 7n + days - 1n) / days
      }, 0n) || content.startingInventory.filter(lot => lot.skuId === sku.id).reduce((sum, lot) => sum + BigInt(lot.qty), 0n)
      const demand = estimate > BigInt(sku.pack.standardUnits) ? estimate : BigInt(sku.pack.standardUnits)
      const surplus = durable - committed - 2n * demand
      // Capacity also bounds this draft's POs, whose SKU mix can change after reserving online setup.
      const upper = (total + inbound > capacity ? total + inbound : capacity) + returns
      // Seven repeated daily fractions, including inbound/returned stock, must fit the opening surplus budget.
      let bps = eligible.some(row => row.skuId === sku.id) && surplus > 0n && upper > 0n
        ? Number(surplus * 10_000n / (7n * upper)) : 0
      hasSurplus ||= bps > 0
      // The engine fractions warehouse stock, not surplus or capacity; assume each day's offer sells before the next.
      let available = stock.filter(lot => lot.receivedDay <= day && lot.expiryDay >= day + (terms.fulfilment.deliveryDays ?? 0))
        .reduce((sum, lot) => sum + BigInt(lot.qty), 0n) - committed
      let weeklyPacks = 0n
      for (let weekday = 0; weekday < 7 && available > 0n; weekday++) {
        const offered = available * BigInt(bps) / 10_000n
        weeklyPacks += offered; available -= offered
      }
      const own = history.get(`${kind}:${sku.id}`)
      const weeklyDemand = own ? own.packs * 7n / BigInt(Math.max(7, day - own.firstDay)) : observed
      const expectedPacks = weeklyDemand < weeklyPacks ? weeklyDemand : weeklyPacks
      const priceVnd = mulDivFloor(sku.shelfPriceVnd, player.policies.priceIndexBps, 10_000)
      const cost = stock.filter(lot => lot.qty > 0 && lot.expiryDay >= day).reduce((max, lot) => {
        const unit = BigInt(lot.unitCostVnd) + (BigInt(lot.costRemainderVnd) + BigInt(lot.qty) - 1n) / BigInt(lot.qty)
        return unit > max ? unit : max
      }, 0n)
      const forecast = forecastContribution(terms, priceVnd, cost, admin, own)
      if (forecast.net <= 0n) bps = 0
      else if (bps) projectedContribution += expectedPacks * forecast.net / (forecast.packs * 10_000n)
      return { skuId: sku.id, bps, priceVnd }
    })
    const existing = channels.onlineChannels.find(row => row.kind === kind && row.status !== 'CLOSED')
    const ready = existing && existing.activationWeek <= state.round
    const gated = kind === 'D2C' && !(['dms', 'crm'] as const).every(id => active.some(product => product.familyId === id && product.stars >= 1))
    const remainingWeeks = Math.max(0, (ctx?.durationWeeks ?? 52) - Math.max(state.round,
      existing?.activationWeek ?? state.round + (kind === 'D2C' ? 1 : 0)) + 1)
    const resolved = terms.weeklyFixedVnd !== null && Object.values(terms.fulfilment).every(value => value !== null)
    const paysBack = remainingWeeks > 0 && resolved && projectedContribution * BigInt(remainingWeeks)
      >= BigInt(terms.weeklyFixedVnd!) * BigInt(remainingWeeks) + (existing ? 0n : BigInt(terms.setupVnd))
    const closing = Boolean(existing && (!paysBack || !mixes.some(row => row.bps > 0)))
    const affordable = resolved && BigInt(terms.setupVnd) + BigInt(terms.weeklyFixedVnd!) <= remaining - procurement
    const opening = !existing && !gated && paysBack && affordable && mixes.some(row => row.bps > 0)
    observation?.observe?.({ openingRejection: existing || opening ? null : gated ? 'no-tech'
      : !hasSurplus ? 'no-surplus' : !affordable && resolved ? 'cash' : 'forecast',
      admittedSkus: !closing && (existing || opening) && resolved ? mixes.filter(row => row.bps > 0).map(row => row.skuId) : [] })
    if (opening) {
      commands.push({ type: 'OPEN_ONLINE_CHANNEL', kind })
      spent += BigInt(terms.setupVnd); fixed += BigInt(terms.weeklyFixedVnd!)
    }
    for (const row of mixes) {
      const bps = !closing && resolved && (ready || (opening && kind === 'MARKETPLACE')) ? row.bps : 0
      if (bps && !channels.onlinePrices.some(price => price.kind === kind && price.skuId === row.skuId && price.priceVnd === row.priceVnd)) {
        commands.push({ type: 'SET_ONLINE_PRICE', kind, skuId: row.skuId, priceVnd: row.priceVnd })
      }
      const mix = { skuId: row.skuId, gtBps: 10_000 - bps, ownedStoreBps: 0,
        marketplaceBps: kind === 'MARKETPLACE' ? bps : 0, d2cBps: kind === 'D2C' ? bps : 0 }
      const old = channels.channelMix.find(old => old.skuId === row.skuId)
      if ((old || bps) && (!old || old.gtBps !== mix.gtBps || old.ownedStoreBps !== 0
        || old.marketplaceBps !== mix.marketplaceBps || old.d2cBps !== mix.d2cBps)) commands.push({ type: 'SET_CHANNEL_MIX', ...mix })
    }
    if (closing) {
      commands.push({ type: 'CLOSE_ONLINE_CHANNEL', kind })
      if (terms.weeklyFixedVnd !== null) fixed -= BigInt(terms.weeklyFixedVnd)
    }
    commands.push(...(opening || closing ? operations() : planned))
    return commands
  }
  const onlineKinds: ('MARKETPLACE' | 'D2C')[] = []
  let unresolvedOnline = false
  for (const row of catalogue.onlineChannels.filter(row => (!build || build === 'hybrid') && (build || row.kind === 'MARKETPLACE'))) {
    let online = channels.onlineChannels.some(channel => channel.kind === row.kind && channel.status !== 'CLOSED' && channel.activationWeek <= state.round)
    const gated = row.kind === 'D2C' && !(['dms', 'crm'] as const).every(id => active.some(product => product.familyId === id && product.stars >= 1))
    if (eligible.length && !gated && !(row.kind === 'D2C' && state.round === 52)
      && !channels.onlineChannels.some(channel => channel.kind === row.kind && channel.status !== 'CLOSED')
      && (row.weeklyFixedVnd === null || BigInt(row.setupVnd) + BigInt(row.weeklyFixedVnd) <= remaining)) {
      // Submit unresolved terms for real rejection diagnostics, never substitute a cost or assume opening succeeded.
      commands.push({ type: 'OPEN_ONLINE_CHANNEL', kind: row.kind })
      if (row.weeklyFixedVnd !== null) {
        online = row.kind === 'MARKETPLACE'
        spent += BigInt(row.setupVnd)
        fixed += BigInt(row.weeklyFixedVnd)
        remaining -= BigInt(row.setupVnd) + BigInt(row.weeklyFixedVnd)
      }
    }
    if (online) {
      onlineKinds.push(row.kind)
      unresolvedOnline ||= row.weeklyFixedVnd === null || Object.values(row.fulfilment).some(value => value === null)
    }
  }
  const ownedOpen = arm !== 'gt-only' && (!additive || sales >= routeStaff + committed)
    && channels.retailSites.some(row => (additive ? row.status === 'OPEN' : row.status !== 'CLOSED') && row.activationWeek <= state.round
      && catalogue.retailSites.some(site => site.id === row.siteId && handling && site.permittedHandling.includes(handling)))
  const allOpen = arm === 'cluster-chain' && ownedOpen && homeSites.length > 0
    && content.clusters.filter(row => row.regionId === player.regionId).every(cluster => homeSites.some(site => site.clusterId === cluster.id))
    && homeSites.every(site => signed.some(row => row.siteId === site.id && row.status === 'OPEN' && row.activationWeek <= state.round))
  for (const sku of content.skus.filter(row => row.categoryId === player.categoryId)) {
    const usable = eligible.some(row => row.skuId === sku.id) ? onlineKinds : []
    for (const kind of usable) {
      const priceVnd = mulDivFloor(sku.shelfPriceVnd, player.policies.priceIndexBps, 10_000)
      if (!channels.onlinePrices.some(row => row.kind === kind && row.skuId === sku.id && row.priceVnd === priceVnd)) {
        commands.push({ type: 'SET_ONLINE_PRICE', kind, skuId: sku.id, priceVnd })
      }
    }
    // Keep the non-online allocation if unresolved online terms reject the next mix.
    if (usable.length && unresolvedOnline && ownedOpen) commands.push({ type: 'SET_CHANNEL_MIX', skuId: sku.id,
      gtBps: 5000, ownedStoreBps: 5000, marketplaceBps: 0, d2cBps: 0 })
    const count = 1 + Number(ownedOpen) + usable.length, share = Math.floor(10_000 / count)
    const chain = (arm === 'replace-one' && ownedOpen) || allOpen
    if (chain) for (const clusterId of new Set(content.outlets.filter(outlet => player.partnerOutletIds.includes(outlet.id)
      && content.clusters.some(cluster => cluster.id === outlet.clusterId && cluster.regionId === player.regionId)).map(outlet => outlet.clusterId))) {
      // GT ships before channel allocations; a zero mix alone cannot protect chain stock/picking.
      if (!player.policies.deliveryLimits.some(row => row.clusterId === clusterId && row.skuId === sku.id && row.maxPacksPerDay === 0)) {
        commands.push({ type: 'SET_GT_DELIVERY_LIMIT', clusterId, skuId: sku.id, maxPacksPerDay: 0 })
      }
    }
    if (additive && !chain) for (const limit of player.policies.deliveryLimits.filter(row => row.skuId === sku.id && row.maxPacksPerDay === 0)) {
      const requested = state.gtOrders.filter(row => row.companyId === player.id && row.clusterId === limit.clusterId
        && row.skuId === sku.id && player.partnerOutletIds.includes(row.outletId)).reduce((sum, row) => sum + BigInt(row.remainingQty), 0n)
      if (requested > 0n) commands.push({ type: 'SET_GT_DELIVERY_LIMIT', clusterId: limit.clusterId, skuId: sku.id,
        maxPacksPerDay: Number(requested < BigInt(MAX_COMMAND_QTY) ? requested : BigInt(MAX_COMMAND_QTY)) })
    }
    const mix = { skuId: sku.id, gtBps: chain ? 0 : 10_000 - share * (count - 1), ownedStoreBps: chain ? 10_000 : ownedOpen ? share : 0,
      marketplaceBps: usable.includes('MARKETPLACE') ? share : 0, d2cBps: usable.includes('D2C') ? share : 0 }
    const old = channels.channelMix.find(row => row.skuId === sku.id)
    if ((old || count > 1) && (!old || old.gtBps !== mix.gtBps || old.ownedStoreBps !== mix.ownedStoreBps
      || old.marketplaceBps !== mix.marketplaceBps || old.d2cBps !== mix.d2cBps)) commands.push({ type: 'SET_CHANNEL_MIX', ...mix })
  }
  const cash = Number(!unknownFixed && BigInt(player.cash) > spent + payables + fixed + fees
    ? BigInt(player.cash) - spent - payables - fixed - fees : 0n)
  // Copy only owner facts used by replenishment/staffing, never hidden market state.
  const operationalState = { companies: [{ ...player, cash }], inventoryLots: state.inventoryLots, purchaseOrders: state.purchaseOrders,
    ...(build ? { round: state.round, hrmsState: state.hrmsState } : {}) } as MatchState
  commands.push(...(build ? servicePlayer(operationalState, staffingContent, previous, 14)
    : playerCommands(operationalState, content, previous)))
  return commands
}
