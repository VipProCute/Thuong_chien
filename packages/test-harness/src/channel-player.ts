import { mulDivFloor, type Command, type Content, type MatchState, type TechCommand, type TechOwnedProduct, type WeeklyReport } from '@tc/contracts'
import { applyTechCommand, techEffects, type TechContext } from '@tc/sim-core'
import { playerCommands } from './match.ts'

/** Baseline replenishment plus one regional store and a marketplace, using only public/owner facts. */
export function channelPlayer(state: MatchState, content: Content, previous?: WeeklyReport): Command[] {
  const player = state.companies.find(row => row.profile === 'PLAYER')!
  const channels = state.channelsState?.companies.find(row => row.companyId === player.id)
  if (!content.channels || !channels || state.phase !== 'PREPARE') return playerCommands(state, content, previous)
  const catalogue = content.channels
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
  const site = !channels.retailSites.length && content.regions.some(row => row.id === player.regionId && row.open)
    ? catalogue.retailSites.filter(row => row.regionId === player.regionId && row.staffRequired !== undefined
      && row.staffRequired <= sales && handling && row.permittedHandling.includes(handling))
      .sort((a, b) => a.openingCostVnd - b.openingCostVnd || a.id.localeCompare(b.id))[0] : undefined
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
      && BigInt(site.openingCostVnd) + BigInt(site.weeklyFixedCashCostVnd) <= remaining) {
      commands.push({ type: 'OPEN_RETAIL_SITE', siteId: site.id, maxWeeklyRentVnd: site.weeklyRentVnd })
      remaining -= BigInt(site.openingCostVnd) + BigInt(site.weeklyFixedCashCostVnd)
      spent += BigInt(site.openingCostVnd)
      fixed += BigInt(site.weeklyFixedCashCostVnd)
    }
  }
  const marketplace = catalogue.onlineChannels.find(row => row.kind === 'MARKETPLACE')!
  const eligible = catalogue.onlineSkuEligibility.filter(row => row.categoryId === player.categoryId && row.onlineAllowed)
  const onlineReady = marketplace.weeklyFixedVnd !== null && Object.values(marketplace.fulfilment).every(value => value !== null)
  let online = channels.onlineChannels.some(row => row.kind === 'MARKETPLACE' && row.status === 'OPEN' && row.activationWeek <= state.round)
  if (eligible.length && !channels.onlineChannels.some(row => row.kind === 'MARKETPLACE' && row.status !== 'CLOSED')
    && (marketplace.weeklyFixedVnd === null || BigInt(marketplace.setupVnd) + BigInt(marketplace.weeklyFixedVnd) <= remaining)) {
    // Submit unresolved terms for real rejection diagnostics, never substitute a cost or assume opening succeeded.
    commands.push({ type: 'OPEN_ONLINE_CHANNEL', kind: 'MARKETPLACE' })
    if (marketplace.weeklyFixedVnd !== null) {
      online = true
      spent += BigInt(marketplace.setupVnd)
      fixed += BigInt(marketplace.weeklyFixedVnd)
    }
  }
  const ownedOpen = channels.retailSites.some(row => row.status !== 'CLOSED' && row.activationWeek <= state.round
    && catalogue.retailSites.some(site => site.id === row.siteId && handling && site.permittedHandling.includes(handling)))
  for (const sku of content.skus.filter(row => row.categoryId === player.categoryId)) {
    const usableOnline = online && eligible.some(row => row.skuId === sku.id)
    if (usableOnline) {
      const priceVnd = mulDivFloor(sku.shelfPriceVnd, player.policies.priceIndexBps, 10_000)
      if (!channels.onlinePrices.some(row => row.kind === 'MARKETPLACE' && row.skuId === sku.id && row.priceVnd === priceVnd)) {
        commands.push({ type: 'SET_ONLINE_PRICE', kind: 'MARKETPLACE', skuId: sku.id, priceVnd })
      }
    }
    // Retain a viable store allocation even if the following online allocation is rejected for unresolved fulfilment.
    if (usableOnline && !onlineReady && ownedOpen) commands.push({ type: 'SET_CHANNEL_MIX', skuId: sku.id,
      gtBps: 5000, ownedStoreBps: 5000, marketplaceBps: 0, d2cBps: 0 })
    // shortcut: equal shares among usable channels; upgrade when channel returns have been measured.
    const count = 1 + Number(ownedOpen) + Number(usableOnline), share = Math.floor(10_000 / count)
    const mix = { skuId: sku.id, gtBps: 10_000 - share * (count - 1), ownedStoreBps: ownedOpen ? share : 0,
      marketplaceBps: usableOnline ? share : 0, d2cBps: 0 }
    const old = channels.channelMix.find(row => row.skuId === sku.id)
    if ((old || count > 1) && (!old || old.gtBps !== mix.gtBps || old.ownedStoreBps !== mix.ownedStoreBps
      || old.marketplaceBps !== mix.marketplaceBps || old.d2cBps !== 0)) commands.push({ type: 'SET_CHANNEL_MIX', ...mix })
  }
  const cash = Number(!unknownFixed && BigInt(player.cash) > spent + payables + fixed + fees ? BigInt(player.cash) - spent - payables - fixed - fees : 0n)
  // The baseline reads only these three fields; do not copy/read the engine's hidden state into its budget preview.
  const operationalState = { companies: [{ ...player, cash }], inventoryLots: state.inventoryLots, purchaseOrders: state.purchaseOrders } as MatchState
  commands.push(...playerCommands(operationalState, content, previous))
  return commands
}
