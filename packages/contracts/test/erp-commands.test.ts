import { expect, it } from 'vitest'
import { CommandSchema, DraftSchema, ErpCommandSchema } from '../src/commands.ts'
import type { ErpCommand } from '../src/commands.ts'
import { ChannelCommandSchemas } from '../src/channels.ts'
import { FinanceCommandSchemas } from '../src/finance.ts'
import { DmsCommandSchemas, ErpCommandSchemas, HrmsCommandSchemas } from '../src/operations.ts'
import { RiskCommandSchemas } from '../src/risk.ts'
import { SectorCommandSchemas } from '../src/sector.ts'
import { TechCommandSchemas } from '../src/tech.ts'

const budget = { type: 'SET_ERP_BUDGET', limits: [{ departmentId: 'purchasing', limitVnd: 1000 }] } as const
const asset = { type: 'BUY_ERP_ASSET', offerId: 'warehouse_offer' } as const
const contract = {
  type: 'SIGN_ERP_CONTRACT', supplierId: 'supplier_a', skuId: 'sku_a',
  deliveries: [{ placedDay: 1, qty: 100, paymentTermDays: 0 }, { placedDay: 8, qty: 200, paymentTermDays: 7 }],
} as const
const sourceMix = {
  type: 'SET_ERP_SOURCE_MIX', skuId: 'sku_a', qty: 100,
  sources: [{ supplierId: 'supplier_b', shareBps: 4000, paymentTermDays: 0 }, { supplierId: 'supplier_a', shareBps: 6000, paymentTermDays: 7 }],
} as const
const investment = {
  type: 'SET_ERP_INVESTMENT_PLAN', enabled: true, maxSpendVnd: 1000,
  schedule: [{ offerId: 'warehouse_offer', day: 1 }, { offerId: 'warehouse_offer', day: 8 }],
} as const
const refinance = { type: 'REFINANCE_ERP_LOAN', loanId: 'loan_a', offerId: 'loan_offer', maxCashContributionVnd: 1000 } as const
const cashFloor = { type: 'SET_ERP_CASH_FLOOR', enabled: true, minimumVnd: 1000 } as const
const autoBudget = {
  type: 'SET_ERP_AUTO_BUDGET', enabled: true,
  shares: [{ departmentId: 'purchasing', shareBps: 6000 }, { departmentId: 'assets', shareBps: 4000 }],
} as const
const sellAsset = { type: 'SELL_ERP_ASSET', assetId: 'erp_asset_a' } as const
const commands = [budget, asset, sellAsset, contract, sourceMix, investment, refinance, cashFloor, autoBudget]
const draft = (command: unknown) => ({ round: 1, expectedVersion: 0, idempotencyKey: 'erp_draft', commands: [command] })

function accepts(command: unknown) {
  expect(CommandSchema.parse(command)).toEqual(command)
  expect(ErpCommandSchema.parse(command)).toEqual(command)
  expect(DraftSchema.parse(draft(command)).commands).toEqual([command])
}
function rejects(command: unknown) {
  expect(CommandSchema.safeParse(command).success, JSON.stringify(command)).toBe(false)
  expect(ErpCommandSchema.safeParse(command).success, JSON.stringify(command)).toBe(false)
  expect(DraftSchema.safeParse(draft(command)).success, JSON.stringify(command)).toBe(false)
}

function* corruptions(value: unknown): Generator<unknown> {
  if (Array.isArray(value)) {
    for (const [index, item] of value.entries()) {
      for (const invalid of corruptions(item)) yield value.map((row, i) => i === index ? invalid : row)
    }
  } else if (value !== null && typeof value === 'object') {
    yield { ...value, unexpected: true }
    for (const [key, item] of Object.entries(value)) {
      const missing = { ...value } as Record<string, unknown>
      delete missing[key]
      yield missing
      for (const invalid of corruptions(item)) yield { ...value, [key]: invalid }
    }
  } else if (typeof value === 'number') {
    yield* [-1, 0.5, Number.MAX_SAFE_INTEGER + 1, Number.NaN, Number.POSITIVE_INFINITY, '1']
  } else if (typeof value === 'string') {
    yield* ['', '../other', 'x'.repeat(81)]
  } else if (typeof value === 'boolean') {
    yield* [0, 'true', null]
  }
}

it.each(commands)('ERROR ERP $type accepts the agreed payload through the global union and draft', command => {
  accepts(command)
  const parsed: ErpCommand = ErpCommandSchema.parse(command)
  expect(parsed.type).toBe(command.type)
})

