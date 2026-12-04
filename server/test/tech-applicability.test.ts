import { expect, it, onTestFailed } from 'vitest'
import { TechOwnedProductSchema, TechOwnerProjectionSchema, fixtureMatchConfig } from '@tc/contracts'
import { loadContent } from '@tc/content'
import { createInitialState, startMatch } from '@tc/sim-core'
import { techOwnerProjection } from '../src/tech.ts'

it('V03 ERROR tech projection uses only owner receivables and campaign runtime seed=334 week=1', () => {
  onTestFailed(({ task }) => console.error(`ERROR ${task.name} seed=334 week=1`))
  const content = loadContent('an-phu-beta')
  const config = { ...fixtureMatchConfig, seed: 334, weeks: 52 as const, contentVersion: content.contentVersion, stateRules: 'v2' as const }
  const initial = createInitialState(config, content, [{ id: 'a', name: 'A', profile: 'PLAYER' }, { id: 'b', name: 'B', profile: 'PLAYER' }])
  expect(techOwnerProjection(initial, config, content, 'a')!.vendors.every(row => row.effects.length === 0)).toBe(true)
  const state = startMatch(initial, ['a', 'b'].map(companyId => ({ companyId, regionId: 'industrial', categoryId: 'C07' })), content, 30000)
  for (const company of state.techState!.companies) {
    company.products = ['misa_dms', 'misa_erp', 'misa_hrms'].map(productId => {
      const product = content.tech!.products.find(row => row.id === productId)!
      return TechOwnedProductSchema.parse({ productId, familyId: product.familyId, vendorId: product.vendorId, stars: 1,
        purchasePaymentsVnd: [content.tech!.families.find(row => row.id === product.familyId)!.basePriceVnd], equipped: true,
        lastUpkeepWeek: 0, suspendedFromWeek: null, arrears: [] })
    })
    company.everOwnedActiveFamilies = ['dms', 'erp', 'hrms']
    company.shop.offers = company.shop.offers.map(offer => ({ offerId: offer.offerId, slot: offer.slot, generatedWeek: 1,
      refreshIndex: 0, status: 'EMPTY', reason: 'NO_ELIGIBLE_PRODUCT' }))
  }
  state.receivables = [{ id: 'private_b', companyId: 'b', outletId: state.companies[1]!.partnerOutletIds[0]!,
    invoiceId: 'private_invoice_b', amountVnd: 100, outstandingVnd: 100, dueDay: 7 }]
  const before = JSON.stringify(state)
  const a = TechOwnerProjectionSchema.parse(techOwnerProjection(state, config, content, 'a'))
  const b = TechOwnerProjectionSchema.parse(techOwnerProjection(state, config, content, 'b'))
  const collection = (owner: typeof a) => owner.vendors.find(row => row.vendorId === 'misa')!.effects
    .find(row => row.metric === 'receivable_collection_time')!
  expect(collection(a)).toMatchObject({ applies: false, reason: 'NO_ELIGIBLE_RECEIVABLES' })
  expect(collection(b)).toMatchObject({ applies: true })
  expect(JSON.stringify(a)).not.toMatch(/private_b|private_invoice_b/)
  expect(JSON.stringify(state)).toBe(before)
  expect(techOwnerProjection(state, config, content, 'unknown')).toBeUndefined()
})
