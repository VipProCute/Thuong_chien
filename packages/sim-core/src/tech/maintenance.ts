import { LedgerEntrySchema, MoneyVndSchema, TechProductIdSchema, type LedgerEntry, type TechCompanyState, type TechOwnedProduct } from '@tc/contracts'
import { TECH_EXPENSE_ACCOUNT, readTechCompany, type TechCapacityInput } from './capacity.ts'

export type TechMaintenanceInput = TechCapacityInput & { cashVnd: number }
export type TechMaintenanceResult = { company: TechCompanyState; cashVnd: number; entries: LedgerEntry[] }

const replace = (company: TechCompanyState, product: TechOwnedProduct): TechCompanyState =>
  ({ ...company, products: company.products.map(row => row.productId === product.productId ? product : row) })
const entry = (company: TechCompanyState, txId: string, cause: string,
  debit: 'payable' | typeof TECH_EXPENSE_ACCOUNT, credit: 'payable' | 'cash', vnd: number) =>
  LedgerEntrySchema.parse({ txId, companyId: company.companyId, week: company.shop.week, day: 7, cause,
    lines: [{ account: debit, debit: vnd, credit: 0 }, { account: credit, debit: 0, credit: vnd }] })

/** Suspended licenses stay owned and keep their slot but give no features or effects; free survival tools are unaffected. */
export const isTechSuspended = (product: TechOwnedProduct, week: number) =>
  product.suspendedFromWeek !== null && product.suspendedFromWeek <= week

/**
 * Weekly resolve: bill each equipped, unsuspended product once for its star fee, in array order.
 * An affordable fee is paid in cash; otherwise it is posted once to payable, suspension starts next week and the
 * recorded amount is never charged again. `feesVnd` overrides the catalogue fee (e.g. after it_fee reductions).
 */
export function billTechUpkeep(input: TechMaintenanceInput & { feesVnd?: Record<string, number> }): TechMaintenanceResult {
  let cashVnd = MoneyVndSchema.parse(input.cashVnd)
  const { company: start, content } = readTechCompany(input)
  const week = start.shop.week
  let company = start
  const entries: LedgerEntry[] = []
  for (const owned of start.products) {
    if (!owned.equipped || isTechSuspended(owned, week) || owned.lastUpkeepWeek >= week) continue
    const family = content.families.find(row => row.id === owned.familyId)
    if (!family) throw new Error('Unknown owned tech family')
    const fee = MoneyVndSchema.parse(input.feesVnd?.[owned.productId] ?? family.stars[owned.stars - 1]!.weeklyFeeVnd)
    const tx = `tech_upkeep_${owned.productId}_w${week}`
    if (fee <= cashVnd) {
      if (fee > 0) entries.push(entry(company, tx, `Tech upkeep ${owned.productId}`, TECH_EXPENSE_ACCOUNT, 'cash', fee))
      cashVnd -= fee
      company = replace(company, { ...owned, lastUpkeepWeek: week })
    } else {
      entries.push(entry(company, tx, `Unpaid tech upkeep ${owned.productId}`, TECH_EXPENSE_ACCOUNT, 'payable', fee))
      company = replace(company, { ...owned, lastUpkeepWeek: week, suspendedFromWeek: week + 1,
        arrears: [...owned.arrears, { payableId: tx, week, outstandingVnd: fee }] })
    }
  }
  return { company: readTechCompany({ ...input, company }).company, cashVnd, entries }
}

/** Pay every remaining arrear of one product atomically, or refuse. Suspension is lifted later, at lock. */
export function payTechArrears(input: TechMaintenanceInput & { productId: string }): TechMaintenanceResult {
  const cash = MoneyVndSchema.parse(input.cashVnd)
  const productId = TechProductIdSchema.parse(input.productId)
  const { company } = readTechCompany(input)
  const owned = company.products.find(row => row.productId === productId)
  if (!owned) throw new Error('Tech product is not owned')
  const total = owned.arrears.reduce((sum, row) => sum + BigInt(row.outstandingVnd), 0n)
  if (total === 0n) throw new Error('Tech product has no arrears')
  if (BigInt(cash) < total) throw new Error('Insufficient cash for tech arrears')
  return {
    company: readTechCompany({ ...input, company: replace(company, { ...owned, arrears: [] }) }).company,
    cashVnd: cash - Number(total),
    entries: [entry(company, `tech_arrears_${productId}_w${company.shop.week}`, `Tech arrears ${productId}`, 'payable', 'cash', Number(total))],
  }
}

/** Ledger-side (possibly partial) settlement of one linked payable; suspension stays until all arrears clear and lock runs. */
export function settleTechArrear(input: TechCapacityInput & { payableId: string; paidVnd: number }): TechCompanyState {
  const paid = MoneyVndSchema.positive().parse(input.paidVnd)
  const { company } = readTechCompany(input)
  const owned = company.products.find(row => row.arrears.some(arrear => arrear.payableId === input.payableId))
  const arrear = owned?.arrears.find(row => row.payableId === input.payableId)
  if (!owned || !arrear) throw new Error('Unknown tech arrear payable')
  if (paid > arrear.outstandingVnd) throw new Error('Payment exceeds tech arrear')
  const arrears = owned.arrears.flatMap(row => row !== arrear ? [row] : paid === row.outstandingVnd ? [] : [{ ...row, outstandingVnd: row.outstandingVnd - paid }])
  return readTechCompany({ ...input, company: replace(company, { ...owned, arrears }) }).company
}

/** At lock: products whose arrears are fully paid are reactivated for the coming week; others stay suspended. */
export function reactivateTechProducts(input: TechCapacityInput): TechCompanyState {
  const { company } = readTechCompany(input)
  const products = company.products.map(row => row.suspendedFromWeek !== null && row.arrears.length === 0 ? { ...row, suspendedFromWeek: null } : row)
  return readTechCompany({ ...input, company: { ...company, products } }).company
}
