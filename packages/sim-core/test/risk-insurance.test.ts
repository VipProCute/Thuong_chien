import { describe, expect, it, vi } from 'vitest'
import { RiskContentSchema, type RiskCompanyState } from '@tc/contracts'
import { freezeSnapshot } from '../src/immutable-validation.ts'
import { betaRisk } from '../../content/src/beta-risk.ts'
import { chargeWeeklyPremium, isInsured, openInsuranceClaim, setInventoryInsurance, settleDueClaims } from '../src/risk/insurance.ts'

const base = (): RiskCompanyState => ({
  companyId: 'C01', lastCardRound: null, shieldThroughRound: 0, lastMajorIncidentRound: null,
  counterWindow: { resolveRound: 10, equipmentThroughRound: 9, counters: [] }, incidents: [],
  insurance: { enabled: false, coveredRound: null, averageInventoryCostVnd: 0, premiumVnd: 0, claims: [] },
})
const flood = (hazardId: 'warehouse_flood' | 'storm_flood' = 'warehouse_flood', lost = 12_345_679): RiskCompanyState['incidents'][number] => ({
  id: 'i1', source: { kind: 'HAZARD', hazardId, eventId: 'ev1' },
  scope: hazardId === 'warehouse_flood' ? { kind: 'WAREHOUSE', regionId: 'R01', companyId: 'C01', warehouseId: 'W1' } : { kind: 'REGION', regionId: 'R01' },
  startedDay: 63, endsDayExclusive: 64, affectedWeeklyVolumePacks: 100, lostVolumePacks: 0, lostStockPacks: 10,
  exposedStockCostVnd: 100_000_000, lostStockCostVnd: lost, recoveryFeeVnd: 0, directLossCapVnd: 200_000_000,
} as RiskCompanyState['incidents'][number])
const charge = (insurance: RiskCompanyState['insurance'], round: number, headroomVnd = 1e9, average = 100_000_001) =>
  chargeWeeklyPremium({ content: betaRisk, round, insurance, averageInventoryCostVnd: average, headroomVnd })
const insured = () => charge(setInventoryInsurance(base().insurance, true, 9), 10).insurance

