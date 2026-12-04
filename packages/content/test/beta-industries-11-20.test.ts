import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { CategorySchema, SkuSchema, SupplierSchema } from '@tc/contracts'
import { betaIndustries11To20 } from '../src/beta-industries-11-20.ts'

const values = readFileSync(new URL('../../../docs/content-beta/values-C11-C20.md', import.meta.url), 'utf8')
const rationaleDoc = readFileSync(new URL('../../../docs/seed-rationale.md', import.meta.url), 'utf8')
const rationale = [rationaleDoc.split('## Beta: T262e')[1] ?? '',
  rationaleDoc.split('## Beta: Industries C11–C20 goods, suppliers and categories')[1]?.split('\n## ')[0] ?? ''].join('\n')
const { categories, skus, suppliers } = betaIndustries11To20
const profiles = ['cheap', 'balanced', 'fast'] as const

function rows(section: string): string[][] {
  return values.split(section)[1]!.split('\n## ')[0]!.split('\n')
    .filter(line => /^\| C\d{2}-\d{2} \|/.test(line))
    .map(line => line.split('|').slice(1, -1).map(cell => cell.trim()))
}

function firstNumber(cell: string): number {
  return Number(cell.match(/^\d+/)![0])
}

const packRows = rows('## 2. Packs, comparison groups, storage and shelf life')
const priceRows = rows('## 3. Wholesale, reference shelf and outlet markup')
const supplierRows = rows('## 4. Suppliers: exact costs, MOQ and lead times')

function documented(field: string, value: number | string): void {
  const row = rationale.split('\n').find(line => line.startsWith(`| \`${field}\` |`))
  expect(row, `ERROR beta-rationale missing ${field}`).toBeDefined()
  const cells = row!.split('|').slice(1, -1).map(cell => cell.trim())
  expect(cells[1], `ERROR beta-rationale value ${field}`).toBe(`\`${value}\``)
  expect(cells[2], `ERROR beta-rationale reason ${field}`).toMatch(/assumption|anchor|GDD|decision/i)
}

