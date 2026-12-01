import { describe, expect, it } from 'vitest'
import {
  CompanySectorStateSchema, SectorSwitchQuoteSchema, fixtureInventoryCase,
  type CompanySectorState, type SectorContent,
} from '@tc/contracts'
import {
  advanceSectorSwitch, canPlaceSectorPurchaseOrder,
  lockSectorSwitch as lock, validateSectorSwitch,
  type SectorAdvanceInput, type SectorLockInput,
} from '../src/sector.ts'

// Synthetic fit/decay/preview amounts exercise arithmetic, not fitted Beta balance values.
const profile = { categoryId: 'C07', storageGroupId: 'ambient', outletNetworkId: 'gt', primaryBuyerGroupId: 'households' }
const content: SectorContent = {
  profiles: [profile, { ...profile, categoryId: 'C01' }, { ...profile, categoryId: 'C06', storageGroupId: 'chilled' }],
  rules: [
    { kind: 'NEAR', feeVnd: 12_000_000, preparationDays: 7, recognitionTransferCapBps: 5000 },
    { kind: 'FAR', feeVnd: 24_000_000, preparationDays: 14, recognitionTransferCapBps: 1500 },
  ],
  cooldownDays: 14,
}
function input(target = 'C01'): SectorLockInput {
  const company = structuredClone(fixtureInventoryCase.state.companies[0])
  const sector: CompanySectorState = {
    companyId: company.id, currentCategoryId: 'C07', activeProject: null, lastCompletedDay: null,
    recognition: [{ categoryId: 'C07', recognitionBps: 8001, lastActiveDay: 21, evaluatedDay: 21 }],
  }
  return {
    company, sector, content: structuredClone(content), day: 21,
    commands: [{ type: 'SWITCH_SECTOR', targetCategoryId: target }], reservedCashVnd: 0,
    costs: { refitVnd: 1_000_000, storageVnd: 2_000_000, openingStockVnd: 3_000_000, twoWeekOperatingVnd: 4_000_000 },
    targetStorageAvailable: true, weeksRemaining: 49, paybackWeeks: 4,
    projectId: 'pivot_1', regionalFitBps: 7500, returnRetentionBps: 10_000,
  }
}
function validation(value: SectorLockInput) {
  const { projectId: _id, regionalFitBps: _fit, returnRetentionBps: _retention, ...draft } = value
  return validateSectorSwitch(draft)
}
function advance(value: SectorLockInput, day: number, readiness: Partial<SectorAdvanceInput['readiness']> = {}) {
  const locked = lock(value)
  return advanceSectorSwitch({
    company: locked.company, sector: locked.sector, content: value.content, day,
    readiness: { hasSellableStock: true, suitableStorage: true, eligibleSellingPoint: true, ...readiness },
  })
}