it.each(commands)('ERROR ERP $type rejects missing fields, invalid scalars and unknown nested keys', command => {
  rejects({ ...command, companyId: 'other', cash: 1 })
  for (const invalid of corruptions(command)) rejects(invalid)
})

it('ERROR ERP budget accepts unique unordered limits and rejects duplicate departments and total overflow', () => {
  accepts({ ...budget, limits: [] })
  accepts({ ...budget, limits: [{ departmentId: 'purchasing', limitVnd: Number.MAX_SAFE_INTEGER }, { departmentId: 'assets', limitVnd: 0 }] })
  rejects({ ...budget, limits: [budget.limits[0], budget.limits[0]] })
  rejects({ ...budget, limits: [{ departmentId: 'a', limitVnd: Number.MAX_SAFE_INTEGER }, { departmentId: 'b', limitVnd: 1 }] })
  rejects({ ...budget, limits: [{ ...budget.limits[0], reservedVnd: 0 }] })
  rejects({ ...budget, limits: Array.from({ length: 10_001 }, (_, i) => ({ departmentId: `dept_${i}`, limitVnd: 0 })) })
})

it('ERROR ERP asset purchase and refinance never accept client ids, costs or loan terms', () => {
  for (const patch of [{ assetId: 'asset_a' }, { txId: 'tx_a' }, { costVnd: 1 }, { warehouseCapacityUnits: 100 }]) rejects({ ...asset, ...patch })
  for (const patch of [{ txId: 'tx_a' }, { principalVnd: 1 }, { rateBpsPerPeriod: 1 }]) rejects({ ...refinance, ...patch })
  for (const maxCashContributionVnd of [0, Number.MAX_SAFE_INTEGER]) accepts({ ...refinance, maxCashContributionVnd })
})

it('ERROR ERP supply contracts bound deliveries, days, quantities and cash or credit terms', () => {
  const delivery = { placedDay: 0, qty: 1_000_000, paymentTermDays: 364 }
  accepts({ ...contract, deliveries: [delivery] })
  accepts({ ...contract, deliveries: Array.from({ length: 52 }, () => delivery) })
  for (const deliveries of [[], Array.from({ length: 53 }, () => delivery)]) rejects({ ...contract, deliveries })
  for (const patch of [
    { placedDay: 10_001 }, { qty: 0 }, { qty: 1_000_001 }, { paymentTermDays: 365 },
    { id: 'po_a' }, { purchaseOrderId: 'po_a' }, { unitCostVnd: 1 }, { companyId: 'other' },
  ]) rejects({ ...contract, deliveries: [{ ...delivery, ...patch }] })
  rejects({ ...contract, id: 'contract_a' })
  accepts({ ...contract, deliveries: [{ ...delivery, placedDay: 10_000, paymentTermDays: 0 }] })
})

it('ERROR ERP source mix requires unique suppliers and exactly 10000 bps', () => {
  accepts({ ...sourceMix, qty: 1_000_000, sources: [{ supplierId: 'supplier_a', shareBps: 10_000, paymentTermDays: 364 }] })
  accepts({ ...sourceMix, sources: [{ supplierId: 'supplier_a', shareBps: 10_000, paymentTermDays: 0 }, { supplierId: 'supplier_b', shareBps: 0, paymentTermDays: 1 }] })
  const sources = Array.from({ length: 50 }, (_, i) => ({ supplierId: `supplier_${i}`, shareBps: 200, paymentTermDays: 0 }))
  accepts({ ...sourceMix, sources })
  rejects({ ...sourceMix, sources: [...sources, { supplierId: 'supplier_extra', shareBps: 0, paymentTermDays: 0 }] })
  rejects({ ...sourceMix, sources: [] })
  rejects({ ...sourceMix, sources: [sourceMix.sources[0], { ...sourceMix.sources[1], supplierId: sourceMix.sources[0].supplierId }] })
  for (const shareBps of [5999, 6001, 10_001]) rejects({ ...sourceMix, sources: [sourceMix.sources[0], { ...sourceMix.sources[1], shareBps }] })
  for (const qty of [0, 1_000_001]) rejects({ ...sourceMix, qty })
  for (const patch of [{ id: 'po_a' }, { unitCostVnd: 1 }, { paymentTermDays: 365 }]) rejects({ ...sourceMix, sources: [{ supplierId: 'supplier_a', shareBps: 10_000, paymentTermDays: 0, ...patch }] })
})

