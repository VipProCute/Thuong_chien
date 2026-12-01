import { describe, expect, it } from 'vitest'
import type { Account, LedgerEntry } from '@tc/contracts'
import { betaTech } from '../../content/src/beta-tech.ts'
import { applySupplyPassiveEffects, getSupplyPassiveEffects } from '../src/tech/supply.ts'
import { calculateTechRoi, type TechRoiEffect, type TechRoiInput } from '../src/tech/roi.ts'

function entry(txId: string, week: number, account: Account, amount: number, credit: Account = 'cash'): LedgerEntry {
  return {
    txId, companyId: 'player', week, day: 7, cause: 'Opaque accounting description',
    lines: [{ account, debit: amount, credit: 0 }, { account: credit, debit: 0, credit: amount }],
  }
}

// GDD §5.4: TMS 2★ costs 20M + 40M; saving 6M minus 1M weekly upkeep = 12-week payback.
function fixture(nets = [5_000_000, 5_000_000, 5_000_000, 5_000_000]): TechRoiInput {
  return {
    companyId: 'player', productId: 'viettel_tms', throughWeek: nets.length + 1,
    acquisitionTxIds: ['purchase', 'upgrade'],
    ledger: [entry('purchase', 1, 'tech_asset', 20_000_000), entry('upgrade', 1, 'tech_asset', 40_000_000),
      ...nets.map((_, index) => entry(`fee_w${index + 2}`, index + 1, 'tech_fees', 1_000_000))],
    weeks: nets.map((net, index) => ({
      week: index + 2, recurringFeeTxIds: [`fee_w${index + 2}`],
      effects: [{ recordId: `freight_w${index + 2}`, scope: 'variable_freight',
        eligibleBaseCostVnd: 30_000_000, eligiblePaidCostVnd: 30_000_000 - net - 1_000_000 }],
    })),
  }
}

function freeze<T>(value: T): T {
  if (value && typeof value === 'object') {
    Object.values(value).forEach(freeze)
    Object.freeze(value)
  }
  return value
}

