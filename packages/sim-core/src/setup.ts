import { z } from 'zod'
import { AccountSchema, CompanySchema, ContentSchema, MatchConfigSchema, MatchStateSchema, mulDivFloor } from '@tc/contracts'
import type { Company, Content, MatchConfig, MatchState } from '@tc/contracts'
import { acceptsStorage, openingGtTarget, shelfPrice, TRIAL_PACKS } from './market/reorder.ts'
import { createTechState } from './tech/lifecycle.ts'
import { createHrmsState } from './tech/hrms.ts'
import { RiskMatchStateSchema, RiskSettingsSchema, type RiskSettings } from '@tc/contracts'
import { scheduleHazards, type HazardScheduleInput } from './risk/hazards.ts'
import { seatAvailable, SEAT_UNAVAILABLE_REASON, sectorStorageAvailable } from './sector.ts'
import { SectorSetupSchema as ContentSectorSetupSchema } from '../../contracts/src/sector.ts'

export function riskSetupFromContent(content: Content, config: MatchConfig, players: SetupPlayer[]): RiskSetup | undefined {
  const setup = content.riskSetup
  if (!setup || !(setup.settings.disruptionEnabled || setup.settings.cyberEnabled || setup.settings.hazardsEnabled)) return undefined
  const candidates: NonNullable<RiskSetup['candidates']> = []
  for (const rule of setup.scheduleRules.filter(row => row.round <= config.weeks)) {
    const base = { hazardId: rule.hazardId, startsDay: (rule.round - 1) * 7, durationDays: rule.durationDays }
    const scopes: NonNullable<MatchState['riskState']>['hazardSchedule'][number]['scope'][] = rule.scope === 'COMPANY'
      ? [...players].sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0).map(row => ({ kind: 'COMPANY', companyId: row.id }))
      : rule.scope === 'WAREHOUSE' ? [...players].sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0).map(row => ({ kind: 'WAREHOUSE', companyId: row.id, warehouseId: `warehouse_${row.id}`, regionId: rule.regionId! }))
        : rule.scope === 'ROUTE' ? content.outlets.filter(row => content.clusters.some(cluster => cluster.id === row.clusterId && cluster.regionId === rule.regionId))
          .map(row => ({ kind: 'ROUTE', routeId: row.id, regionId: rule.regionId! }))
          : [{ kind: 'REGION', regionId: rule.regionId! }]
    scopes.forEach((scope, index) => candidates.push({ occurrenceBps: rule.occurrenceBps, event: { ...base, id: `${rule.id}_${index}`, scope } }))
  }
  return { settings: setup.settings, candidates, seasonWindows: setup.seasonWindows.filter(row => row.endRound <= config.weeks) }
}

export type RiskSetup = {
  settings: RiskSettings
  candidates?: HazardScheduleInput['candidates']
  seasonWindows?: NonNullable<MatchState['riskState']>['seasonWindows']
}

export type SetupPlayer = Pick<Company, 'id' | 'name' | 'profile'>
export type SetupPick = { companyId: string; regionId: string; categoryId: string }

const PlayersSchema = CompanySchema.pick({ id: true, name: true, profile: true }).array().min(1).max(8)
const PicksSchema = CompanySchema.pick({ regionId: true, categoryId: true }).extend({ companyId: CompanySchema.shape.id, regionId: CompanySchema.shape.regionId.unwrap(), categoryId: CompanySchema.shape.categoryId.unwrap() }).array()

export function validateSetupPick(content: Content, pick: Omit<SetupPick, 'companyId'>): void {
  if (!content.regions.some(region => region.id === pick.regionId && region.open)
    || !content.categories.some(category => category.id === pick.categoryId)) throw new Error('Invalid region or category')
  // Legacy content without explicit capabilities or sector setup retains its original setup choices.
  if ((content.sectorSetup || content.outlets.some(outlet => outlet.storageCapabilities !== undefined))
    && !seatAvailable(content, pick.regionId, pick.categoryId)) throw new Error(SEAT_UNAVAILABLE_REASON)
}

