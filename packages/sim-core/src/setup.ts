import { AccountSchema, CompanySchema, ContentSchema, MatchConfigSchema, MatchStateSchema } from '@tc/contracts'
import type { Company, Content, MatchConfig, MatchState } from '@tc/contracts'

export type SetupPlayer = Pick<Company, 'id' | 'name' | 'profile'>
export type SetupPick = { companyId: string; regionId: string; categoryId: string }

const PlayersSchema = CompanySchema.pick({ id: true, name: true, profile: true }).array().min(1).max(4)
const PicksSchema = CompanySchema.pick({ regionId: true, categoryId: true }).extend({ companyId: CompanySchema.shape.id, regionId: CompanySchema.shape.regionId.unwrap(), categoryId: CompanySchema.shape.categoryId.unwrap() }).array()

export function createInitialState(config: MatchConfig, content: Content, players: SetupPlayer[]): MatchState {
  const c = MatchConfigSchema.parse(config)
  const data = ContentSchema.parse(content)
  const seats = PlayersSchema.parse(players)
  if (c.contentVersion !== data.contentVersion) throw new Error('Content version mismatch')
  if (new Set(seats.map(player => player.id)).size !== seats.length) throw new Error('Duplicate company')
  return MatchStateSchema.parse({
    matchId: c.matchId, contentVersion: c.contentVersion, round: 0, phase: 'SETUP', phaseDeadline: null, version: 0,
    companies: seats.map(player => ({
      ...player, cash: data.startingCashVnd, regionId: null, categoryId: null, partnerOutletIds: [],
      warehouseCapacityUnits: data.startingWarehouseCapacityUnits,
      policies: { prices: [], deliveryLimits: [], replenishment: [] },
      workforce: data.roles.map(role => ({ role: role.role, headcount: data.startingWorkforce[role.role], weeklyWageVnd: role.baseWeeklyWageVnd, effectiveDay: 0 })),
    })),
    inventoryLots: [], purchaseOrders: [], gtOrders: [], receivables: [], payables: [], publicSignals: [],
    ledgerBalances: seats.map(player => ({ companyId: player.id, balances: Object.fromEntries(AccountSchema.options.map(account => [account, account === 'cash' ? data.startingCashVnd : account === 'equity' ? -data.startingCashVnd : 0])) })),
  })
}

export function startMatch(state: MatchState, picks: SetupPick[], content: Content, phaseDeadline: number): MatchState {
  const initial = MatchStateSchema.parse(state)
  const data = ContentSchema.parse(content)
  const choices = PicksSchema.parse(picks)
  if (initial.phase !== 'SETUP') throw new Error('Match is not in SETUP')
  if (initial.contentVersion !== data.contentVersion) throw new Error('Content version mismatch')
  if (choices.length !== initial.companies.length || new Set(choices.map(pick => pick.companyId)).size !== choices.length || choices.some(pick => !initial.companies.some(company => company.id === pick.companyId))) throw new Error('Exactly one pick per company is required')
  const inventoryLots: MatchState['inventoryLots'] = []
  const ledgerBalances = initial.ledgerBalances.map(ledger => ({ ...ledger, balances: { ...ledger.balances } }))
  const companies = initial.companies.map((company, companyIndex) => {
    const pick = choices.find(choice => choice.companyId === company.id)!
    if (!data.regions.some(region => region.id === pick.regionId && region.open) || !data.categories.some(category => category.id === pick.categoryId)) throw new Error('Invalid region or category')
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
  return MatchStateSchema.parse({ ...initial, companies, inventoryLots, ledgerBalances, round: 1, phase: 'PREPARE', phaseDeadline, version: initial.version + 1 })
}
