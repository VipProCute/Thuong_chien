import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { ContentSchema } from '@tc/contracts'
import { anPhuBeta, betaToMeasure } from '../src/an-phu-beta.ts'
import { anPhuM1 } from '../src/an-phu-m1.ts'
import { betaRiskSetup, riskSetupToMeasure } from '../src/beta-risk-setup.ts'
import { createBetaSectorSetup, sectorSetupToMeasure } from '../src/beta-sector-setup.ts'

const rationale = readFileSync(new URL('../../../docs/seed-rationale.md', import.meta.url), 'utf8')

describe('T300 content-owned risk and sector setup', () => {
  it('ERROR T300 parses dormant risk terms without opting legacy content in', () => {
    expect(ContentSchema.parse(anPhuBeta).riskSetup).toEqual(betaRiskSetup)
    expect(betaRiskSetup.settings).toEqual({ disruptionEnabled: false, cyberEnabled: false, hazardsEnabled: false, peace: false })
    expect(anPhuM1).not.toHaveProperty('riskSetup')
    expect(anPhuM1).not.toHaveProperty('sectorSetup')
    const { riskSetup: _risk, sectorSetup: _sector, ...legacy } = anPhuBeta
    const parsed = ContentSchema.parse(legacy)
    expect(parsed).not.toHaveProperty('riskSetup')
    expect(parsed).not.toHaveProperty('sectorSetup')
  })

  it('ERROR T300 authors warnings before each opportunity and complete physical/cyber impacts', () => {
    expect(betaRiskSetup.scheduleRules.map(rule => rule.round)).toEqual([5, 9, 31, 35])
    for (const rule of betaRiskSetup.scheduleRules) {
      expect(rule.occurrenceBps).toBe(7000)
      expect(betaRiskSetup.operations.warnings).toContainEqual({
        issuedRound: rule.round - 1, forRound: rule.round, regionId: rule.regionId, band: 'high',
      })
      expect(betaRiskSetup.operations.hazards?.[rule.hazardId]).toBeDefined()
    }
    expect(Object.keys(betaRiskSetup.operations.hazards!)).toHaveLength(4)
    expect(Object.keys(betaRiskSetup.operations.cyber!.impacts)).toHaveLength(5)
    expect(betaRiskSetup.inventoryAverage).toBe('opening_owned_stock')
    expect(betaRiskSetup.operations.cloudCounterEffects).toEqual([{ family: 'Cloud', stage: 'recovery', reductionBps: 1000 }])
  })

  it('ERROR T300 derives every region/category quote from existing baskets and baseline obligations', () => {
    const setup = anPhuBeta.sectorSetup!
    expect(createBetaSectorSetup(anPhuBeta)).toEqual(setup)
    expect(setup.initialRecognitionBps).toBe(10000)
    expect(setup.quotes).toHaveLength(anPhuBeta.regions.length * anPhuBeta.categories.length)
    for (const region of anPhuBeta.regions) for (const category of anPhuBeta.categories) {
      const targetSkus = new Set(anPhuBeta.skus.filter(sku => sku.categoryId === category.id).map(sku => sku.id))
      const openingStockVnd = anPhuBeta.startingInventory.filter(lot => targetSkus.has(lot.skuId))
        .reduce((sum, lot) => sum + lot.qty * lot.unitCostVnd, 0)
      const wages = anPhuBeta.roles.reduce((sum, role) => sum + anPhuBeta.startingWorkforce[role.role]
        * (region.baseWeeklyWageVndByRole?.[role.role] ?? role.baseWeeklyWageVnd), 0)
      expect(setup.quotes.find(row => row.regionId === region.id && row.targetCategoryId === category.id)).toEqual({
        regionId: region.id, targetCategoryId: category.id,
        regionalFitBps: 10000, returnRetentionBps: 9900, paybackWeeks: null,
        refitVnd: 0, storageVnd: 0, openingStockVnd,
        twoWeekOperatingVnd: 2 * (region.weeklyRentVnd + wages),
      })
    }
  })

  it('ERROR T300 keeps quote generation stable, detached and validated', () => {
    const reordered = structuredClone(anPhuBeta)
    reordered.regions.reverse()
    reordered.categories.reverse()
    reordered.skus.reverse()
    reordered.startingInventory.reverse()
    expect(createBetaSectorSetup(reordered)).toEqual(anPhuBeta.sectorSetup)
    const generated = createBetaSectorSetup(anPhuBeta)
    generated.quotes[0]!.openingStockVnd = 0
    expect(generated).not.toEqual(anPhuBeta.sectorSetup)
    const invalid = structuredClone(anPhuBeta)
    invalid.startingInventory[0]!.unitCostVnd = Number.MAX_SAFE_INTEGER
    expect(() => createBetaSectorSetup(invalid)).toThrow()
  })

  it('ERROR T300 documents every new assumption by its exported name', () => {
    for (const key of Object.keys({ ...riskSetupToMeasure, ...sectorSetupToMeasure })) {
      expect(betaToMeasure[key]).toBe('to measure')
      expect(rationale).toContain(`\`${key}\``)
    }
  })
})
