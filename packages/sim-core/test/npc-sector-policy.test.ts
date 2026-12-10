import { describe, expect, it } from 'vitest'
import { CommandSchema, fixtureInventoryCase } from '@tc/contracts'
import { decideNpcSectorCommands, type NpcSectorPolicyInput } from '../src/npc/sector-policy.ts'
import { advanceSectorSwitch, lockSectorSwitch, validateSectorSwitch } from '../src/sector.ts'

// Synthetic public estimates test decisions, not calibrated cross-sector demand or balance.
function input(): NpcSectorPolicyInput {
  const company = structuredClone(fixtureInventoryCase.state.companies[0])
  company.profile = 'COST_LEADER'
  const profile = { categoryId: 'C07', storageGroupId: 'ambient', outletNetworkId: 'gt', primaryBuyerGroupId: 'households' }
  return {
    company,
    sector: {
      companyId: company.id, currentCategoryId: 'C07', activeProject: null, lastCompletedDay: null,
      recognition: [{ categoryId: 'C07', recognitionBps: 8000, lastActiveDay: 21, evaluatedDay: 21 }],
    },
    content: {
      profiles: [profile, { ...profile, categoryId: 'C01' }, { ...profile, categoryId: 'C06', storageGroupId: 'chilled' }],
      rules: [
        { kind: 'NEAR', feeVnd: 12_000_000, preparationDays: 7, recognitionTransferCapBps: 5000 },
        { kind: 'FAR', feeVnd: 24_000_000, preparationDays: 14, recognitionTransferCapBps: 1500 },
      ],
      cooldownDays: 14,
    },
    day: 21, reservedCashVnd: 0, weeksRemaining: 49, evaluationWeeks: 5,
    publicFacts: {
      regionId: 'industrial', observedDay: 21, stayWeeklyContributionVnd: 10_000_000,
      candidates: [{
        targetCategoryId: 'C01', targetStorageAvailable: true,
        costs: { refitVnd: 1_000_000, storageVnd: 2_000_000, openingStockVnd: 3_000_000, twoWeekOperatingVnd: 4_000_000 },
        weeklyContributionVnd: 20_000_000, liquidationLossVnd: 0,
      }],
    },
  }
}
function draft(value: NpcSectorPolicyInput) {
  const { costs, targetStorageAvailable } = value.publicFacts.candidates[0]
  return {
    company: value.company, sector: value.sector, content: value.content, day: value.day,
    reservedCashVnd: value.reservedCashVnd, weeksRemaining: value.weeksRemaining, paybackWeeks: null,
    commands: decideNpcSectorCommands(value), costs, targetStorageAvailable,
  }
}
function proposal(value: NpcSectorPolicyInput) {
  return validateSectorSwitch(draft(value))
}
function freeze(value: object): void {
  Object.freeze(value)
  for (const child of Object.values(value)) if (child !== null && typeof child === 'object') freeze(child)
}

