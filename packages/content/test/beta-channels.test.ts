import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import {
  ChannelContentSchema, ContentSchema, OnlineChannelContentSchema, OnlineChannelStateSchema,
  OnlineReachSchema, OnlineSkuEligibilitySchema, PublicChannelContentSchema, RetailSiteContentSchema,
  RetailSiteStateSchema, fixtureBetaContent, type Content,
} from '@tc/contracts'
import { createBetaChannels } from '../src/beta-channels.ts'
import { publicContent } from '../src/public.ts'
import { anPhuM1 } from '../src/an-phu-m1.ts'
import { anPhuBeta } from '../src/an-phu-beta.ts'

const regionIds = ['industrial', 'residential', 'central_market', 'new_urban', 'suburban']
const categoryIds = Array.from({ length: 20 }, (_, index) => `C${String(index + 1).padStart(2, '0')}`)
const storage = (id: string): Content['categories'][number]['storage'] =>
  id === 'C06' ? 'chilled' : id === 'C14' ? 'frozen' : id === 'C15' ? 'fresh' : 'ambient'
const categories = categoryIds.map(id => ({ id, name: `Ngành ${id}`, standardUnit: 'suất', storage: storage(id) }))
const skus = categories.flatMap(category => [1, 4, 12].map((units, index) => ({
  ...fixtureBetaContent.skus[0]!, id: `${category.id}-${String(index + 1).padStart(2, '0')}`, categoryId: category.id,
  name: `Hàng ${category.id} ${index + 1}`, pack: { label: 'gói thử', standardUnits: units, capacityUnits: units },
})))
const base: Content = {
  ...fixtureBetaContent,
  contentVersion: 'test-beta-channels',
  channels: undefined, onlineReach: undefined,
  regions: regionIds.map(id => ({ ...fixtureBetaContent.regions[0]!, id, name: `Vùng ${id}` })),
  clusters: regionIds.flatMap(regionId => ['a', 'b'].map((suffix, index) => ({
    id: `${regionId}_${suffix}`, regionId, name: `Cụm ${suffix}`, position: { x: 100 + index * 100, y: 200 },
  }))),
  outlets: regionIds.flatMap(regionId => fixtureBetaContent.outlets.map((outlet, index) => ({
    ...outlet, id: `${regionId}_outlet_${index}`, clusterId: `${regionId}_${index < 2 ? 'a' : 'b'}`,
  }))),
  categories, skus,
  cohorts: regionIds.flatMap(regionId => ['a', 'b'].map(suffix => ({
    ...fixtureBetaContent.cohorts[0]!, id: `${regionId}_cohort_${suffix}`, regionId, clusterId: `${regionId}_${suffix}`, count: 20,
    weeklyEnvelopeVnd: Object.fromEntries(categoryIds.map(id => [id, 12_000])),
    weeklyDemandUnits: Object.fromEntries(categoryIds.map(id => [id, 1])),
  }))),
  suppliers: [{ ...fixtureBetaContent.suppliers[0]!, offers: skus.map(sku => ({
    ...fixtureBetaContent.suppliers[0]!.offers[0]!, skuId: sku.id,
  })) }],
  startingInventory: [],
}
const seeded = createBetaChannels(base)
const { channels, onlineReach } = seeded

function unique(values: string[], label: string) {
  expect(new Set(values).size, `ERROR T238 unique ${label}`).toBe(values.length)
}