describe('standalone sector switching', () => {
  it.each([
    ['C01', 'NEAR', 12_000_000, 28, 3000],
    ['C06', 'FAR', 24_000_000, 35, 900],
  ] as const)('ERROR %s fee/timing/recognition seed=1 week=4', (target, kind, fee, readyDay, recognition) => {
    const value = input(target)
    const before = structuredClone(value)
    const preview = validation(value)
    expect(preview.blockers).toEqual([])
    expect(preview.warnings).toEqual([])
    expect(preview.quote).toMatchObject({ kind, readyDay, switchFeeVnd: fee, twoWeekCashRequiredVnd: fee + 10_000_000 })
    expect(SectorSwitchQuoteSchema.safeParse(preview.quote).success).toBe(true)
    const result = lock(value)
    expect(result.company.cash).toBe(value.company.cash - fee)
    expect(result.company.categoryId).toBe('C07')
    expect(result.chargedFeeVnd).toBe(fee)
    expect(result.sector.activeProject).toMatchObject({ kind, readyDay, committedDay: 21, chargedFeeVnd: fee, initialRecognitionBps: recognition })
    expect(result.sector.recognition).toEqual(value.sector.recognition)
    expect(CompanySectorStateSchema.safeParse(result.sector).success).toBe(true)
    expect(lock(value)).toEqual(result)
    expect(value).toEqual(before)
  })

  it.each(['storageGroupId', 'outletNetworkId', 'primaryBuyerGroupId'] as const)(
    'ERROR near requires matching %s seed=1 week=4', field => {
      const value = input()
      value.content.profiles[1][field] = 'different_group'
      expect(validation(value).quote?.kind).toBe('FAR')
    },
  )

  it('ERROR empty draft cancellation and replacement never charge seed=1 week=4', () => {
    const value = input()
    const before = structuredClone(value)
    validation(value)
    expect(value).toEqual(before)
    value.commands = []
    expect(validation(value)).toEqual({ quote: null, blockers: [], warnings: [] })
    expect(lock(value)).toMatchObject({ company: value.company, sector: value.sector, chargedFeeVnd: 0 })
    value.commands = [{ type: 'SWITCH_SECTOR', targetCategoryId: 'C06' }]
    expect(lock(value).chargedFeeVnd).toBe(24_000_000)
    expect(value.company.cash).toBe(before.company.cash)
  })

  it('ERROR one project/command and no post-lock cancellation refund seed=1 week=4', () => {
    const value = input()
    value.commands.push(value.commands[0])
    expect(validation(value).blockers).toEqual(['MULTIPLE_SWITCH_COMMANDS'])
    expect(() => lock(value)).toThrow('MULTIPLE_SWITCH_COMMANDS')
    value.commands.pop()
    const locked = lock(value)
    const retry = { ...value, company: locked.company, sector: locked.sector }
    expect(validation(retry).blockers).toContain('PROJECT_IN_PROGRESS')
    expect(() => lock(retry)).toThrow('PROJECT_IN_PROGRESS')
    retry.commands = []
    const cancelled = lock(retry)
    expect(cancelled.company.cash).toBe(locked.company.cash)
    expect(cancelled.sector.activeProject).toEqual(locked.sector.activeProject)
    expect(cancelled.chargedFeeVnd).toBe(0)
  })

  it('ERROR targets are known distinct and region storage is mandatory seed=1 week=4', () => {
    for (const [target, blocker] of [['C07', 'SAME_SECTOR'], ['missing', 'UNKNOWN_SECTOR']]) {
      const value = input(target)
      expect(validation(value).blockers).toEqual([blocker])
      expect(() => lock(value)).toThrow(blocker)
    }
    const value = input('C06')
    value.targetStorageAvailable = false
    expect(validation(value).blockers).toContain('STORAGE_UNAVAILABLE')
    expect(() => lock(value)).toThrow('STORAGE_UNAVAILABLE')
  })

  it('ERROR immediate fee respects reservations but preview is not prepaid seed=1 week=4', () => {
    const value = input()
    value.reservedCashVnd = value.company.cash - 12_000_000
    expect(validation(value)).toMatchObject({ blockers: [], warnings: ['TWO_WEEK_CASH_SHORTFALL'] })
    expect(validation(value).quote?.blockers).toEqual(['INSUFFICIENT_CASH'])
    expect(lock(value).company.cash).toBe(value.reservedCashVnd)
    value.reservedCashVnd++
    expect(validation(value).blockers).toContain('INSUFFICIENT_CASH')
    expect(() => lock(value)).toThrow('INSUFFICIENT_CASH')
    value.reservedCashVnd = value.company.cash + 1
    expect(() => validation(value)).toThrow('Reserved cash')
  })

  it.each([
    [1, null, true], [5, 4, true], [6, 4, false], [2, null, false], [0, 4, true],
  ] as const)('ERROR late switch only warns remaining=%s payback=%s seed=1 week=52', (remaining, payback, late) => {
    const value = input()
    value.weeksRemaining = remaining
    value.paybackWeeks = payback
    const result = validation(value)
    expect(result.warnings.includes('LATE_SWITCH')).toBe(late)
    expect(result.blockers).toEqual([])
    expect(lock(value).chargedFeeVnd).toBe(12_000_000)
  })

  it.each([
    ['NEAR', 'C01', 27, 28], ['FAR', 'C06', 34, 35],
  ] as const)('ERROR %s no early opening seed=1 week=5', (_kind, target, early, ready) => {
    const value = input(target)
    const locked = lock(value)
    expect(advance(value, early)).toEqual({ ...locked, chargedFeeVnd: 0 })
    const complete = advance(value, ready)
    expect(complete.company.categoryId).toBe(target)
    expect(complete.company.cash).toBe(locked.company.cash)
    expect(complete.chargedFeeVnd).toBe(0)
    expect(complete.sector).toMatchObject({ currentCategoryId: target, activeProject: null, lastCompletedDay: ready })
    expect(complete.sector.recognition.find(row => row.categoryId === 'C07')).toMatchObject({ lastActiveDay: ready, evaluatedDay: ready, recognitionBps: 8001 })
    expect(advanceSectorSwitch({ company: complete.company, sector: complete.sector, content: value.content, day: ready,
      readiness: { hasSellableStock: true, suitableStorage: true, eligibleSellingPoint: true },
    })).toEqual(complete)
  })

  it.each(['hasSellableStock', 'suitableStorage', 'eligibleSellingPoint'] as const)(
    'ERROR completion waits for %s and cooldown starts at actual completion seed=1 week=7', condition => {
      const value = input()
      const pending = advance(value, 40, { [condition]: false })
      expect(pending.sector.activeProject).not.toBeNull()
      expect(pending.sector.lastCompletedDay).toBeNull()
      expect(pending.company.categoryId).toBe('C07')
      const completed = advanceSectorSwitch({ company: pending.company, sector: pending.sector, content, day: 42,
        readiness: { hasSellableStock: true, suitableStorage: true, eligibleSellingPoint: true },
      })
      const next = { ...value, company: completed.company, sector: completed.sector, commands: [{ type: 'SWITCH_SECTOR' as const, targetCategoryId: 'C07' }] }
      expect(validation({ ...next, day: 55 }).blockers).toEqual(['COOLDOWN'])
      expect(() => lock({ ...next, day: 55 })).toThrow('COOLDOWN')
      expect(validation({ ...next, day: 56 }).blockers).toEqual([])
      expect(lock({ ...next, day: 56 }).sector.activeProject?.committedDay).toBe(56)
    },
  )

  it('ERROR return uses decayed record not a new transfer or accumulation seed=1 week=9', () => {
    const value = input('C06')
    const complete = advance(value, 35)
    const returning = { ...value, company: complete.company, sector: complete.sector, day: 49,
      projectId: 'pivot_2', commands: [{ type: 'SWITCH_SECTOR' as const, targetCategoryId: 'C07' }], returnRetentionBps: 5000,
    }
    const locked = lock(returning)
    expect(locked.sector.activeProject?.initialRecognitionBps).toBe(4000)
    expect(locked.sector.activeProject?.initialRecognitionBps).toBeGreaterThan(1500)
    const back = advance(returning, 63)
    expect(back.sector.recognition).toHaveLength(2)
    expect(back.sector.recognition.find(row => row.categoryId === 'C07')?.recognitionBps).toBe(4000)
    const again = { ...value, company: back.company, sector: back.sector, day: 77, projectId: 'pivot_3', returnRetentionBps: 5000 }
    expect(lock(again).sector.activeProject?.initialRecognitionBps).toBe(450)
    expect(back.sector.recognition.find(row => row.categoryId === 'C07')?.recognitionBps).toBe(4000)
  })

  it.each([0, 10_000])('ERROR fit=%s and zero return retention seed=1 week=4', fit => {
    const value = input()
    value.regionalFitBps = fit
    expect(lock(value).sector.activeProject?.initialRecognitionBps).toBe(fit === 0 ? 0 : 4000)
    value.sector.recognition.push({ categoryId: 'C01', recognitionBps: 9999, lastActiveDay: 0, evaluatedDay: 0 })
    value.returnRetentionBps = 0
    expect(lock(value).sector.activeProject?.initialRecognitionBps).toBe(0)
    value.sector.recognition[1].evaluatedDay = value.day
    expect(() => lock(value)).toThrow('without elapsed time')
  })

  it('ERROR manual and auto PO eligibility changes at commitment not at completion seed=1 week=5', () => {
    const value = input('C06')
    expect(canPlaceSectorPurchaseOrder(value.sector, 'C07')).toBe(true)
    expect(canPlaceSectorPurchaseOrder(value.sector, 'C06')).toBe(false)
    const pending = lock(value).sector
    expect(pending.currentCategoryId).toBe('C07')
    expect(canPlaceSectorPurchaseOrder(pending, 'C07')).toBe(false)
    expect(canPlaceSectorPurchaseOrder(pending, 'C06')).toBe(true)
    expect(canPlaceSectorPurchaseOrder(pending, 'C01')).toBe(false)
    const complete = advance(value, 35).sector
    expect(canPlaceSectorPurchaseOrder(complete, 'C07')).toBe(false)
    expect(canPlaceSectorPurchaseOrder(complete, 'C06')).toBe(true)
    expect(complete.recognition.map(row => row.categoryId)).toEqual(['C07', 'C06'])
  })

  it('ERROR no stock/debt/PO duplication or workforce/tech/site reset seed=1 week=6', () => {
    const value = input('C06')
    const state = structuredClone(fixtureInventoryCase.state)
    const companyId = value.company.id
    state.purchaseOrders.push({ id: 'signed', companyId, supplierId: 'noodle_supplier', skuId: 'noodle_cup', qty: 10,
      unitCostVnd: 7000, placedDay: 20, etaDay: 24, payableId: 'ap' })
    state.payables.push({ id: 'ap', companyId, supplierId: 'noodle_supplier', purchaseOrderId: 'signed', amountVnd: 70_000, outstandingVnd: 70_000, dueDay: 31 })
    state.receivables.push({ id: 'ar', companyId, outletId: 'gt_factory_01', invoiceId: 'invoice', amountVnd: 90_000, outstandingVnd: 80_000, dueDay: 28 })
    const canonical = { ...state, loans: [{ id: 'loan', outstandingVnd: 4_000_000 }], technology: [{ id: 'license', star: 3 }], sites: [{ id: 'site', rentVnd: 2_000_000 }] }
    const before = structuredClone(canonical)
    const result = advance(value, 40)
    const next = { ...canonical, companies: [result.company] }
    const { companies: _beforeCompanies, ...retainedBefore } = before
    const { companies: _afterCompanies, ...retainedAfter } = next
    expect(retainedAfter).toEqual(retainedBefore)
    expect(next.inventoryLots).toBe(canonical.inventoryLots)
    expect(next.purchaseOrders).toBe(canonical.purchaseOrders)
    expect(next.payables).toBe(canonical.payables)
    expect(next.receivables).toBe(canonical.receivables)
    expect(result.company).toEqual({ ...value.company, cash: value.company.cash - 24_000_000, categoryId: 'C06' })
    expect(canonical).toEqual(before)
  })

  it('ERROR boundary validation rejects forged commands values content and mismatched state seed=1 week=4', () => {
    const badCommand = { ...input(), commands: [{ type: 'SWITCH_SECTOR', targetCategoryId: 'C01', feeVnd: 0 }] }
    expect(() => lock(badCommand as SectorLockInput)).toThrow()
    for (const amount of [-1, 0.5, Number.NaN, Number.POSITIVE_INFINITY, Number.MAX_SAFE_INTEGER + 1]) {
      expect(() => lock({ ...input(), reservedCashVnd: amount })).toThrow()
    }
    expect(() => lock({ ...input(), regionalFitBps: 10_001 })).toThrow()
    expect(() => lock({ ...input(), returnRetentionBps: -1 })).toThrow()
    expect(() => lock({ ...input(), projectId: '../bad' })).toThrow()
    expect(() => lock({ ...input(), day: 10_000 })).toThrow()
    const badContent = input()
    badContent.content.rules[0].preparationDays = 14
    expect(() => lock(badContent)).toThrow()
    const mismatch = input()
    mismatch.sector.companyId = 'someone_else'
    expect(() => lock(mismatch)).toThrow('canonical company')
    mismatch.sector.companyId = mismatch.company.id
    mismatch.company.categoryId = 'C06'
    expect(() => lock(mismatch)).toThrow('canonical company')
    expect(() => lock({ ...input(), day: 20 })).toThrow('future activity')
    const missing = input()
    missing.content.profiles = missing.content.profiles.filter(row => row.categoryId !== 'C07')
    expect(() => lock(missing)).toThrow('unknown sector')
    expect(() => canPlaceSectorPurchaseOrder(input().sector, '../bad')).toThrow()
  })

  it('ERROR safe integer arithmetic rejects preview overflow without charging seed=1 week=4', () => {
    const value = input()
    value.company.cash = Number.MAX_SAFE_INTEGER
    value.costs.openingStockVnd = Number.MAX_SAFE_INTEGER
    const before = structuredClone(value)
    expect(() => validation(value)).toThrow('overflow')
    expect(() => lock(value)).toThrow('overflow')
    expect(value).toEqual(before)
    value.costs = { refitVnd: 0, storageVnd: 0, openingStockVnd: Number.MAX_SAFE_INTEGER - 12_000_000, twoWeekOperatingVnd: 0 }
    expect(validation(value).quote?.twoWeekCashRequiredVnd).toBe(Number.MAX_SAFE_INTEGER)
    expect(lock(value).company.cash).toBe(Number.MAX_SAFE_INTEGER - 12_000_000)
  })
})