describe('inventory insurance', () => {
  it('ERROR frozen content parses once across premiums and claims while mutable state still rejects seed=1 week=10', () => {
    const insurance = insured(), risk = { ...base(), incidents: [flood()], insurance }
    const content = freezeSnapshot(structuredClone(betaRisk))
    const premiumInput = { content, round: 11, insurance, averageInventoryCostVnd: 100_000_000, headroomVnd: 1e9 }
    const claimInput = { content, risk, eventId: 'ev1', round: 10 }
    const parse = vi.spyOn(RiskContentSchema, 'safeParse')
    try {
      for (let repeat = 0; repeat < 3; repeat++) {
        expect(chargeWeeklyPremium(premiumInput).status).toBe('COVERED')
        expect(openInsuranceClaim(claimInput).insurance.claims).toHaveLength(1)
      }
      expect(parse).toHaveBeenCalledTimes(1)
      insurance.premiumVnd = -1
      expect(() => chargeWeeklyPremium(premiumInput)).toThrow()
      expect(() => openInsuranceClaim(claimInput)).toThrow()
    } finally { parse.mockRestore() }
  })

  it.each([false, true])('ERROR mutated insurance content rejects after successful reads shallowFrozen=%s seed=1 week=10', shallowFrozen => {
    const content = structuredClone(betaRisk), insurance = insured()
    if (shallowFrozen) Object.freeze(content)
    const premiumInput = { content, round: 11, insurance, averageInventoryCostVnd: 100_000_000, headroomVnd: 1e9 }
    const claimInput = { content, risk: { ...base(), incidents: [flood()], insurance }, eventId: 'ev1', round: 10 }
    chargeWeeklyPremium(premiumInput)
    openInsuranceClaim(claimInput)
    content.insurance.payoutDelayDays = 1 as 14
    expect(() => chargeWeeklyPremium(premiumInput)).toThrow()
    expect(() => openInsuranceClaim(claimInput)).toThrow()
  })

  it('ERROR enrolling covers from next week and charges 0.3 % of average inventory with balanced lines seed=1 week=10', () => {
    const enrolled = setInventoryInsurance(base().insurance, true, 9)
    expect(charge(enrolled, 9).status).toBe('PENDING')
    expect(isInsured(enrolled, 9)).toBe(false)
    const week = charge(enrolled, 10)
    expect(week).toMatchObject({ status: 'COVERED', premiumVnd: 300_000 })
    expect(week.lines.reduce((sum, line) => sum + line.debit - line.credit, 0)).toBe(0)
    expect(week.lines).toEqual([
      { account: 'cash', debit: 0, credit: 300_000 }, { account: 'insurance', debit: 300_000, credit: 0 },
    ])
    expect(isInsured(week.insurance, 10)).toBe(true)
    expect(isInsured(week.insurance, 11)).toBe(false)
    expect(setInventoryInsurance(week.insurance, true, 10)).toEqual(week.insurance)
    expect(charge(base().insurance, 10).status).toBe('NOT_ENROLLED')
    expect(setInventoryInsurance(week.insurance, false, 10)).toMatchObject({ enabled: false, coveredRound: null })
  })

  it('ERROR unaffordable premium lapses the week without charging seed=1 week=10', () => {
    const lapsed = charge(setInventoryInsurance(base().insurance, true, 9), 10, 299_999)
    expect(lapsed).toMatchObject({ status: 'LAPSED', premiumVnd: 0, lines: [] })
    expect(isInsured(lapsed.insurance, 10)).toBe(false)
  })

  it('ERROR pays 80 % of lost stock cost once, after 14 days, never early or twice seed=1 week=10', () => {
    const risk = { ...base(), incidents: [flood()], insurance: insured() }
    const claimed = openInsuranceClaim({ content: betaRisk, risk, eventId: 'ev1', round: 10 })
    const [claim] = claimed.insurance.claims
    expect(claim).toMatchObject({ coveredLostCostVnd: 12_345_679, payoutVnd: 9_876_543, incurredDay: 63, dueDay: 77, paidDay: null })
    expect(openInsuranceClaim({ content: betaRisk, risk: claimed, eventId: 'ev1', round: 10 })).toEqual(claimed)
    expect(settleDueClaims({ risk: claimed, day: 76 }).paid).toEqual([])
    const settled = settleDueClaims({ risk: claimed, day: 80 })
    expect(settled.paid).toHaveLength(1)
    expect(settled.paid[0].lines.reduce((sum, line) => sum + line.debit - line.credit, 0)).toBe(0)
    expect(settled.paid[0].lines).toEqual([
      { account: 'cash', debit: 9_876_543, credit: 0 }, { account: 'insurance', debit: 0, credit: 9_876_543 },
    ])
    expect(settled.risk.insurance.claims[0].paidDay).toBe(80)
    expect(settleDueClaims({ risk: settled.risk, day: 90 }).paid).toEqual([])
    expect(claimed.insurance.claims[0].paidDay).toBeNull()
    expect(claim.payoutVnd).toBeLessThan(claim.coveredLostCostVnd)
  })

  it('ERROR ineligible losses never open a claim: uninsured week, wrong peril, no stock lost, same-week enrolment seed=1 week=10', () => {
    const open = (risk: RiskCompanyState) => openInsuranceClaim({ content: betaRisk, risk, eventId: 'ev1', round: 10 }).insurance.claims
    expect(open({ ...base(), incidents: [flood()] })).toEqual([])
    expect(open({ ...base(), incidents: [flood('storm_flood')], insurance: insured() })).toEqual([])
    expect(open({ ...base(), incidents: [flood('warehouse_flood', 0)], insurance: insured() })).toEqual([])
    expect(open({ ...base(), incidents: [flood()], insurance: setInventoryInsurance(base().insurance, true, 10) })).toEqual([])
    expect(() => openInsuranceClaim({ content: betaRisk, risk: base(), eventId: 'nope', round: 10 })).toThrow()
  })

  it('ERROR insurance cannot profit: premium plus a full-loss claim stays below the stock lost seed=1 week=10', () => {
    const week = charge(setInventoryInsurance(base().insurance, true, 9), 10, 1e9, 100_000_000)
    const lost = 15_000_000
    const risk = openInsuranceClaim({ content: betaRisk, risk: { ...base(), incidents: [flood('warehouse_flood', lost)], insurance: week.insurance }, eventId: 'ev1', round: 10 })
    expect(risk.insurance.claims[0].payoutVnd - week.premiumVnd).toBeLessThan(lost)
  })
})