describe('Beta industries C11–C20', () => {
  it('ERROR beta-schema: parses each content schema piece', () => {
    expect(CategorySchema.array().parse(categories)).toEqual(categories)
    expect(SkuSchema.array().parse(skus)).toEqual(skus)
    expect(SupplierSchema.array().parse(suppliers)).toEqual(suppliers)
    expect(Object.keys(betaIndustries11To20).sort()).toEqual(['categories', 'skus', 'suppliers'])
  })

  it('ERROR beta-references: has unique IDs, exactly three goods/category and three offers/good', () => {
    expect(categories.map(category => category.id)).toEqual(['C11', 'C12', 'C13', 'C14', 'C15', 'C16', 'C17', 'C18', 'C19', 'C20'])
    expect(skus).toHaveLength(30)
    expect(suppliers).toHaveLength(30)
    const ids = [...categories, ...skus, ...suppliers].map(item => item.id)
    expect(new Set(ids).size).toBe(ids.length)
    const skuIds = new Set(skus.map(sku => sku.id))
    for (const category of categories) {
      expect(skus.filter(sku => sku.categoryId === category.id).map(sku => sku.id))
        .toEqual([`${category.id}-01`, `${category.id}-02`, `${category.id}-03`])
    }
    for (const sku of skus) {
      expect(categories.some(category => category.id === sku.categoryId)).toBe(true)
      expect(suppliers.filter(supplier => supplier.offers.some(offer => offer.skuId === sku.id))).toHaveLength(3)
    }
    for (const supplier of suppliers) {
      expect(supplier.offers).toHaveLength(3)
      expect(new Set(supplier.offers.map(offer => offer.skuId)).size).toBe(3)
      for (const offer of supplier.offers) expect(skuIds.has(offer.skuId)).toBe(true)
    }
  })

  it('ERROR beta-packs: preserves every V02 unit, footprint, expiry and storage value', () => {
    expect(packRows).toHaveLength(30)
    expect(skus.map(sku => sku.id)).toEqual(packRows.map(row => row[0]))
    expect(skus.map(sku => sku.pack.label)).toEqual([
      'hộp 150g', 'hộp 200g', 'hộp 400g', 'gói 120g', 'túi 200g', 'hộp quà 700g',
      'gói 50g', 'gói 80g', 'gói 100g', 'túi 500g', 'túi 400g', 'túi 500g',
      'túi 300g', 'khay 500g', 'túi cam 1kg', 'gói 800g', 'túi 2kg', 'chai 1L',
      'chai 1.9L', 'chai 1L', 'chai 500ml', 'gói 6ml', 'chai 600ml', 'chai 800g',
      'gói cỡ S 60 miếng', 'gói cỡ L 88 miếng', 'gói 80 tờ', 'lốc 6 cuộn', 'hộp 180 tờ', 'cuộn 100 tờ',
    ])
    for (const [id, , , units, capacity, storage, expiry] of packRows) {
      const sku = skus.find(item => item.id === id)!
      expect(sku.pack.standardUnits, id).toBe(Number(units!.match(/; (\d+) —/)![1]))
      expect(sku.pack.capacityUnits, id).toBe(firstNumber(capacity!))
      expect(sku.expiryDays, id).toBe(firstNumber(expiry!))
      expect(categories.find(category => category.id === sku.categoryId)!.storage, id).toBe(storage!.split(' — ')[0])
    }
  })

  it('ERROR beta-prices: preserves V02 prices including the intentional C16 reference seam', () => {
    expect(priceRows).toHaveLength(30)
    expect(priceRows.map(row => row[0])).toEqual(skus.map(sku => sku.id))
    for (const [id, wholesale, reference, markup] of priceRows) {
      const sku = skus.find(item => item.id === id)!
      expect(sku.wholesalePriceVnd, id).toBe(firstNumber(wholesale!))
      expect(sku.shelfPriceVnd, id).toBe(firstNumber(reference!))
      expect(sku.shelfPriceVnd, id).toBeGreaterThan(sku.wholesalePriceVnd)
      if (sku.id === 'C12-03') {
        expect(sku.outletMarkupBps, id).toBe(firstNumber(markup!))
        expect(sku.priceSensitivityBps, id).toBe(80_000)
      } else {
        expect(sku.outletMarkupBps, id).toBeUndefined()
        expect(sku.priceSensitivityBps, id).toBeUndefined()
      }
      const retail = Math.floor(sku.wholesalePriceVnd * (10_000 + (sku.outletMarkupBps ?? firstNumber(markup!))) / 10_000)
      if (sku.categoryId === 'C16') expect(retail, id).toBeLessThan(sku.shelfPriceVnd)
      else expect(retail, id).toBe(sku.shelfPriceVnd)
    }
  })

  it('ERROR beta-offers: applies T262d/T262e costs while preserving V02 MOQs and storage-specific lead times', () => {
    const ratios: Record<string, number[]> = { C12: [0.735, 0.775, 0.815], C14: [0.78, 0.82, 0.86], C19: [0.55, 0.59, 0.63] }
    expect(supplierRows).toHaveLength(30)
    expect(supplierRows.map(row => row[0])).toEqual(skus.map(sku => sku.id))
    for (const [id, ...cells] of supplierRows) {
      const sku = skus.find(item => item.id === id)!
      const storage = categories.find(category => category.id === sku.categoryId)!.storage
      const leads = storage === 'frozen' ? [3, 2, 1] : storage === 'fresh' ? [2, 1, 0] : [5, 3, 2]
      const offers = profiles.map(profile => suppliers.find(supplier => supplier.id === `sup_beta_${sku.categoryId.toLowerCase()}_${profile}`)!
        .offers.find(offer => offer.skuId === id)!)
      for (const [index, offer] of offers.entries()) {
        const [cost, moq] = cells[index]!.split(' / ').map(Number)
        const unitCostVnd = ratios[sku.categoryId] ? Math.round(sku.wholesalePriceVnd * ratios[sku.categoryId]![index]!) : id === 'C18-01' ? cost! - 1000 : cost
        expect(offer, `ERROR T262d ${id} ${profiles[index]}`).toEqual({ skuId: id, leadTimeDays: leads[index], unitCostVnd, moq })
        expect(offer.unitCostVnd, id).toBeLessThan(sku.wholesalePriceVnd)
      }
      expect(offers[0]!.unitCostVnd, id).toBeLessThan(offers[1]!.unitCostVnd)
      expect(offers[1]!.unitCostVnd, id).toBeLessThan(offers[2]!.unitCostVnd)
      expect(offers[0]!.moq, id).toBe(offers[1]!.moq * 2)
      expect(offers[2]!.moq, id).toBe(offers[1]!.moq / 2)
    }
  })

  it('ERROR beta-public-names: exposes only generic goods and fictional supplier names', () => {
    const publicStrings = [
      ...categories.flatMap(category => [category.name, category.standardUnit]),
      ...skus.flatMap(sku => [sku.name, sku.pack.label]),
      ...suppliers.map(supplier => supplier.name),
    ].join('\n').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
    expect(publicStrings).not.toMatch(/viettel|vnpt|misa|fpt|cmc|oreo|\blu\b|sunlight|pantene|hazeline|huggies|bobby|pulppy|bach hoa xanh|pharmacity|long chau/)
    for (const supplier of suppliers) expect(supplier.name).toMatch(/^Nguồn .+ An Phú — (Tiết kiệm|Cân bằng|Giao nhanh)$/)
  })

  it('ERROR beta-provenance: documents every encoded numeric field and physical pack', () => {
    for (const category of categories) documented(`${category.id}.standardUnit`, category.standardUnit)
    for (const sku of skus) {
      for (const key of ['wholesalePriceVnd', 'shelfPriceVnd', 'expiryDays'] as const) documented(`${sku.id}.${key}`, sku[key])
      for (const key of ['outletMarkupBps', 'priceSensitivityBps'] as const) if (sku[key] !== undefined) documented(`${sku.id}.${key}`, sku[key])
      for (const key of ['label', 'standardUnits', 'capacityUnits'] as const) documented(`${sku.id}.pack.${key}`, sku.pack[key])
    }
    for (const supplier of suppliers) {
      for (const offer of supplier.offers) {
        for (const key of ['unitCostVnd', 'moq', 'leadTimeDays'] as const) documented(`${supplier.id}.${offer.skuId}.${key}`, offer[key])
      }
    }
    expect(rationale).toContain('values-C11-C20.md')
    expect(rationale).toContain('to measure')
  })
})