describe('standalone NPC sector policy', () => {
  it('ERROR profitable proposal uses the same command and sector validator seed=1 week=4', () => {
    const value = input()
    const commands = decideNpcSectorCommands(value)
    expect(commands).toEqual([{ type: 'SWITCH_SECTOR', targetCategoryId: 'C01' }])
    expect(commands.every(command => CommandSchema.safeParse(command).success)).toBe(true)
    expect(proposal(value)).toMatchObject({ blockers: [], warnings: [], quote: { kind: 'NEAR', twoWeekCashRequiredVnd: 22_000_000 } })
    const locked = lockSectorSwitch({
      ...draft(value), commands,
      projectId: 'npc_pivot', regionalFitBps: 10_000, returnRetentionBps: 10_000,
    })
    expect(locked.chargedFeeVnd).toBe(12_000_000)
  })

  it('ERROR cost-recovery hysteresis includes preparation loss and rejects break-even seed=1 week=4', () => {
    const value = input()
    // T393: four selling weeks × 10M gain = 10M foregone + 15M fee/refit/storage + a 15M investment-sized margin.
    value.publicFacts.candidates[0].weeklyContributionVnd = 19_999_999
    expect(decideNpcSectorCommands(value)).toEqual([])
    value.publicFacts.candidates[0].weeklyContributionVnd++
    expect(decideNpcSectorCommands(value)).toHaveLength(1)
    value.publicFacts.candidates[0].liquidationLossVnd = 4
    expect(decideNpcSectorCommands(value)).toEqual([])
  })

  it('ERROR working capital must be funded but is not charged again as an expense seed=1 week=4', () => {
    const value = input()
    const costs = value.publicFacts.candidates[0].costs
    costs.openingStockVnd = 100_000_000
    costs.twoWeekOperatingVnd = 100_000_000
    expect(decideNpcSectorCommands(value)).toHaveLength(1)
    value.reservedCashVnd = value.company.cash - 215_000_000
    expect(decideNpcSectorCommands(value)).toHaveLength(1)
    value.reservedCashVnd++
    expect(decideNpcSectorCommands(value)).toEqual([])
    value.reservedCashVnd = value.company.cash - 12_000_000
    expect(decideNpcSectorCommands(value)).toEqual([])
    value.reservedCashVnd++
    expect(decideNpcSectorCommands(value)).toEqual([])
  })

  it('ERROR far switch uses its own quote fee and two-week downtime seed=1 week=4', () => {
    const value = input()
    value.publicFacts.candidates[0].targetCategoryId = 'C06'
    expect(decideNpcSectorCommands(value)).toEqual([])
    value.publicFacts.candidates[0].weeklyContributionVnd = 40_000_000
    expect(decideNpcSectorCommands(value)).toEqual([{ type: 'SWITCH_SECTOR', targetCategoryId: 'C06' }])
    expect(proposal(value).quote).toMatchObject({ kind: 'FAR', readyDay: 35, switchFeeVnd: 24_000_000 })
  })

  it.each([0, 1, 2, 3])('ERROR remaining=%s never assumes income after match end seed=1 week=52', remaining => {
    const value = input()
    value.weeksRemaining = remaining
    expect(decideNpcSectorCommands(value)).toEqual([])
  })

  it('ERROR profile evaluation window bounds payback without changing human eligibility seed=1 week=4', () => {
    const value = input()
    value.evaluationWeeks = 4
    expect(decideNpcSectorCommands(value)).toEqual([])
    value.evaluationWeeks = 5
    expect(decideNpcSectorCommands(value)).toHaveLength(1)
    value.weeksRemaining = 1
    expect(validateSectorSwitch({
      ...draft(value), commands: [{ type: 'SWITCH_SECTOR', targetCategoryId: 'C01' }],
    })).toMatchObject({ blockers: [], warnings: ['LATE_SWITCH'] })
  })

  it.each([-1, 0, 10_000_000])('ERROR target contribution=%s is not a profitable improvement seed=1 week=4', contribution => {
    const value = input()
    value.publicFacts.candidates[0].weeklyContributionVnd = contribution
    expect(decideNpcSectorCommands(value)).toEqual([])
  })

  it('ERROR loss-making stay does not fabricate negative downtime cost seed=1 week=4', () => {
    const value = input()
    value.publicFacts.stayWeeklyContributionVnd = -1_000_000
    value.evaluationWeeks = 2
    // T393: 1M recovered + target must cover 15M investment twice (gain ≥ investment).
    value.publicFacts.candidates[0].weeklyContributionVnd = 28_999_999
    expect(decideNpcSectorCommands(value)).toEqual([])
    value.publicFacts.candidates[0].weeklyContributionVnd++
    expect(decideNpcSectorCommands(value)).toHaveLength(1)
  })

  it('ERROR invalid targets or unavailable storage never create channel or tech actions seed=1 week=4', () => {
    const value = input()
    value.publicFacts.candidates[0].targetStorageAvailable = false
    expect(decideNpcSectorCommands(value)).toEqual([])
    value.publicFacts.candidates[0].targetStorageAvailable = true
    for (const target of ['C07', 'unknown']) {
      value.publicFacts.candidates[0].targetCategoryId = target
      expect(decideNpcSectorCommands(value)).toEqual([])
    }
    value.publicFacts.candidates = []
    expect(decideNpcSectorCommands(value)).toEqual([])
  })

  it('ERROR selects greatest net surplus and resolves ties independently of candidate order seed=1 week=4', () => {
    const value = input()
    const first = value.publicFacts.candidates[0]
    value.content.profiles.push({ ...value.content.profiles[1], categoryId: 'C02' })
    value.publicFacts.candidates.push({ ...structuredClone(first), targetCategoryId: 'C02', weeklyContributionVnd: 21_000_000 })
    expect(decideNpcSectorCommands(value)[0].targetCategoryId).toBe('C02')
    value.publicFacts.candidates[1].weeklyContributionVnd = first.weeklyContributionVnd
    expect(decideNpcSectorCommands(value)[0].targetCategoryId).toBe('C01')
    value.publicFacts.candidates.reverse()
    expect(decideNpcSectorCommands(value)[0].targetCategoryId).toBe('C01')
  })

  it('ERROR an active project cannot be replaced seed=1 week=4', () => {
    const value = input()
    value.sector.activeProject = {
      id: 'existing', fromCategoryId: 'C07', toCategoryId: 'C06', kind: 'FAR',
      committedDay: 14, readyDay: 28, chargedFeeVnd: 24_000_000, initialRecognitionBps: 1200,
    }
    expect(decideNpcSectorCommands(value)).toEqual([])
  })

  it('ERROR no perpetual switch during cooldown or on unchanged economics afterwards seed=1 week=7', () => {
    const value = input()
    const locked = lockSectorSwitch({
      ...draft(value),
      projectId: 'npc_pivot', regionalFitBps: 10_000, returnRetentionBps: 10_000,
    })
    const completed = advanceSectorSwitch({ company: locked.company, sector: locked.sector, content: value.content, day: 28,
      readiness: { hasSellableStock: true, suitableStorage: true, eligibleSellingPoint: true } })
    value.company = completed.company
    value.sector = completed.sector
    value.publicFacts.candidates[0].targetCategoryId = 'C07'
    value.publicFacts.candidates[0].weeklyContributionVnd = 100_000_000
    value.day = value.publicFacts.observedDay = 41
    expect(decideNpcSectorCommands(value)).toEqual([])
    value.day = value.publicFacts.observedDay = 42
    expect(decideNpcSectorCommands(value)).toHaveLength(1)
    value.publicFacts.stayWeeklyContributionVnd = 20_000_000
    value.publicFacts.candidates[0].weeklyContributionVnd = 10_000_000
    expect(decideNpcSectorCommands(value)).toEqual([])
    value.publicFacts.observedDay = 27
    expect(decideNpcSectorCommands(value)).toEqual([])
  })

  it('ERROR no future foreign-region or stale public observations seed=1 week=4', () => {
    const value = input()
    value.publicFacts.observedDay = 22
    expect(() => decideNpcSectorCommands(value)).toThrow('already observed')
    value.publicFacts.observedDay = 21
    value.publicFacts.regionId = 'residential'
    expect(() => decideNpcSectorCommands(value)).toThrow('current region')
    value.publicFacts.regionId = 'industrial'
    value.publicFacts.observedDay = 14
    expect(decideNpcSectorCommands(value)).toHaveLength(1)
    value.publicFacts.observedDay = 13
    expect(decideNpcSectorCommands(value)).toEqual([])
  })

  it('ERROR deterministic pure policy does not mutate even frozen owner inputs seed=1 week=4', () => {
    const value = input()
    const before = structuredClone(value)
    freeze(value)
    const result = decideNpcSectorCommands(value)
    expect(decideNpcSectorCommands(value)).toEqual(result)
    expect(value).toEqual(before)
    result[0].targetCategoryId = 'C06'
    expect(decideNpcSectorCommands(value)[0].targetCategoryId).toBe('C01')
  })

  it('ERROR strict boundary rejects hidden state duplicate candidates and invalid canonical context seed=1 week=4', () => {
    const value = input()
    expect(() => decideNpcSectorCommands({ ...value, marketMemory: {} } as NpcSectorPolicyInput)).toThrow()
    value.publicFacts.candidates.push(structuredClone(value.publicFacts.candidates[0]))
    expect(() => decideNpcSectorCommands(value)).toThrow('Duplicate sector candidate')
    value.publicFacts.candidates = []
    value.reservedCashVnd = value.company.cash + 1
    expect(() => decideNpcSectorCommands(value)).toThrow('Reserved cash')
    value.reservedCashVnd = 0
    value.company.categoryId = 'C01'
    expect(() => decideNpcSectorCommands(value)).toThrow('canonical company')
  })

  it.each([-1, 0.5, Number.NaN, Number.POSITIVE_INFINITY, Number.MAX_SAFE_INTEGER + 1])(
    'ERROR invalid money=%s seed=1 week=4', amount => {
      const value = input()
      value.publicFacts.candidates[0].costs.openingStockVnd = amount
      expect(() => decideNpcSectorCommands(value)).toThrow()
    },
  )

  it('ERROR quote investment and projected-money overflows are rejected seed=1 week=4', () => {
    const value = input()
    value.publicFacts.candidates[0].costs.openingStockVnd = Number.MAX_SAFE_INTEGER
    expect(() => decideNpcSectorCommands(value)).toThrow('quote overflow')
    value.publicFacts.candidates[0].costs.openingStockVnd = 3_000_000
    value.publicFacts.candidates[0].liquidationLossVnd = Number.MAX_SAFE_INTEGER
    expect(() => decideNpcSectorCommands(value)).toThrow('money overflow')
    value.publicFacts.candidates[0].liquidationLossVnd = 0
    value.publicFacts.candidates[0].weeklyContributionVnd = Number.MAX_SAFE_INTEGER
    expect(() => decideNpcSectorCommands(value)).toThrow('money overflow')
    value.publicFacts.stayWeeklyContributionVnd = Number.MIN_SAFE_INTEGER
    expect(() => decideNpcSectorCommands(value)).toThrow('money overflow')
  })
})
