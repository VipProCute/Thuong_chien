import { MAX_COMMAND_QTY, mulDivFloor, type Command, type Content, type MatchState, type OnlineChannelContent, type TechCommand, type TechOwnedProduct, type WeeklyReport } from '@tc/contracts'
import { applyTechCommand, techEffects, type TechContext } from '@tc/sim-core'
import { playerCommands } from './match.ts'
import { servicePlayer } from './service-player.ts'

export type ChannelBuild = 'gt-only' | 'gt-owned' | 'cluster-chain' | 'hybrid' | 'replace-one' | 'chain' | 'gt-marketplace' | 'gt-d2c'
export type CanonicalChannelBuild = Exclude<ChannelBuild, 'chain'>

export const canonicalChannelBuild = (build: ChannelBuild): CanonicalChannelBuild => build === 'chain' ? 'replace-one' : build

function onePackContribution(terms: OnlineChannelContent, priceVnd: number, cost: bigint): bigint {
  const fulfilment = terms.fulfilment
  if (Object.values(fulfilment).some(value => value === null)) return 0n
  const returns = BigInt(fulfilment.returnRateBps!)
  const feeBps = terms.kind === 'D2C' ? terms.paymentFeeBps : terms.platformFeeBps
  const fee = (BigInt(priceVnd) * BigInt(feeBps) + 9999n) / 10_000n
  const variable = BigInt(fulfilment.packingPerOrderVnd!) + BigInt(fulfilment.sellerShippingPerOrderVnd!)
    + (terms.kind === 'D2C' ? BigInt(fulfilment.newCustomerMarketingPerOrderVnd!) : 0n)
  // Assume a new customer and no inventory recovery on a return, never an unobserved repeat/bundled basket.
  const net = (BigInt(priceVnd) - fee) * (10_000n - returns) - (cost + variable) * 10_000n
    - BigInt(fulfilment.returnHandlingPerOrderVnd!) * returns
  return net >= 0n ? net / 10_000n : -((-net + 9999n) / 10_000n)
}

/** Baseline replenishment plus one regional store and a marketplace, using only public/owner facts. */
export function channelPlayer(state: MatchState, content: Content, previous?: WeeklyReport, build?: ChannelBuild): Command[] {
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
  const active = tech && ctx ? techEffects(ctx, tech).activeProducts : []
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
    let projectedContribution = 0n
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
      const bps = eligible.some(row => row.skuId === sku.id) && surplus > 0n && upper > 0n
        ? Number(surplus * 10_000n / (7n * upper)) : 0
      const weeklyPacks = surplus > 0n ? surplus * BigInt(bps) / 10_000n * 7n : 0n
      const expectedPacks = observed < weeklyPacks ? observed : weeklyPacks
      const priceVnd = mulDivFloor(sku.shelfPriceVnd, player.policies.priceIndexBps, 10_000)
      const cost = stock.reduce((max, lot) => {
        const unit = BigInt(lot.unitCostVnd) + (lot.qty ? (BigInt(lot.costRemainderVnd) + BigInt(lot.qty) - 1n) / BigInt(lot.qty) : 0n)
        return unit > max ? unit : max
      }, 0n)
      projectedContribution += expectedPacks * onePackContribution(terms, priceVnd, cost)
      return { skuId: sku.id, bps, priceVnd }
    })
    const ready = channels.onlineChannels.some(row => row.kind === kind && row.status !== 'CLOSED' && row.activationWeek <= state.round)
    const gated = kind === 'D2C' && !(['dms', 'crm'] as const).every(id => active.some(product => product.familyId === id && product.stars >= 1))
    const remainingWeeks = (ctx?.durationWeeks ?? 52) - state.round
    // shortcut: observed GT sell-through bounds a one-pack online forecast; replace with online demand history when owner telemetry exposes it.
    const paysBack = kind === 'MARKETPLACE' || (remainingWeeks > 0 && terms.weeklyFixedVnd !== null
      && projectedContribution * BigInt(remainingWeeks) >= BigInt(terms.weeklyFixedVnd) * BigInt(remainingWeeks) + BigInt(terms.setupVnd))
    const resolved = terms.weeklyFixedVnd !== null && Object.values(terms.fulfilment).every(value => value !== null)
    const opening = !gated && paysBack && resolved && mixes.some(row => row.bps > 0)
      && !channels.onlineChannels.some(row => row.kind === kind && row.status !== 'CLOSED')
      && BigInt(terms.setupVnd) + BigInt(terms.weeklyFixedVnd!) <= remaining - procurement
    if (opening) {
      commands.push({ type: 'OPEN_ONLINE_CHANNEL', kind })
      spent += BigInt(terms.setupVnd); fixed += BigInt(terms.weeklyFixedVnd!)
    }
    for (const row of mixes) {
      const bps = resolved && (ready || (opening && kind === 'MARKETPLACE')) ? row.bps : 0
      if (bps && !channels.onlinePrices.some(price => price.kind === kind && price.skuId === row.skuId && price.priceVnd === row.priceVnd)) {
        commands.push({ type: 'SET_ONLINE_PRICE', kind, skuId: row.skuId, priceVnd: row.priceVnd })
      }
      const mix = { skuId: row.skuId, gtBps: 10_000 - bps, ownedStoreBps: 0,
        marketplaceBps: kind === 'MARKETPLACE' ? bps : 0, d2cBps: kind === 'D2C' ? bps : 0 }
      const old = channels.channelMix.find(old => old.skuId === row.skuId)
      if ((old || bps) && (!old || old.gtBps !== mix.gtBps || old.ownedStoreBps !== 0
        || old.marketplaceBps !== mix.marketplaceBps || old.d2cBps !== mix.d2cBps)) commands.push({ type: 'SET_CHANNEL_MIX', ...mix })
    }
    commands.push(...(opening ? operations() : planned))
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