describe('tech ROI and effect attribution', () => {
  it('ERROR GDD TMS example uses actual purchase/upgrade payments and four observed weeks week=5', () => {
    const input = fixture()
    const effects = getSupplyPassiveEffects(betaTech, { wms: null, tms: 2, scm: null, rpa: null })
    const paid = applySupplyPassiveEffects({ effects, caps: betaTech.rules.caps, bases: {
      processLossPacks: 0, theftLossPacks: 0, expiredLossPacks: 0,
      warehousePickCapacityPacks: 0, otherFulfilmentCapacityPacks: 0,
      variableFreightVnd: 30_000_000, fixedFreightVnd: 12_000_000, warehouseCostVnd: 7_000_000,
      variableAdminVnd: 0, fixedWagesVnd: 5_000_000, adminWorkloadUnits: 0, supplierDelayRiskBps: 0,
    } })
    for (const week of input.weeks) week.effects[0]!.eligiblePaidCostVnd = paid.variableFreightVnd
    const result = calculateTechRoi(input)
    expect(result).toMatchObject({
      companyId: 'player', productId: 'viettel_tms', throughWeek: 5,
      totalAcquisitionCostVnd: 60_000_000, rollingWindowWeeks: 4, rollingObservedWeeks: 4,
      rollingPositiveNetSavingVnd: 5_000_000, estimatedPaybackWeeks: 12, paybackUnavailableReason: null,
      latest: { eligibleBaseCostVnd: 30_000_000, eligiblePaidCostVnd: 24_000_000,
        directSavingVnd: 6_000_000, recurringFeeVnd: 1_000_000, netSavingVnd: 5_000_000, measuredEffects: 1 },
    })
    expect(result.latest!.effects[0]!.directSavingVnd).toBe(6_000_000)
  })

  it('ERROR screen 13 WMS fixture includes discounted upkeep but never prices extra pick capacity week=5', () => {
    const input = fixture()
    input.productId = 'viettel_wms'
    input.weeks.forEach(week => {
      week.effects = [
        { recordId: `loss_w${week.week}`, scope: 'process_loss', eligibleBaseCostVnd: 14_000_000, eligiblePaidCostVnd: 9_100_000 },
        { recordId: `pick_w${week.week}`, scope: 'warehouse_pick', eligibleBaseCostVnd: null, eligiblePaidCostVnd: null },
      ]
    })
    input.ledger = input.ledger.map(row => row.txId.startsWith('fee_') ? entry(row.txId, row.week, 'tech_fees', 950_000) : row)
    const result = calculateTechRoi(input)
    expect(result.latest).toMatchObject({
      directSavingVnd: 4_900_000, recurringFeeVnd: 950_000, netSavingVnd: 3_950_000, measuredEffects: 1,
    })
    expect(result.latest!.effects.find(effect => effect.scope === 'warehouse_pick')!.directSavingVnd).toBeNull()
    expect(result.estimatedPaybackWeeks).toBeCloseTo(60_000_000 / 3_950_000)
  })

  it('ERROR attributable rerolls and vendor-switch spend increase acquisition cost, unrelated expenses do not week=5', () => {
    const input = fixture()
    input.ledger.push(entry('reroll', 1, 'tech_fees', 5_000_000), entry('switch', 2, 'tech_fees', 2_000_000),
      entry('unrelated_capacity', 3, 'tech_fees', 50_000_000), entry('unrelated_rent', 4, 'rent', 9_000_000))
    input.acquisitionTxIds.push('reroll', 'switch')
    expect(calculateTechRoi(input)).toMatchObject({ totalAcquisitionCostVnd: 67_000_000, estimatedPaybackWeeks: 13.4 })
  })

  it('ERROR rolling window is four calendar weeks, not four profitable weeks or all history week=6', () => {
    const result = calculateTechRoi(fixture([20_000_000, 5_000_000, -5_000_000, 0, 4_000_000]))
    expect(result).toMatchObject({ rollingObservedWeeks: 4, rollingPositiveNetSavingVnd: 1_000_000, estimatedPaybackWeeks: 60 })
  })

  it('ERROR sparse observed weeks are disclosed, not filled with fictitious zeros week=5', () => {
    const input = fixture()
    input.weeks = input.weeks.filter(week => week.week === 2 || week.week === 5)
    expect(calculateTechRoi(input)).toMatchObject({ rollingObservedWeeks: 2, rollingPositiveNetSavingVnd: 5_000_000, estimatedPaybackWeeks: 12 })
  })

  it.each([0, -1_000_000])('ERROR non-positive current net suppresses positive historical payback net=%i week=5', net => {
    const result = calculateTechRoi(fixture([5_000_000, 5_000_000, 5_000_000, net]))
    expect(result.rollingPositiveNetSavingVnd).toBeGreaterThan(0)
    expect(result).toMatchObject({ estimatedPaybackWeeks: null, paybackUnavailableReason: 'NON_POSITIVE_NET_SAVING' })
  })

  it('ERROR a profitable current week cannot mask negative rolling savings week=5', () => {
    expect(calculateTechRoi(fixture([-5_000_000, -5_000_000, -5_000_000, 1_000_000]))).toMatchObject({
      rollingPositiveNetSavingVnd: 0, estimatedPaybackWeeks: null, paybackUnavailableReason: 'NON_POSITIVE_NET_SAVING',
    })
  })

  it('ERROR partial history floors average VND once, payback may be fractional weeks week=4', () => {
    const result = calculateTechRoi(fixture([1, 2, 2]))
    expect(result).toMatchObject({ rollingObservedWeeks: 3, rollingPositiveNetSavingVnd: 1, estimatedPaybackWeeks: 60_000_000 })
    expect(calculateTechRoi(fixture([7_000_000])).estimatedPaybackWeeks).toBeCloseTo(60 / 7)
  })

  it('ERROR no current observation never reuses stale profitable history week=5', () => {
    const input = fixture()
    input.weeks.pop()
    expect(calculateTechRoi(input)).toMatchObject({ latest: null, estimatedPaybackWeeks: null, paybackUnavailableReason: 'NO_OBSERVATIONS' })
    input.weeks = []
    expect(calculateTechRoi(input)).toMatchObject({ weeks: [], rollingObservedWeeks: 0, rollingPositiveNetSavingVnd: null })
  })

  it.each(['observed_history', 'observed_data', 'forecast_residual', 'web', 'warehouse_pick'] as const)(
    'ERROR unmeasured information/capacity/security has no promised ROI scope=%s week=5', scope => {
      const input = fixture()
      for (const week of input.weeks) week.effects = [{ recordId: `unmeasured_w${week.week}`, scope,
        eligibleBaseCostVnd: null, eligiblePaidCostVnd: null }]
      expect(calculateTechRoi(input)).toMatchObject({
        latest: { directSavingVnd: 0, recurringFeeVnd: 1_000_000, netSavingVnd: -1_000_000, measuredEffects: 0 },
        estimatedPaybackWeeks: null, paybackUnavailableReason: 'UNMEASURED_BENEFIT',
      })
    },
  )

  it('ERROR no incident is unmeasured, a measured zero eligible cost is zero saving week=5', () => {
    const input = fixture()
    for (const week of input.weeks) week.effects = []
    expect(calculateTechRoi(input).paybackUnavailableReason).toBe('UNMEASURED_BENEFIT')
    input.weeks[3]!.effects.push({ recordId: 'zero_loss', scope: 'theft_loss', eligibleBaseCostVnd: 0, eligiblePaidCostVnd: 0 })
    expect(calculateTechRoi(input)).toMatchObject({ latest: { directSavingVnd: 0, measuredEffects: 1 },
      estimatedPaybackWeeks: null, paybackUnavailableReason: 'NON_POSITIVE_NET_SAVING' })
  })

  it('ERROR measured realized security savings are distinct from hypothetical risk avoidance week=5', () => {
    const input = fixture()
    input.productId = 'viettel_soc_siem'
    for (const week of input.weeks) week.effects[0]!.scope = 'countered_cyber_loss'
    expect(calculateTechRoi(input).estimatedPaybackWeeks).toBe(12)
  })

  it('ERROR already-composed scoped cost slices sum without recomputing discounts week=2', () => {
    const input = fixture([5_000_000])
    input.weeks[0]!.effects.push({ recordId: 'admin', scope: 'variable_admin', eligibleBaseCostVnd: 1_000_000, eligiblePaidCostVnd: 800_000 })
    expect(calculateTechRoi(input).latest).toMatchObject({
      eligibleBaseCostVnd: 31_000_000, eligiblePaidCostVnd: 24_800_000,
      directSavingVnd: 6_200_000, recurringFeeVnd: 1_000_000, netSavingVnd: 5_200_000, measuredEffects: 2,
    })
  })

  it('ERROR upkeep payable is expensed once; later arrears settlement is not another fee week=5', () => {
    const input = fixture()
    input.ledger = input.ledger.map(row => row.txId === 'fee_w5' ? entry(row.txId, 4, 'tech_fees', 1_000_000, 'payable') : row)
    input.ledger.push(entry('settlement', 5, 'payable', 1_000_000))
    expect(calculateTechRoi(input).latest!.recurringFeeVnd).toBe(1_000_000)
    input.weeks[3]!.recurringFeeTxIds.push('settlement')
    expect(() => calculateTechRoi(input)).toThrow('ROI cost must be')
  })

  it('ERROR fees booked in the service week are allowed, remote accruals are rejected week=5', () => {
    const input = fixture()
    input.ledger.find(row => row.txId === 'fee_w5')!.week = 5
    expect(calculateTechRoi(input).latest!.recurringFeeVnd).toBe(1_000_000)
    input.ledger.find(row => row.txId === 'fee_w5')!.week = 3
    expect(() => calculateTechRoi(input)).toThrow('service week or preceding lock')
  })

  it('ERROR sale disposal cannot be reclassified as acquisition spend or recurring upkeep week=5', () => {
    const input = fixture()
    input.ledger.push({ ...entry('sale', 5, 'cash', 24_000_000, 'tech_asset'), lines: [
      { account: 'cash', debit: 24_000_000, credit: 0 },
      { account: 'tech_fees', debit: 36_000_000, credit: 0 },
      { account: 'tech_asset', debit: 0, credit: 60_000_000 },
    ] })
    input.acquisitionTxIds.push('sale')
    expect(() => calculateTechRoi(input)).toThrow('ROI cost must be')
    input.acquisitionTxIds.pop()
    input.weeks[3]!.recurringFeeTxIds.push('sale')
    expect(() => calculateTechRoi(input)).toThrow('ROI cost must be')
  })

  it('ERROR rejects duplicate costs, cross-bucket reuse, missing transactions and duplicate observations week=5', () => {
    const cases: ((input: TechRoiInput) => void)[] = [
      input => input.acquisitionTxIds.push('purchase'),
      input => input.acquisitionTxIds.push('missing'),
      input => input.acquisitionTxIds.push('fee_w5'),
      input => input.weeks[3]!.recurringFeeTxIds.push('fee_w5'),
      input => input.weeks[2]!.recurringFeeTxIds.push('fee_w5'),
      input => input.weeks.push(input.weeks[0]!),
      input => input.weeks[3]!.effects.push(input.weeks[0]!.effects[0]!),
      input => input.ledger.push(input.ledger[0]!),
    ]
    for (const change of cases) {
      const input = fixture()
      change(input)
      expect(() => calculateTechRoi(input)).toThrow()
    }
  })

  it('ERROR rejects foreign or future ledger and future effects instead of consulting hidden data week=5', () => {
    const input = fixture()
    input.ledger[0]!.companyId = 'competitor'
    expect(() => calculateTechRoi(input)).toThrow('own completed ledger')
    input.ledger[0]!.companyId = 'player'
    input.ledger[0]!.week = 6
    expect(() => calculateTechRoi(input)).toThrow('own completed ledger')
    input.ledger[0]!.week = 1
    input.weeks[3]!.week = 6
    expect(() => calculateTechRoi(input)).toThrow('future ROI observation')
  })

  it('ERROR rejects malformed ledger, money, ids, scopes, partial measurements and nonmonetary cash benefits week=5', () => {
    for (const bad of [-1, 0.5, Number.MAX_SAFE_INTEGER + 1, NaN, Infinity]) {
      const input = fixture()
      input.weeks[0]!.effects[0]!.eligibleBaseCostVnd = bad
      expect(() => calculateTechRoi(input)).toThrow()
      input.weeks[0]!.effects[0]!.eligibleBaseCostVnd = 30_000_000
      input.ledger[0]!.lines[0]!.debit = bad
      expect(() => calculateTechRoi(input)).toThrow()
    }
    const cases: ((input: TechRoiInput) => void)[] = [
      input => input.ledger[0]!.lines[0]!.debit++,
      input => { input.productId = 'unknown_tms' },
      input => { input.throughWeek = 53 },
      input => { input.weeks[0]!.effects[0]!.eligiblePaidCostVnd = null },
      input => { input.weeks[0]!.effects[0]!.scope = 'forecast_residual' },
      input => { input.weeks[0]!.effects[0]!.scope = 'invalid' as TechRoiEffect['scope'] },
    ]
    for (const change of cases) {
      const input = fixture()
      change(input)
      expect(() => calculateTechRoi(input)).toThrow()
    }
  })

  it('ERROR paid costs above the eligible base remain signed losses, not positive savings week=2', () => {
    const result = calculateTechRoi(fixture([-2_000_000]))
    expect(result.latest).toMatchObject({ eligibleBaseCostVnd: 30_000_000, eligiblePaidCostVnd: 31_000_000,
      directSavingVnd: -1_000_000, netSavingVnd: -2_000_000 })
    expect(result.estimatedPaybackWeeks).toBeNull()
  })

  it('ERROR an unmeasured incident-free week still contributes its real fee to rolling net week=5', () => {
    const input = fixture()
    input.weeks[1]!.effects = []
    expect(calculateTechRoi(input)).toMatchObject({
      rollingObservedWeeks: 4, rollingPositiveNetSavingVnd: 3_500_000,
      estimatedPaybackWeeks: 60_000_000 / 3_500_000,
    })
  })

  it('ERROR final Beta week accepts a preceding-lock accrual without inventing future benefits week=52', () => {
    const input = fixture([5_000_000])
    input.throughWeek = 52
    input.weeks[0]!.week = 52
    input.ledger.find(row => row.txId === 'fee_w2')!.week = 51
    expect(calculateTechRoi(input)).toMatchObject({
      throughWeek: 52, rollingObservedWeeks: 1, latest: { week: 52 }, estimatedPaybackWeeks: 12,
    })
  })

  it('ERROR safe integer maxima average exactly even when four-week intermediate sum exceeds safe range week=5', () => {
    const input = fixture()
    const max = Number.MAX_SAFE_INTEGER
    input.acquisitionTxIds = ['purchase']
    input.ledger = [entry('purchase', 1, 'tech_asset', max)]
    for (const week of input.weeks) {
      week.recurringFeeTxIds = []
      week.effects[0]!.eligibleBaseCostVnd = max
      week.effects[0]!.eligiblePaidCostVnd = 0
    }
    expect(calculateTechRoi(input)).toMatchObject({
      totalAcquisitionCostVnd: max, rollingPositiveNetSavingVnd: max, estimatedPaybackWeeks: 1,
    })
  })

  it('ERROR rejects aggregate acquisition/base/paid/fee and signed net overflow week=5', () => {
    const max = Number.MAX_SAFE_INTEGER
    const cases: ((input: TechRoiInput) => void)[] = [
      input => { input.ledger[0] = entry('purchase', 1, 'tech_asset', max) },
      input => input.weeks[3]!.effects.push({ recordId: 'overflow', scope: 'process_loss', eligibleBaseCostVnd: max, eligiblePaidCostVnd: 0 }),
      input => input.weeks[3]!.effects.push({ recordId: 'overflow', scope: 'process_loss', eligibleBaseCostVnd: 0, eligiblePaidCostVnd: max }),
      input => {
        input.ledger.push(entry('extra_fee', 4, 'tech_fees', max))
        input.weeks[3]!.recurringFeeTxIds.push('extra_fee')
      },
      input => {
        input.weeks[3]!.effects[0]!.eligibleBaseCostVnd = 0
        input.weeks[3]!.effects[0]!.eligiblePaidCostVnd = max
      },
    ]
    for (const change of cases) {
      const input = fixture()
      change(input)
      expect(() => calculateTechRoi(input)).toThrow('ROI arithmetic overflow')
    }
  })

  it('ERROR resolution is deterministic, order independent, and never mutates frozen records week=5', () => {
    const input = fixture()
    input.weeks[3]!.effects.push({ recordId: 'another', scope: 'theft_loss', eligibleBaseCostVnd: 1, eligiblePaidCostVnd: 0 })
    freeze(input)
    const before = JSON.stringify(input)
    const result = calculateTechRoi(input)
    expect(calculateTechRoi(input)).toEqual(result)
    expect(calculateTechRoi({ ...input, ledger: [...input.ledger].reverse(), acquisitionTxIds: [...input.acquisitionTxIds].reverse(),
      weeks: [...input.weeks].reverse().map(week => ({ ...week, effects: [...week.effects].reverse() })) })).toEqual(result)
    expect(JSON.stringify(input)).toBe(before)
  })
})
