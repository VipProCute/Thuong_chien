import { describe, expect, it } from 'vitest'
import { loadContent } from '@tc/content'
import { BpsSchema, MoneyVndSchema, SignedMoneyVndSchema, mulDivFloor, type OnlineChannelContent, type Sku } from '@tc/contracts'

const beta = loadContent('an-phu-beta')
if (!beta.channels || !beta.techOperatingBases) throw new Error('ERROR B10 economics requires Beta channels and base admin terms')
const catalogue = beta.channels
const adminVnd = mulDivFloor(beta.techOperatingBases.adminMinutesPerOrder, beta.techOperatingBases.variableAdminVndPerMinute, 1)
const categories = ['C03', 'C05', 'C16', 'C17', 'C18', 'C19', 'C20'] as const

function economics(sku: Sku, qty: number, channel: OnlineChannelContent) {
  const f = channel.fulfilment
  const grossVnd = mulDivFloor(sku.shelfPriceVnd, qty, 1)
  const unitCostVnd = MoneyVndSchema.parse(Math.min(...beta.suppliers.flatMap(supplier =>
    supplier.offers.filter(offer => offer.skuId === sku.id).map(offer => offer.unitCostVnd))))
  const cogsVnd = mulDivFloor(unitCostVnd, qty, 1)
  // online.ts:19,332–333 keeps bps private; contracts mulDivFloor gives the same whole-VND fee.
  const feeVnd = mulDivFloor(grossVnd, channel.kind === 'MARKETPLACE' ? channel.platformFeeBps : channel.paymentFeeBps, 10_000)
  const packingVnd = MoneyVndSchema.parse(f.packingPerOrderVnd)
  const shippingVnd = MoneyVndSchema.parse(f.sellerShippingPerOrderVnd)
  // online.ts:247–249 charges acquisition only for a new D2C customer; prepaid has no COD refusal branch.
  const marketingVnd = channel.kind === 'D2C' ? MoneyVndSchema.parse(f.newCustomerMarketingPerOrderVnd) : 0
  const returnBps = BpsSchema.parse(f.returnRateBps)
  const handlingVnd = MoneyVndSchema.parse(f.returnHandlingPerOrderVnd)
  // online.ts:379–419 reverses revenue, percentage fees and full usable-return COGS, but not dispatch/admin costs.
  const expectedBpsVnd = SignedMoneyVndSchema.parse((grossVnd - feeVnd - cogsVnd) * (10_000 - returnBps)
    - (packingVnd + shippingVnd + marketingVnd + adminVnd) * 10_000 - returnBps * handlingVnd)
  const contributionVnd = expectedBpsVnd / 10_000
  const table = `${channel.kind} ${qty}x${sku.id} (${sku.pack.label}): gross=${grossVnd}, COGS=${cogsVnd}`
    + ` (${unitCostVnd}/pack), fee=${feeVnd}, packing=${packingVnd}, shipping=${shippingVnd}, newMarketing=${marketingVnd}`
    + `, return=${returnBps}bps, handling=${handlingVnd}, baseAdmin=${adminVnd}, E=${contributionVnd.toFixed(2)} VND`
  return { contributionVnd, table }
}

// R33 §1: variable lifecycle contribution only; setup and weekly fixed charges belong at business level.
describe('B-10 static catalogue economics including base admin (usable returns; D2C new prepaid)', () => {
  for (const categoryId of categories) {
    const eligibility = catalogue.onlineSkuEligibility.filter(row => row.categoryId === categoryId && row.onlineAllowed
      && (categoryId !== 'C05' || row.packClass === 'LARGE'))
    const eligible = beta.skus.filter(sku => eligibility.some(row => row.skuId === sku.id))
    const cheapest = [...eligible].sort((a, b) => a.shelfPriceVnd - b.shelfPriceVnd || a.id.localeCompare(b.id))[0]
    // Use content's LARGE designation, not R33's hand-picked physical basket (notably C20-01).
    const largest = eligible.filter(sku => eligibility.some(row => row.skuId === sku.id && row.packClass === 'LARGE'))
      .sort((a, b) => b.pack.standardUnits - a.pack.standardUnits || a.id.localeCompare(b.id))[0]
    if (!cheapest || !largest) throw new Error(`ERROR B10 ${categoryId} needs eligible cheapest and LARGE fixtures`)

    for (const channel of catalogue.onlineChannels) {
      const small = economics(cheapest, 1, channel)
      it(`${small.table}; cheapest eligible one-pack loses`, () => {
        expect(small.contributionVnd, `ERROR B10 ${small.table}; expected E < 0`).toBeLessThan(0)
      })

      const bulk = economics(largest, 2, channel)
      const name = `${bulk.table}; two-pack LARGE basket profits`
      const check = () => {
        expect(bulk.contributionVnd, `ERROR B10 ${bulk.table}; expected E > 0`).toBeGreaterThan(0)
      }
      if (categoryId === 'C20') {
        // Content LARGE is C20-02 (180 tissues), not R33's profitable C20-01 (six toilet rolls).
        it.fails(`${name}; content finding: two tissue boxes do not cover per-order costs plus base admin`, check)
      } else {
        it(name, check)
      }
    }
  }
})