export function createInitialState(config: MatchConfig, content: Content, players: SetupPlayer[], riskSetup?: RiskSetup): MatchState {
  const c = MatchConfigSchema.parse(config)
  const data = ContentSchema.parse(content)
  const seats = PlayersSchema.parse(players)
  if (c.contentVersion !== data.contentVersion) throw new Error('Content version mismatch')
  if (new Set(seats.map(player => player.id)).size !== seats.length) throw new Error('Duplicate company')
  riskSetup ??= riskSetupFromContent(data, c, seats)
  if (riskSetup && !data.risk) throw new Error('Risk setup requires risk content')
  const settings = riskSetup ? RiskSettingsSchema.parse(riskSetup.settings) : undefined
  const riskState = settings ? RiskMatchStateSchema.parse({ settings, cardResolutions: [],
    seasonWindows: riskSetup!.seasonWindows ?? [],
    hazardSchedule: (riskSetup!.candidates ?? []).flatMap(candidate => scheduleHazards({ seed: c.seed,
      round: Math.floor(candidate.event.startsDay / 7) + 1, matchWeeks: c.weeks, tutorial: false, settings,
      candidates: [candidate] })).sort((a, b) => a.startsDay - b.startsDay || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)),
    companies: seats.map(player => ({ companyId: player.id, lastCardRound: null, shieldThroughRound: 0,
      lastMajorIncidentRound: null, counterWindow: { resolveRound: 1, equipmentThroughRound: 0, counters: [] }, incidents: [],
      insurance: { enabled: false, coveredRound: null, averageInventoryCostVnd: 0, premiumVnd: 0, claims: [] } })),
  }) : undefined
  if (riskState?.seasonWindows.some(window => window.endRound > c.weeks)) throw new Error('Risk season exceeds match duration')
  return MatchStateSchema.parse({
    ...(riskState ? { riskState } : {}),
    matchId: c.matchId, contentVersion: c.contentVersion, round: 0, phase: 'SETUP', phaseDeadline: null, version: 0,
    companies: seats.map(player => ({
      ...player, cash: data.startingCashVnd, regionId: null, categoryId: null, partnerOutletIds: [],
      warehouseCapacityUnits: data.startingWarehouseCapacityUnits,
      policies: { prices: [], deliveryLimits: [], replenishment: [] },
      workforce: data.roles.map(role => ({ role: role.role, headcount: data.startingWorkforce[role.role], weeklyWageVnd: role.baseWeeklyWageVnd, effectiveDay: 0 })),
    })),
    inventoryLots: [], purchaseOrders: [], gtOrders: [], receivables: [], payables: [], publicSignals: [],
    ledgerBalances: seats.map(player => ({ companyId: player.id, balances: Object.fromEntries(AccountSchema.options.map(account => [account, account === 'cash' ? data.startingCashVnd : account === 'equity' ? -data.startingCashVnd : 0])) })),
    // Content with a tech section (Beta content versions only) opts in: empty bench, capacity 1, week-1 shop.
    ...(data.tech ? { techState: createTechState({ seed: c.seed, content: data.tech, durationWeeks: c.weeks }, seats.map(player => player.id)) } : {}),
    ...(data.tech ? {
      dmsState: { companies: seats.map(player => ({ companyId: player.id, salesAssignments: [], discounts: [], expansions: [] })).sort((a, b) => a.companyId < b.companyId ? -1 : 1) },
      erpState: { companies: seats.map(player => ({ companyId: player.id })).sort((a, b) => a.companyId < b.companyId ? -1 : 1) },
      hrmsState: { companies: seats.map(player => ({ companyId: player.id, groups: [], wagePolicies: [] })).sort((a, b) => a.companyId < b.companyId ? -1 : 1) },
    } : {}),
    ...(data.channels ? { channelsState: { companies: seats.map(player => ({ companyId: player.id,
      retailSites: [], onlineChannels: [], ownedShelfLots: [], channelMix: [], onlinePrices: [], onlineOrders: [] })) } } : {}),
    ...(data.research ? { researchState: { matchId: c.matchId, throughRound: 0,
      companies: seats.map(player => ({ companyId: player.id, throughRound: 0, history: [] })) } } : {}),
    ...(data.finance ? { financeState: { companies: seats.map(player => ({ companyId: player.id,
      creditLimits: null, loans: [], supplierCredits: [] })) } } : {}),
  })
}