describe('T238 Beta channel, site and online seeds', () => {
  it('parses every schema piece and the assembled content with real cross-reference checks', () => {
    expect(ContentSchema.parse(base), 'ERROR T238 base fixture').toEqual(base)
    expect(ContentSchema.parse({ ...base, ...seeded }).channels, 'ERROR T238 full content').toEqual(channels)
    expect(PublicChannelContentSchema.parse(channels), 'ERROR T238 public channels').toEqual(channels)
    expect(ChannelContentSchema.parse({ ...channels, onlineReach }), 'ERROR T238 channel section').toEqual({ ...channels, onlineReach })
    for (const site of channels.retailSites) expect(RetailSiteContentSchema.parse(site), `ERROR T238 site ${site.id}`).toEqual(site)
    for (const channel of channels.onlineChannels) expect(OnlineChannelContentSchema.parse(channel), `ERROR T238 online ${channel.kind}`).toEqual(channel)
    for (const row of channels.onlineSkuEligibility) expect(OnlineSkuEligibilitySchema.parse(row), `ERROR T238 SKU ${row.skuId}`).toEqual(row)
    for (const row of onlineReach) expect(OnlineReachSchema.parse(row), `ERROR T238 reach ${row.cohortId}`).toEqual(row)
  })

  it('has unique site/SKU/channel/reach keys and valid map, category and cohort joins', () => {
    unique(channels.retailSites.map(row => row.id), 'sites')
    unique(channels.onlineSkuEligibility.map(row => row.skuId), 'SKUs')
    unique(channels.onlineChannels.map(row => row.kind), 'channels')
    unique(onlineReach.map(row => `${row.cohortId}:${row.categoryId}:${row.occasion}`), 'reach')
    for (const site of channels.retailSites) {
      expect(base.clusters.find(row => row.id === site.clusterId)?.regionId, `ERROR T238 site join ${site.id}`).toBe(site.regionId)
      expect(site.position.x, `ERROR T238 site x ${site.id}`).toBeLessThanOrEqual(base.map.width)
      expect(site.position.y, `ERROR T238 site y ${site.id}`).toBeLessThanOrEqual(base.map.height)
    }
    for (const row of channels.onlineSkuEligibility) {
      expect(base.skus.find(sku => sku.id === row.skuId)?.categoryId, `ERROR T238 SKU join ${row.skuId}`).toBe(row.categoryId)
    }
    for (const row of onlineReach) {
      expect(base.cohorts.some(cohort => cohort.id === row.cohortId), `ERROR T238 cohort join ${row.cohortId}`).toBe(true)
      expect(categoryIds, `ERROR T238 category join ${row.categoryId}`).toContain(row.categoryId)
    }
  })

  it('supplies one equipped site per region with rent included in the fixed cash cost', () => {
    expect(channels.retailSites.map(site => site.regionId), 'ERROR T238 region coverage').toEqual(regionIds)
    expect(channels.retailSites.map(site => site.weeklyRentVnd), 'ERROR T238 regional rent').toEqual([1_800_000, 1_500_000, 4_000_000, 3_000_000, 1_000_000])
    for (const site of channels.retailSites) {
      expect([site.shelfCapacityPacks, site.dailyServiceCapacityPacks, site.openingCostVnd, site.weeklyFixedCashCostVnd, site.buildDays], `ERROR T238 site economics ${site.id}`)
        .toEqual([1500, 300, 60_000_000, 6_000_000, 7])
      expect(site.weeklyRentVnd, `ERROR T238 included rent ${site.id}`).toBeLessThanOrEqual(site.weeklyFixedCashCostVnd)
      expect(site.permittedHandling, `ERROR T238 handling ${site.id}`).toEqual(['ambient', 'chilled', 'frozen', 'fresh'])
      expect(site.position, `ERROR T238 canonical position ${site.id}`).toEqual(base.clusters.find(row => row.id === site.clusterId)!.position)
    }
    expect(channels.openingRules, 'ERROR T238 opening gates').toEqual({
      gt: { startAvailable: true, receivableDays: 7 },
      ownedStore: { requiredActiveStars: { DMS: 2, ERP: 2, TMS: 2 }, existingCommitmentsSurviveDowngrade: true },
    })
  })

  it('ERROR T240b2 assigns two sales staff to every generated and assembled Beta site', () => {
    for (const catalogue of [channels, anPhuBeta.channels!]) {
      expect(catalogue.retailSites).toHaveLength(5)
      for (const site of catalogue.retailSites) {
        expect(site.staffRequired, `ERROR T240b2 staffing ${site.id}`).toBe(2)
      }
    }
    expect(anPhuM1.channels, 'ERROR T240b2 legacy channels stay absent').toBeUndefined()
  })

  it('pins opening/activation weeks, including the end-of-match sentinel', () => {
    for (const signedWeek of [1, 52]) {
      const site = channels.retailSites[0]!
      expect(RetailSiteStateSchema.parse({
        siteId: site.id, companyId: 'company_test', status: 'BUILDING', signedWeek, activationWeek: signedWeek + site.buildDays / 7,
        closedWeek: null, openingCostVnd: site.openingCostVnd, weeklyRentVnd: site.weeklyRentVnd, weeklyFixedCashCostVnd: site.weeklyFixedCashCostVnd,
      }).activationWeek, `ERROR T238 site activation week=${signedWeek}`).toBe(signedWeek + 1)
      for (const channel of channels.onlineChannels) {
        const activationWeek = signedWeek + channel.buildDays / 7
        expect(OnlineChannelStateSchema.parse({
          companyId: 'company_test', kind: channel.kind, status: channel.buildDays ? 'BUILDING' : 'OPEN',
          openedWeek: signedWeek, activationWeek, closedWeek: null,
        }).activationWeek, `ERROR T238 ${channel.kind} activation week=${signedWeek}`).toBe(signedWeek + (channel.kind === 'D2C' ? 1 : 0))
      }
    }
  })

  it('retains GDD online fees, settlement and digital exposure without fabricating fulfilment costs', () => {
    const marketplace = channels.onlineChannels.find(row => row.kind === 'MARKETPLACE')!
    const d2c = channels.onlineChannels.find(row => row.kind === 'D2C')!
    expect(marketplace, 'ERROR T238 marketplace economics').toMatchObject({
      requiredActiveStars: { ERP: 0 }, setupVnd: 0, buildDays: 0, platformFeeBps: 1800,
      settlementDays: 7, createsWebExposure: false, weeklyFixedVnd: null,
    })
    expect(d2c, 'ERROR T238 D2C economics').toMatchObject({
      requiredActiveStars: { DMS: 1, CRM: 1 }, setupVnd: 20_000_000, buildDays: 7, weeklyFixedVnd: 2_000_000,
      paymentFeeBps: 200, prepaidSettlementDays: 2, createsWebExposure: true,
      cod: { refusalBps: null, settlementDaysAfterDelivery: null },
    })
    for (const channel of channels.onlineChannels) {
      expect(channel.fulfilment, `ERROR T238 to measure ${channel.kind}`).toEqual({
        packingPerOrderVnd: null, sellerShippingPerOrderVnd: null, returnHandlingPerOrderVnd: null,
        returnRateBps: null, returnDelayDays: null, newCustomerMarketingPerOrderVnd: null, deliveryDays: null,
      })
    }
  })

  it('covers all 60 goods and applies disabled handling and category/large-pack rules', () => {
    expect(channels.onlineSkuEligibility, 'ERROR T238 catalogue coverage').toHaveLength(60)
    const restricted = ['C01', 'C02', 'C05', 'C07', 'C08', 'C09', 'C10', 'C11', 'C12', 'C13']
    const disabled = ['C04', 'C06', 'C14', 'C15']
    for (const categoryId of categoryIds) {
      const rows = channels.onlineSkuEligibility.filter(row => row.categoryId === categoryId)
      const largest = ['C02', 'C08'].includes(categoryId) ? 0 : 2
      expect(rows.map(row => row.packClass), `ERROR T238 pack classes ${categoryId}`).toEqual(rows.map((_, i) => i === largest ? 'LARGE' : 'STANDARD'))
      expect(rows.map(row => row.onlineAllowed), `ERROR T238 eligibility ${categoryId}`).toEqual(
        rows.map((_, i) => !disabled.includes(categoryId) && (!restricted.includes(categoryId) || i === largest)),
      )
      expect(rows.map(row => row.handling), `ERROR T238 SKU handling ${categoryId}`).toEqual([storage(categoryId), storage(categoryId), storage(categoryId)])
    }
    const coldCoffee = createBetaChannels({ ...base, categories: categories.map(row => row.id === 'C03' ? { ...row, storage: 'chilled' } : row) })
    expect(coldCoffee.channels.onlineSkuEligibility.filter(row => row.categoryId === 'C03').every(row => !row.onlineAllowed), 'ERROR T238 nonambient exclusion').toBe(true)
  })

  it('ERROR F11 #9: uses the real C07 physical-pack eligibility, not its equal meal quanta', () => {
    const meals = anPhuBeta.skus.filter(sku => sku.categoryId === 'C07')
    expect(meals.map(sku => sku.pack.standardUnits)).toEqual([1, 1, 1])
    expect(meals.map(sku => sku.pack.label)).toEqual(['gói 75 g', 'ly 65 g', 'gói 90 g'])
    const eligibility = createBetaChannels(anPhuBeta).channels.onlineSkuEligibility
    expect(eligibility.filter(row => row.categoryId === 'C07').map(row => [row.skuId, row.packClass, row.onlineAllowed]))
      .toEqual([['C07-01', 'STANDARD', false], ['C07-02', 'STANDARD', false], ['C07-03', 'LARGE', true]])
    const reordered = createBetaChannels({ ...anPhuBeta, skus: [...anPhuBeta.skus].reverse() }).channels.onlineSkuEligibility
    expect(reordered.filter(row => row.categoryId === 'C07').sort((a, b) => a.skuId.localeCompare(b.skuId)))
      .toEqual(eligibility.filter(row => row.categoryId === 'C07'))
  })

  it('covers every cohort/category/occasion, with zero immediate-use and disabled-category reach', () => {
    expect(onlineReach, 'ERROR T238 reach coverage').toHaveLength(base.cohorts.length * 20 * 2)
    const rates: Record<string, number> = { industrial: 600, residential: 1200, central_market: 900, new_urban: 1600, suburban: 400 }
    for (const row of onlineReach) {
      const regionId = base.cohorts.find(cohort => cohort.id === row.cohortId)!.regionId
      const allowed = !['C04', 'C06', 'C14', 'C15'].includes(row.categoryId)
      expect(row.reachBps, `ERROR T238 reach ${row.cohortId}/${row.categoryId}/${row.occasion}`)
        .toBe(row.occasion === 'PLANNED' && allowed ? rates[regionId] : 0)
    }
  })

  it('keeps public strings fictional and hidden demand out of public channel content', () => {
    expect(JSON.stringify(channels), 'ERROR T238 public vendor names')
      .not.toMatch(/viettel|vnpt|fpt|cmc|misa|vng|bkav|vingroup|shopee|lazada|tiki|sendo|tiktok|grab|aquafina|nescaf[eé]/i)
    expect(channels, 'ERROR T238 public reach').not.toHaveProperty('onlineReach')
    const projected = publicContent({ ...base, ...seeded })
    expect(projected, 'ERROR T238 projected reach').not.toHaveProperty('onlineReach')
    expect(projected.channels, 'ERROR T238 projected channels').toEqual(channels)
  })

  it('selects the same sites after catalogue reordering and uses outlet positions for legacy clusters', () => {
    const reordered = createBetaChannels({ ...base, clusters: [...base.clusters].reverse(), outlets: [...base.outlets].reverse() })
    expect(reordered.channels.retailSites, 'ERROR T238 stable site selection').toEqual(channels.retailSites)
    const legacy = createBetaChannels({ ...base, clusters: base.clusters.map(({ position: _position, ...cluster }) => cluster) })
    for (const site of legacy.channels.retailSites) {
      expect(site.position, `ERROR T238 outlet position ${site.id}`).toEqual(base.outlets.find(outlet => outlet.clusterId === site.clusterId)!.position)
    }
  })

  it('rejects missing geometry, unknown references and invalid assembled content rather than dropping rows', () => {
    expect(() => createBetaChannels({ ...base, clusters: base.clusters.filter(row => row.regionId !== 'suburban') }), 'ERROR T238 missing cluster').toThrow(/suburban/)
    expect(() => createBetaChannels({ ...base, outlets: [], clusters: base.clusters.map(({ position: _position, ...cluster }) => cluster) }), 'ERROR T238 missing position').toThrow(/positioned/)
    expect(() => createBetaChannels({ ...base, cohorts: [{ ...base.cohorts[0]!, regionId: 'unknown' }] }), 'ERROR T238 unknown reach region').toThrow(/Unknown Beta online reach region/)
    expect(() => createBetaChannels({ ...base, skus: [{ ...skus[0]!, categoryId: 'unknown' }] }), 'ERROR T238 unknown SKU category').toThrow(/Unknown Beta channel SKU category/)
    expect(() => createBetaChannels({ ...base, skus: [...skus, skus[0]!] }), 'ERROR T238 duplicate SKU').toThrow(/Duplicate/)
    expect(() => createBetaChannels({ ...base, cohorts: [...base.cohorts, base.cohorts[0]!] }), 'ERROR T238 duplicate cohort').toThrow(/Duplicate/)
    expect(() => createBetaChannels({ ...base, clusters: base.clusters.map(row => ({ ...row, position: { x: base.map.width + 1, y: 0 } })) }), 'ERROR T238 invalid position').toThrow(/outside map/)
  })

  it('does not mutate its input, return shared mutable seeds, or enable Beta in M1', () => {
    const before = JSON.stringify(base)
    const m1Before = JSON.stringify(anPhuM1)
    const first = createBetaChannels(base)
    first.channels.onlineChannels[0]!.fulfilment.packingPerOrderVnd = 123
    first.channels.retailSites[0]!.position.x = 999
    expect(createBetaChannels(base), 'ERROR T238 independent result').toEqual(seeded)
    expect(JSON.stringify(base), 'ERROR T238 unchanged input').toBe(before)
    expect(JSON.stringify(anPhuM1), 'ERROR T238 unchanged M1').toBe(m1Before)
    expect(anPhuM1.channels, 'ERROR T238 legacy opt-in').toBeUndefined()
    expect(anPhuM1.onlineReach, 'ERROR T238 legacy hidden opt-in').toBeUndefined()
  })

  it('documents every numeric channel field, reach seed and unresolved economic field', () => {
    const rationale = readFileSync(new URL('../../../docs/seed-rationale.md', import.meta.url), 'utf8')
      .split('## Beta: Channel, site and online seed data')[1]!
    expect(rationale, 'ERROR T238 rationale section').toBeDefined()
    const lines = rationale.split('\n')
    function documented(value: unknown, path: string) {
      if (typeof value === 'number' || value === null) {
        expect(lines.some(line => line.includes(`\`${path}\``)
          && (value === null ? line.includes('to measure') : line.replaceAll('_', '').includes(String(value)) || line.includes('inherited'))
          && /GDD|game assumption|inherited/.test(line)), `ERROR T238 rationale ${path}=${value}`).toBe(true)
      } else if (Array.isArray(value)) {
        for (const row of value) documented(row, `${path}[${row.kind ?? '*'}]`)
      } else if (value && typeof value === 'object') {
        for (const [key, child] of Object.entries(value)) documented(child, `${path}.${key}`)
      }
    }
    documented(channels, 'channels')
    for (const reach of [600, 1200, 900, 1600, 400, 0]) {
      expect(lines.some(line => line.includes('`onlineReach[*].reachBps`') && line.includes(String(reach)) && /GDD|game assumption/.test(line)), `ERROR T238 rationale reach=${reach}`).toBe(true)
    }
  })
})
