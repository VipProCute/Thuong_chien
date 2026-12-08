import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import {
  ChannelContentSchema, CompanyChannelStateSchema, ContentSchema, OnlineChannelContentSchema, OnlineChannelStateSchema,
  OnlineReachSchema, OnlineSkuEligibilitySchema, PublicChannelContentSchema, RetailSiteContentSchema,
  RetailSiteStateSchema, fixtureBetaContent, type Content,
} from '@tc/contracts'
import { createBetaChannels } from '../src/beta-channels.ts'
import { publicContent } from '../src/public.ts'
import { anPhuM1 } from '../src/an-phu-m1.ts'
import { anPhuBeta } from '../src/an-phu-beta.ts'
import { deliverOnlineOrder, dispatchOnlineOrder } from '../../sim-core/src/channels/online.ts'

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

  it('ERROR T361 supplies one equipped site per cluster with unchanged regional economics', () => {
    const rents = [1_800_000, 1_500_000, 4_000_000, 3_000_000, 1_000_000]
    expect(channels.retailSites.map(site => site.regionId), 'ERROR T361 region coverage').toEqual(regionIds.flatMap(id => [id, id]))
    for (const site of channels.retailSites) {
      expect(site.weeklyRentVnd, `ERROR T361 regional rent ${site.id}`).toBe(rents[regionIds.indexOf(site.regionId)])
      expect([site.shelfCapacityPacks, site.dailyServiceCapacityPacks, site.openingCostVnd, site.weeklyFixedCashCostVnd, site.buildDays], `ERROR T238 site economics ${site.id}`)
        .toEqual([6000, 1500, 20_000_000, site.weeklyRentVnd + 200_000, 7])
      expect(site.weeklyRentVnd, `ERROR T238 included rent ${site.id}`).toBeLessThanOrEqual(site.weeklyFixedCashCostVnd)
      expect(site.permittedHandling, `ERROR T238 handling ${site.id}`).toEqual(['ambient', 'chilled', 'frozen', 'fresh'])
      const cluster = base.clusters.find(row => row.id === site.clusterId)!
      expect(site.position, `ERROR T361 cluster position ${site.id}`).toEqual({ x: cluster.position!.x + (cluster.id.endsWith('_a') ? 1 : 0), y: cluster.position!.y })
    }
    expect(channels.openingRules, 'ERROR T238 opening gates').toEqual({
      gt: { startAvailable: true, receivableDays: 7 },
      ownedStore: { requiredActiveStars: { DMS: 2, ERP: 2, TMS: 2 }, existingCommitmentsSurviveDowngrade: true },
    })
  })

  it('ERROR T369 assigns one paid sales operator to every generated and assembled Beta site', () => {
    for (const content of [{ ...base, channels }, anPhuBeta]) {
      const catalogue = content.channels!
      expect(catalogue.retailSites).toHaveLength(content.clusters.length)
      for (const site of catalogue.retailSites) {
        expect(site.staffRequired, `ERROR T369 staffing ${site.id}`).toBe(1)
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

  it('ERROR T347 retains GDD fees and resolves every Beta online cost with explicit assumptions', () => {
    const marketplace = channels.onlineChannels.find(row => row.kind === 'MARKETPLACE')!
    const d2c = channels.onlineChannels.find(row => row.kind === 'D2C')!
    expect(marketplace, 'ERROR T238 marketplace economics').toMatchObject({
      requiredActiveStars: { ERP: 0 }, setupVnd: 0, buildDays: 0, platformFeeBps: 1800,
      settlementDays: 7, createsWebExposure: false, weeklyFixedVnd: 200_000,
    })
    expect(d2c, 'ERROR T238 D2C economics').toMatchObject({
      requiredActiveStars: { DMS: 1, CRM: 1 }, setupVnd: 20_000_000, buildDays: 7, weeklyFixedVnd: 2_000_000,
      paymentFeeBps: 200, prepaidSettlementDays: 2, createsWebExposure: true,
      cod: { refusalBps: 500, settlementDaysAfterDelivery: 3 },
    })
    for (const catalogue of [channels, ContentSchema.parse(anPhuBeta).channels!]) for (const channel of catalogue.onlineChannels) {
      expect(channel.weeklyFixedVnd, `ERROR T347 fixed ${channel.kind}`).not.toBeNull()
      expect(channel.fulfilment, `ERROR T347 assumptions ${channel.kind}`).toEqual({
        packingPerOrderVnd: 2_000, sellerShippingPerOrderVnd: channel.kind === 'D2C' ? 16_000 : 10_000,
        returnHandlingPerOrderVnd: 5_000, returnRateBps: 200, returnDelayDays: 7,
        newCustomerMarketingPerOrderVnd: channel.kind === 'D2C' ? 12_000 : 2_000, deliveryDays: 2,
      })
      expect(Object.values(channel.fulfilment).every(value => Number.isSafeInteger(value) && value! > 0),
        `ERROR T347 no unresolved/free fulfilment ${channel.kind}`).toBe(true)
    }
  })

  it('ERROR T347 pins every resolved online assumption to the decisions table and keeps small packs freight-negative', () => {
    const decisions = readFileSync(new URL('../../../docs/content-beta/decisions.md', import.meta.url), 'utf8')
      .split('## T347 candidate record')[1]!
    const matchesTable = (path: string, value: number | null) => {
      const line = decisions.split('\n').find(row => row.startsWith(`| \`${path}\` |`))
      const documented = line?.split('→')[1]?.match(/^\s*([\d_]+)/)?.[1]
      expect(documented, `ERROR T347 documented ${path}`).toBeDefined()
      expect(Number(documented?.replaceAll('_', '')), `ERROR T347 table ${path}`).toBe(value)
    }
    for (const site of anPhuBeta.channels!.retailSites) {
      for (const key of ['shelfCapacityPacks', 'dailyServiceCapacityPacks', 'openingCostVnd'] as const) {
        matchesTable(`channels.retailSites[*].${key}`, site[key])
      }
      const fixedRow = decisions.split('\n').find(row => row.startsWith('| `channels.retailSites[*].weeklyFixedCashCostVnd` |'))!
      expect(fixedRow.replaceAll('_', ''), `ERROR T347 fixed table ${site.regionId}`)
        .toContain(`${site.regionId.replaceAll('_', '')} ${site.weeklyFixedCashCostVnd}`)
      expect(site.weeklyFixedCashCostVnd - site.weeklyRentVnd, `ERROR T347 non-payroll overhead ${site.regionId}`).toBe(200_000)
    }
    for (const channel of anPhuBeta.channels!.onlineChannels) {
      for (const [key, value] of Object.entries(channel.fulfilment)) {
        matchesTable(`channels.onlineChannels[${channel.kind}].fulfilment.${key}`, value)
      }
      if (channel.kind === 'MARKETPLACE') matchesTable('channels.onlineChannels[MARKETPLACE].weeklyFixedVnd', channel.weeklyFixedVnd)
      else for (const [key, value] of Object.entries(channel.cod)) matchesTable(`channels.onlineChannels[D2C].cod.${key}`, value)
      const sku = anPhuBeta.skus.find(row => row.id === 'C07-03')!
      const costs = channel.fulfilment
      expect(sku.shelfPriceVnd - costs.packingPerOrderVnd! - costs.sellerShippingPerOrderVnd!
        - (channel.kind === 'D2C' ? costs.newCustomerMarketingPerOrderVnd! : 0),
        `ERROR T347 one-pack before COGS/percentage fees ${channel.kind}`).toBeLessThan(0)
    }
  })

  it.each(['MARKETPLACE', 'D2C'] as const)('ERROR T347 delivered one-pack %s loses after production freight seed=1 week=2', kind => {
    const sku = anPhuBeta.skus.find(row => row.id === 'C07-03')!
    const opening = anPhuBeta.startingInventory.find(row => row.skuId === sku.id)!
    const catalogue = anPhuBeta.channels!
    const channels = CompanyChannelStateSchema.parse({ companyId: 'test', retailSites: [], ownedShelfLots: [], channelMix: [], onlineOrders: [],
      onlineChannels: [{ companyId: 'test', kind, status: 'OPEN', openedWeek: 1, activationWeek: kind === 'D2C' ? 2 : 1, closedWeek: null }],
      onlinePrices: [{ kind, skuId: sku.id, priceVnd: sku.shelfPriceVnd }] })
    const dispatched = dispatchOnlineOrder({ channels, channelContent: catalogue.onlineChannels, eligibility: catalogue.onlineSkuEligibility,
      inventoryLots: [{ id: 'paid-lot', skuId: sku.id, owner: { kind: 'COMPANY', companyId: 'test' },
        location: { kind: 'WAREHOUSE', companyId: 'test', regionId: 'industrial' }, supplierCompanyId: null,
        qty: 1, unitCostVnd: opening.unitCostVnd, costRemainderVnd: 0, receivedDay: 0, expiryDay: opening.expiryDay }],
      order: { id: `one-pack-${kind}`, kind, payment: kind === 'MARKETPLACE' ? 'PLATFORM' : 'PREPAID', cohortId: 'test-cohort',
        demandOriginId: 'test-need', lines: [{ skuId: sku.id, qty: 1 }], newCustomer: true },
      consumedDemandOriginIds: [], day: 8, cashVnd: anPhuBeta.startingCashVnd, matchWeeks: 52, pickingRemainingPacks: 1, rotation: 'FEFO' })
    expect(dispatched.ok, `ERROR T347 dispatch ${kind} seed=1 week=2`).toBe(true)
    if (!dispatched.ok) throw new Error(`ERROR T347 dispatch ${kind} seed=1 week=2: ${dispatched.reason}`)
    const delivered = deliverOnlineOrder({ order: dispatched.order, channelContent: catalogue.onlineChannels, day: 10, seed: 1 }).order
    expect(delivered.status).toBe('DELIVERED')
    expect(delivered.transitLots?.[0]?.unitCostVnd).toBe(opening.unitCostVnd)
    expect(delivered.fees.sellerShippingVnd).toBe(kind === 'D2C' ? 16_000 : 10_000)
    expect(delivered.fees.marketingVnd).toBe(kind === 'D2C' ? 12_000 : 0)
    expect(delivered.recognizedRevenueVnd - opening.unitCostVnd - Object.values(delivered.fees).reduce((sum, value) => sum + value, 0),
      `ERROR T347 actual delivered contribution ${kind} seed=1 week=2`).toBeLessThan(0)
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

  it('selects the same sites after catalogue reordering and offsets outlet positions for legacy clusters', () => {
    const reordered = createBetaChannels({ ...base, clusters: [...base.clusters].reverse(), outlets: [...base.outlets].reverse() })
    expect(reordered.channels.retailSites, 'ERROR T238 stable site selection').toEqual(channels.retailSites)
    const legacy = createBetaChannels({ ...base, clusters: base.clusters.map(({ position: _position, ...cluster }) => cluster) })
    const reorderedLegacy = createBetaChannels({ ...base, clusters: [...base.clusters].reverse().map(({ position: _position, ...cluster }) => cluster),
      outlets: [...base.outlets].reverse() })
    expect(reorderedLegacy, 'ERROR T361 stable fallback offset').toEqual(legacy)
    for (const site of legacy.channels.retailSites) {
      const origin = base.outlets.find(outlet => outlet.clusterId === site.clusterId)!.position
      expect(site.position, `ERROR T361 legacy offset ${site.id}`).toEqual({ x: origin.x + 1, y: origin.y })
    }
  })

  it('ERROR T361 covers every fixture and production cluster once with unique ids and no GT overlap', () => {
    for (const content of [{ ...base, channels }, anPhuBeta]) {
      const sites = content.channels!.retailSites
      unique(sites.map(site => site.id), 'T361 sites')
      expect(sites, 'ERROR T361 complete cluster coverage').toHaveLength(content.clusters.length)
      for (const cluster of content.clusters) {
        expect(sites.filter(site => site.clusterId === cluster.id), `ERROR T361 one site ${cluster.id}`).toHaveLength(1)
      }
      for (const site of sites) {
        expect(content.outlets.some(outlet => outlet.position.x === site.position.x && outlet.position.y === site.position.y),
          `ERROR T361 GT overlap ${site.id}`).toBe(false)
        const first = content.clusters.filter(cluster => cluster.regionId === site.regionId).sort((a, b) => a.id.localeCompare(b.id))[0]!
        expect(site.id, `ERROR T361 stable id ${site.clusterId}`).toBe(`site_${site.clusterId === first.id ? site.regionId : site.clusterId}`)
        const original = sites.find(row => row.id === `site_${site.regionId}`)!
        expect({ ...site, id: original.id, name: original.name, clusterId: original.clusterId, position: original.position },
          `ERROR T361 same region economics ${site.id}`).toEqual(original)
      }
    }
    expect(anPhuBeta.channels!.retailSites.find(site => site.id === 'site_industrial'), 'ERROR T361 retained first site')
      .toMatchObject({ clusterId: 'ind_factory_gate', name: 'Cửa hàng Cổng Xưởng', position: { x: 625, y: 158 } })
  })

  it('ERROR T361 skips consecutive GT points across clusters and wraps offsets within map bounds', () => {
    const origin = { x: base.map.width, y: base.map.height }
    const content = { ...base,
      clusters: base.clusters.map((cluster, index) => index === 1 ? { ...cluster, position: origin } : cluster),
      outlets: base.outlets.map((outlet, index) => ({ ...outlet,
        position: index === 0 ? origin : index === 1 ? { x: 0, y: 0 } : index === 2 ? { x: 1, y: 0 } : outlet.position })),
    }
    const before = JSON.stringify(content)
    const sites = createBetaChannels(content).channels.retailSites
    expect(sites.find(site => site.id === 'site_industrial_b')!.position, 'ERROR T361 bounded free point').toEqual({ x: 2, y: 0 })
    expect(JSON.stringify(content), 'ERROR T361 offset does not mutate input').toBe(before)
  })

  it('ERROR T361 rejects a map with no free GT-distinct position', () => {
    expect(() => createBetaChannels({ ...base, map: { ...base.map, width: 1, height: 1 },
      clusters: base.clusters.map(cluster => ({ ...cluster, position: { x: 0, y: 0 } })),
      outlets: base.outlets.map((outlet, index) => ({ ...outlet, position: { x: index % 2, y: Math.floor(index / 2) % 2 } })),
    }), 'ERROR T361 exhausted positions').toThrow(/No free Beta retail site position/)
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
      + readFileSync(new URL('../../../docs/content-beta/decisions.md', import.meta.url), 'utf8').split('## T347 candidate record')[1]!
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