const SectorSetupSchema = ContentSectorSetupSchema.pick({ initialRecognitionBps: true })
export type SectorSetup = z.infer<typeof SectorSetupSchema>

export function startMatch(state: MatchState, picks: SetupPick[], content: Content, phaseDeadline: number, sectorSetup?: SectorSetup): MatchState {
  const initial = MatchStateSchema.parse(state)
  const data = ContentSchema.parse(content)
  const choices = PicksSchema.parse(picks)
  sectorSetup ??= data.sectorSetup ? { initialRecognitionBps: data.sectorSetup.initialRecognitionBps } : undefined
  sectorSetup = sectorSetup ? SectorSetupSchema.parse(sectorSetup) : undefined
  if (initial.phase !== 'SETUP') throw new Error('Match is not in SETUP')
  if (initial.contentVersion !== data.contentVersion) throw new Error('Content version mismatch')
  if (choices.length !== initial.companies.length || new Set(choices.map(pick => pick.companyId)).size !== choices.length || choices.some(pick => !initial.companies.some(company => company.id === pick.companyId))) throw new Error('Exactly one pick per company is required')
  choices.forEach(pick => validateSetupPick(data, pick))
  const inventoryLots: MatchState['inventoryLots'] = []
  const ledgerBalances = initial.ledgerBalances.map(ledger => ({ ...ledger, balances: { ...ledger.balances } }))
  const companies = initial.companies.map((company, companyIndex) => {
    const pick = choices.find(choice => choice.companyId === company.id)!
    const clusterIds = new Set(data.clusters.filter(cluster => cluster.regionId === pick.regionId).map(cluster => cluster.id))
    const partnerOutletIds = data.outlets.filter(outlet => clusterIds.has(outlet.clusterId)).map(outlet => outlet.id).sort().slice(0, data.startingOutletCount)
    const skus = data.skus.filter(sku => sku.categoryId === pick.categoryId)
    let value = 0n
    let capacity = 0n
    data.startingInventory.forEach((lot, index) => {
      const sku = skus.find(item => item.id === lot.skuId)
      if (!sku) return
      value += BigInt(lot.qty) * BigInt(lot.unitCostVnd)
      capacity += BigInt(lot.qty) * BigInt(sku.pack.capacityUnits)
      inventoryLots.push({ id: `opening_${companyIndex}_${index}`, skuId: lot.skuId, owner: { kind: 'COMPANY', companyId: company.id }, location: { kind: 'WAREHOUSE', companyId: company.id, regionId: pick.regionId }, supplierCompanyId: null, qty: lot.qty, unitCostVnd: lot.unitCostVnd, costRemainderVnd: 0, receivedDay: 0, expiryDay: lot.expiryDay })
    })
    if (capacity > BigInt(company.warehouseCapacityUnits) || value + BigInt(company.cash) > BigInt(Number.MAX_SAFE_INTEGER)) throw new Error('Opening inventory exceeds capacity or safe value')
    const ledger = ledgerBalances.find(item => item.companyId === company.id)
    if (!ledger) throw new Error('Missing company ledger')
    ledger.balances.inventory = Number(value)
    ledger.balances.equity = -Number(value + BigInt(company.cash))
    return { ...company, regionId: pick.regionId, categoryId: pick.categoryId, partnerOutletIds, policies: { ...company.policies, prices: skus.map(sku => ({ skuId: sku.id, priceVnd: sku.wholesalePriceVnd })) } }
  })
  const gtOrders: MatchState['gtOrders'] = []
  const acceptsOpening = (outlet: Content['outlets'][number], category: Content['categories'][number]) =>
    data.openingGtCoverDays === undefined ? acceptsStorage(outlet, category)
      : outlet.storageCapabilities?.[category.storage] ?? (category.storage === 'ambient' || outlet.storage === category.storage)
  const orderedCompanies = [...companies].sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
  const openingStock = new Map(orderedCompanies.map(company => [company.id, new Map(data.skus
    .filter(sku => sku.categoryId === company.categoryId)
    .map(sku => [sku.id, inventoryLots.filter(lot => lot.owner.kind === 'COMPANY' && lot.owner.companyId === company.id && lot.skuId === sku.id).reduce((sum, lot) => sum + lot.qty, 0)] as const)
    .filter(([, qty]) => qty > 0))]))
  orderedCompanies.forEach((company, companyIndex) => {
    const skus = data.skus.filter(sku => openingStock.get(company.id)!.has(sku.id))
    if (data.openingGtCoverDays !== undefined) skus.sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
    skus.forEach((sku, skuIndex) => {
      const wholesalePriceVnd = Math.floor(mulDivFloor(sku.wholesalePriceVnd, company.policies.priceIndexBps, 10000) / 100) * 100
      const shelfPriceVnd = shelfPrice(wholesalePriceVnd, sku.categoryId, sku.outletMarkupBps
        ?? data.market?.categories.find(row => row.categoryId === sku.categoryId)?.outletMarkupBps)
      const eligibleOutlets = company.partnerOutletIds.filter(outletId => acceptsOpening(data.outlets.find(outlet => outlet.id === outletId)!,
        data.categories.find(category => category.id === company.categoryId)!))
      eligibleOutlets.forEach((outletId, outletIndex) => {
        const outlet = data.outlets.find(outlet => outlet.id === outletId)!
        const partners = orderedCompanies.filter(partner => partner.partnerOutletIds.includes(outletId) && openingStock.get(partner.id)!.size > 0
          && acceptsOpening(outlet, data.categories.find(category => category.id === partner.categoryId)!))
        const categoryCount = new Set(partners.map(partner => partner.categoryId)).size
        const supplierCount = partners.filter(partner => partner.categoryId === company.categoryId).length
        const share = Number(BigInt(outlet.shelfCapacityPacks) / BigInt(categoryCount) / BigInt(skus.length) / BigInt(supplierCount))
        const qty = Math.min(share, data.openingGtCoverDays === undefined ? TRIAL_PACKS
          : Math.ceil(openingGtTarget(data, outletId, sku.id) / supplierCount))
        if (qty === 0) return
        gtOrders.push({
          id: `opening_gt_${companyIndex}_${skuIndex}_${outletIndex}`, companyId: company.id, outletId, clusterId: outlet.clusterId, skuId: sku.id,
          qty, remainingQty: qty, wholesalePriceVnd, shelfPriceVnd, orderedDay: 0, deliveryDay: 1, receivableDays: outlet.receivableDays,
        })
      })
    })
  })
  for (const outlet of [...data.outlets].sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0)) {
    const orders = gtOrders.filter(order => order.outletId === outlet.id)
      .sort((a, b) => a.companyId < b.companyId ? -1 : a.companyId > b.companyId ? 1 : a.skuId < b.skuId ? -1 : a.skuId > b.skuId ? 1 : 0)
    if (data.openingGtCoverDays === undefined) for (const order of orders) order.qty = Math.min(order.qty, openingStock.get(order.companyId)!.get(order.skuId)!)
    const partners = orderedCompanies.filter(company => company.partnerOutletIds.includes(outlet.id)
      && acceptsOpening(outlet, data.categories.find(category => category.id === company.categoryId)!))
    if (!partners.length) continue
    // Divide VND equally; indivisible VND go to ascending company ids, independently of setup order.
    const budgets = new Map(partners.map((company, index) => [company.id,
      Math.floor(outlet.creditLimitVnd / partners.length) + (index < outlet.creditLimitVnd % partners.length ? 1 : 0)]))
    let credit = outlet.creditLimitVnd
    for (const order of orders) {
      const budget = budgets.get(order.companyId)!
      const qty = order.wholesalePriceVnd === 0 ? order.qty : Math.min(order.qty, Math.floor(budget / order.wholesalePriceVnd))
      const value = qty * order.wholesalePriceVnd
      order.remainingQty = qty
      budgets.set(order.companyId, budget - value)
      credit -= value
    }
    // Equal VND shares first; pool unspent sub-pack credit, with whole-pack ties by company id then SKU id.
    for (const order of orders) {
      const extra = order.wholesalePriceVnd === 0 ? 0 : Math.min(order.qty - order.remainingQty, Math.floor(credit / order.wholesalePriceVnd))
      order.remainingQty += extra
      credit -= extra * order.wholesalePriceVnd
      order.qty = order.remainingQty
      // Reserve scarce warehouse packs only after shelf and credit checks have accepted this destination.
      const stock = openingStock.get(order.companyId)!
      if (data.openingGtCoverDays === undefined) stock.set(order.skuId, stock.get(order.skuId)! - order.qty)
    }
  }
  if (data.openingGtCoverDays !== undefined) for (const company of orderedCompanies) {
    for (const [skuId, stock] of openingStock.get(company.id)!) {
      const orders = gtOrders.filter(order => order.companyId === company.id && order.skuId === skuId)
        .sort((a, b) => a.outletId < b.outletId ? -1 : a.outletId > b.outletId ? 1 : 0)
      const wanted = orders.map(order => order.qty)
      orders.forEach(order => { order.qty = 0 })
      let left = stock
      // Equal whole-pack rounds; small/credit-blocked destinations release their share, ties go by outlet id.
      while (left > 0) {
        const active = orders.flatMap((order, index) => order.qty < wanted[index] ? [index] : [])
        if (!active.length) break
        const share = Math.floor(left / active.length), remainder = left % active.length
        active.forEach((index, rank) => {
          const qty = Math.min(wanted[index] - orders[index].qty, share + (rank < remainder ? 1 : 0))
          orders[index].qty += qty
          left -= qty
        })
      }
      orders.forEach(order => { order.remainingQty = order.qty })
    }
  }
  if (initial.hrmsState) initial.hrmsState.companies = initial.hrmsState.companies.map(row => createHrmsState(companies.find(company => company.id === row.companyId)!))
  if (sectorSetup && !data.sector) throw new Error('Sector setup requires sector content')
  const sectorState = sectorSetup ? { matchId: initial.matchId, day: 0, companies: companies.map(company => {
    if (!data.sector!.profiles.some(row => row.categoryId === company.categoryId)) throw new Error('Missing opening sector profile')
    if (!sectorStorageAvailable(initial, company, data, company.categoryId!)) throw new Error('Opening sector storage is unavailable')
    return { companyId: company.id, currentCategoryId: company.categoryId!, activeProject: null, lastCompletedDay: null,
      recognition: [{ categoryId: company.categoryId!, recognitionBps: sectorSetup.initialRecognitionBps, lastActiveDay: 0, evaluatedDay: 0 }] }
  }) } : undefined
  return MatchStateSchema.parse({ ...initial, ...(sectorState ? { sectorState } : {}), companies, inventoryLots, gtOrders: gtOrders.filter(order => order.qty > 0), ledgerBalances, round: 1, phase: 'PREPARE', phaseDeadline, version: initial.version + 1 })
}