it('ERROR ERP investment plans accept 0 to 52 entries with positive days and no generated ids', () => {
  accepts({ ...investment, enabled: false, maxSpendVnd: 0, schedule: [] })
  accepts({ ...investment, maxSpendVnd: Number.MAX_SAFE_INTEGER, schedule: Array.from({ length: 52 }, () => ({ offerId: 'warehouse_offer', day: 10_000 })) })
  rejects({ ...investment, schedule: Array.from({ length: 53 }, () => investment.schedule[0]) })
  for (const patch of [{ day: 0 }, { day: 10_001 }, { assetId: 'asset_a' }, { txId: 'tx_a' }, { costVnd: 1 }]) rejects({ ...investment, schedule: [{ ...investment.schedule[0], ...patch }] })
})

it('ERROR ERP cash floor reuses safe integer policy money and requires an explicit boolean', () => {
  for (const enabled of [false, true]) {
    for (const minimumVnd of [0, Number.MAX_SAFE_INTEGER]) accepts({ ...cashFloor, enabled, minimumVnd })
  }
})

it('ERROR ERP auto-budget requires unique departments and exactly 10000 bps even when disabled', () => {
  accepts({ ...autoBudget, enabled: false })
  accepts({ ...autoBudget, shares: [{ departmentId: 'purchasing', shareBps: 10_000 }, { departmentId: 'assets', shareBps: 0 }] })
  for (const enabled of [false, true]) {
    rejects({ ...autoBudget, enabled, shares: [] })
    rejects({ ...autoBudget, enabled, shares: [autoBudget.shares[0], { ...autoBudget.shares[1], departmentId: autoBudget.shares[0].departmentId }] })
    for (const shareBps of [3999, 4001, 10_001]) rejects({ ...autoBudget, enabled, shares: [autoBudget.shares[0], { ...autoBudget.shares[1], shareBps }] })
  }
  rejects({ ...autoBudget, shares: Array.from({ length: 10_001 }, (_, i) => ({ departmentId: `dept_${i}`, shareBps: i === 0 ? 10_000 : 0 })) })
  rejects({ ...autoBudget, shares: [{ departmentId: 'assets', shareBps: 10_000, limitVnd: 1 }] })
})

it('ERROR ERP commands append exactly once without changing any existing command option index', () => {
  const legacyTypes = ['SET_PRICE', 'SET_GT_DELIVERY_LIMIT', 'PLACE_PO', 'SET_REPLENISHMENT', 'EXPAND_OUTLETS', 'HIRE', 'LAYOFF', 'SET_WAGE', 'SET_PRICE_INDEX']
  const existing = [...TechCommandSchemas, ...ChannelCommandSchemas, ...RiskCommandSchemas, ...SectorCommandSchemas, ...FinanceCommandSchemas, ...DmsCommandSchemas, ...HrmsCommandSchemas]
  const types = CommandSchema.options.map(schema => schema.shape.type.value)
  expect(types).toEqual([...legacyTypes, ...existing.map(schema => schema.shape.type.value), ...commands.map(command => command.type)])
  expect(ErpCommandSchemas.map(schema => schema.shape.type.value)).toEqual(commands.map(command => command.type))
  expect(new Set(types).size).toBe(types.length)
  expect(DraftSchema.parse({ ...draft(commands[0]), commands }).commands).toEqual(commands)
})

it('ERROR ERP command subset includes existing purchasing, replenishment and finance commands only', () => {
  const existing: ErpCommand[] = [
    { type: 'PLACE_PO', supplierId: 'supplier_a', skuId: 'sku_a', qty: 1 },
    { type: 'SET_REPLENISHMENT', skuId: 'sku_a', minQty: 0, targetQty: 1, maxSpendVnd: 1000 },
    { type: 'BORROW_LOAN', offerId: 'loan_offer', principalVnd: 1000 },
    { type: 'REPAY_LOAN', loanId: 'loan_a', principalVnd: 1000, interestVnd: 0 },
    { type: 'SET_CREDIT_LIMITS', receivableLimitVnd: 1000, payableLimitVnd: 1000 },
    { type: 'PLACE_CREDIT_PO', supplierId: 'supplier_a', skuId: 'sku_a', qty: 1, paymentTermDays: 7 },
  ]
  for (const command of existing) accepts(command)
  expect(ErpCommandSchema.options).toHaveLength(existing.length + commands.length)
  expect(ErpCommandSchema.safeParse({ type: 'SET_PRICE', skuId: 'sku_a', priceVnd: 1000 }).success).toBe(false)
})
