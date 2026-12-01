import { describe, expect, test } from 'vitest'
import { ContentSchema, MarketMemorySchema } from '@tc/contracts'
import type { Content, MarketMemory } from '@tc/contracts'
import { advancePantryDay, stockpilePantry } from '../../src/market/models/pantry.ts'
import type { PantryNeed, PantryPurchase } from '../../src/market/models/pantry.ts'
import { scenario } from './fixtures.ts'

function contentWithPantry(): Content {
  const content = scenario(10)
  content.skus[0].expiryDays = 365
  content.market = { categories: [{ categoryId: content.categories[0].id,
    noBuyWeightBps: 0, supplierBetaBps: 10_000,
    pantry: { maxWeeks: 2, capacityUnitsPerHousehold: 1000, weeklyDecayBps: 0 } }], localSupply: [] }
  return ContentSchema.parse(content)
}

function need(content: Content, day: number, units = 10): PantryNeed {
  return { cohortId: content.cohorts[0].id, categoryId: content.categories[0].id, day, units }
}

function purchase(content: Content, overrides: Partial<PantryPurchase> = {}, memory?: MarketMemory) {
  return stockpilePantry({ content, memory, day: 1, endDay: 364,
    cohortId: content.cohorts[0].id, skuId: content.skus[0].id, expiryDay: 366, maxQty: 1000,
    futureNeeds: Array.from({ length: 20 }, (_, i) => need(content, i + 2)), ...overrides })
}

const units = (content: Content, memory: MarketMemory) => memory.pantry.reduce((sum, lot) =>
  sum + lot.qty * content.skus.find(sku => sku.id === lot.skuId)!.pack.standardUnits, 0)

function assertConserved(content: Content, memory: MarketMemory) {
  expect(MarketMemorySchema.safeParse(memory).success).toBe(true)
  expect(units(content, memory)).toBe(memory.futureDemandDebits.reduce((sum, row) => sum + row.units, 0))
}

describe('pantry (opt-in new-model helper)', () => {
  test('ERROR absent and disabled pantry rules never borrow', () => {
    const content = scenario()
    expect(purchase(content).qty).toBe(0)
    const opted = contentWithPantry()
    opted.market!.categories[0].pantry!.maxWeeks = 0
    expect(purchase(opted).qty).toBe(0)
    opted.market!.categories[0].pantry!.maxWeeks = 2
    opted.market!.categories[0].pantry!.capacityUnitsPerHousehold = 0
    expect(purchase(opted).qty).toBe(0)
  })

  test('ERROR durable promotion only borrows the explicit future window', () => {
    const content = contentWithPantry()
    const result = purchase(content)
    expect(result.qty).toBe(140)
    expect(result.memory.futureDemandDebits.map(row => row.day)).toEqual(Array.from({ length: 14 }, (_, i) => i + 2))
    expect(result.memory.futureDemandDebits.every(row => row.units === 10)).toBe(true)
    assertConserved(content, result.memory)
    expect(purchase(content, {}, result.memory).qty).toBe(0)
  })

  test('ERROR missing future consumption cannot create a sale', () => {
    const content = contentWithPantry()
    expect(purchase(content, { futureNeeds: [] }).qty).toBe(0)
    expect(purchase(content, { maxQty: 0 }).qty).toBe(0)
    expect(purchase(content, { futureNeeds: [need(content, 2, 0)] }).qty).toBe(0)
  })

  test('ERROR expiry is exclusive and fresh goods cannot borrow durable demand', () => {
    const content = contentWithPantry()
    expect(purchase(content, { expiryDay: 1 }).qty).toBe(0)
    expect(purchase(content, { expiryDay: 2 }).qty).toBe(0)
    expect(purchase(content, { expiryDay: 3 }).qty).toBe(10)
    content.skus[0].expiryDays = 2
    const fresh = purchase(content)
    expect(fresh.qty).toBe(10)
    expect(fresh.memory.pantry[0].expiryDay).toBe(3)
    expect(fresh.memory.futureDemandDebits.map(row => row.day)).toEqual([2])
  })

  test('ERROR final day and match horizon cannot be borrowed past', () => {
    const content = contentWithPantry()
    expect(purchase(content, { endDay: 2, futureNeeds: [need(content, 2)] }).qty).toBe(10)
    expect(purchase(content, { day: 364, endDay: 364, futureNeeds: [] }).qty).toBe(0)
    expect(() => purchase(content, { endDay: 2 })).toThrow('Invalid pantry purchase day')
  })

  test('ERROR packs, standard-unit debits and per-household storage footprints are distinct', () => {
    const content = contentWithPantry()
    content.cohorts[0].count = 2
    content.skus[0].pack.standardUnits = 4
    content.skus[0].pack.capacityUnits = 3
    content.market!.categories[0].pantry!.capacityUnitsPerHousehold = 5
    const result = purchase(content, { futureNeeds: [need(content, 2, 3), need(content, 3, 9), need(content, 4, 100)] })
    expect(result.qty).toBe(3)
    expect(result.memory.futureDemandDebits).toEqual([need(content, 3, 8), need(content, 4, 4)])
    assertConserved(content, result.memory)
  })

  test('ERROR request maxQty caps the wallet/stock-limited accepted sale', () => {
    const content = contentWithPantry()
    const result = purchase(content, { maxQty: 3 })
    expect(result.qty).toBe(3)
    expect(result.memory.futureDemandDebits).toEqual([need(content, 2, 3)])
  })

  test('ERROR alternative SKUs share future demand and category capacity', () => {
    const content = contentWithPantry()
    content.skus.push({ ...structuredClone(content.skus[0]), id: 'alternative', pack: { label: 'pair', standardUnits: 2, capacityUnits: 2 } })
    content.market!.categories[0].pantry!.capacityUnitsPerHousehold = 10
    const first = purchase(content, { maxQty: 4, futureNeeds: [need(content, 2)] })
    const second = purchase(content, { skuId: 'alternative', futureNeeds: [need(content, 2)] }, first.memory)
    expect(second.qty).toBe(3)
    expect(second.memory.futureDemandDebits).toEqual([need(content, 2)])
    expect(purchase(content, { futureNeeds: [need(content, 3)] }, second.memory).qty).toBe(0)
    assertConserved(content, second.memory)
    const advanced = advancePantryDay({ day: 2, content, memory: second.memory, needs: [need(content, 2)] })
    expect(advanced.needs[0].units).toBe(0)
    expect(advanced.consumed.reduce((sum, lot) => sum + lot.qty, 0)).toBe(7)
    expect(advanced.memory.pantry).toEqual([])
  })

  test('ERROR merging same-day purchases bounds lot count without changing debits', () => {
    const content = contentWithPantry()
    let memory: MarketMemory | undefined
    for (let i = 0; i < 10; i++) memory = purchase(content, { maxQty: 1 }, memory).memory
    expect(memory!.pantry).toHaveLength(1)
    expect(memory!.pantry[0].qty).toBe(10)
    expect(memory!.futureDemandDebits).toEqual([need(content, 2)])
  })

  test('ERROR next-day debit is applied once, not regenerated by repeated consumption', () => {
    const content = contentWithPantry()
    const booked = purchase(content, { maxQty: 25 })
    const next = advancePantryDay({ content, day: 2, memory: booked.memory, needs: [need(content, 2)] })
    expect(next.needs[0].units).toBe(0)
    expect(next.consumed.reduce((sum, lot) => sum + lot.qty, 0)).toBe(10)
    expect(next.memory.futureDemandDebits.map(row => row.day)).toEqual([3, 4])
    const again = advancePantryDay({ content, day: 2, memory: next.memory, needs: [need(content, 2)] })
    expect(again.needs[0].units).toBe(10)
    expect(again.consumed).toEqual([])
    assertConserved(content, next.memory)
  })

  test('ERROR actual lower demand never goes negative or discards unspent budget into new demand', () => {
    const content = contentWithPantry()
    const booked = purchase(content, { maxQty: 10 })
    const next = advancePantryDay({ content, day: 2, memory: booked.memory, needs: [need(content, 2, 4)] })
    expect(next.needs[0].units).toBe(0)
    expect(next.consumed[0].qty).toBe(4)
    expect(next.discarded[0].qty).toBe(6)
    expect(next.memory.pantry).toEqual([])
    expect(next.memory.futureDemandDebits).toEqual([])
  })

  test('ERROR a missing demand occasion cancels its reservation rather than debiting another cohort', () => {
    const content = contentWithPantry()
    const booked = purchase(content, { maxQty: 10 })
    const next = advancePantryDay({ content, day: 2, memory: booked.memory, needs: [] })
    expect(next.consumed).toEqual([])
    expect(next.discarded[0].qty).toBe(10)
    expect(next.memory.futureDemandDebits).toEqual([])
  })

  test('ERROR weekly decay cancels exactly the spoiled future units', () => {
    const content = contentWithPantry()
    content.market!.categories[0].pantry!.weeklyDecayBps = 5000
    let memory = purchase(content, { futureNeeds: [need(content, 9, 20)] }).memory
    for (let day = 2; day <= 7; day++) memory = advancePantryDay({ content, memory, day, needs: [need(content, day)] }).memory
    const decay = advancePantryDay({ content, memory, day: 8, needs: [need(content, 8)] })
    expect(decay.discarded[0].qty).toBe(10)
    expect(decay.memory.futureDemandDebits).toEqual([need(content, 9, 10)])
    const due = advancePantryDay({ content, memory: decay.memory, day: 9, needs: [need(content, 9, 20)] })
    expect(due.needs[0].units).toBe(10)
    expect(due.consumed[0].qty).toBe(10)
    expect(due.memory.pantry).toEqual([])
  })

  test('ERROR complete weekly decay frees storage and does not suppress later purchases', () => {
    const content = contentWithPantry()
    content.market!.categories[0].pantry!.weeklyDecayBps = 10_000
    const booked = purchase(content, { futureNeeds: [need(content, 8)] })
    const next = advancePantryDay({ content, memory: booked.memory, day: 8, needs: [need(content, 8)] })
    expect(next.needs[0].units).toBe(10)
    expect(next.discarded[0].qty).toBe(10)
    expect(next.memory.futureDemandDebits).toEqual([])
  })

  test('ERROR input permutations, JSON resume and immutable snapshots give identical results', () => {
    const content = contentWithPantry()
    const before = structuredClone(content)
    const futureNeeds = Array.from({ length: 10 }, (_, i) => need(content, i + 2))
    const forward = purchase(content, { futureNeeds })
    expect(purchase(content, { futureNeeds: [...futureNeeds].reverse() })).toEqual(forward)
    const memory = JSON.parse(JSON.stringify(forward.memory)) as MarketMemory
    const snapshot = structuredClone(memory)
    const next = advancePantryDay({ day: 2, content, memory, needs: [need(content, 2)] })
    expect(advancePantryDay({ day: 2, content, memory: forward.memory, needs: [need(content, 2)] })).toEqual(next)
    expect(memory).toEqual(snapshot)
    expect(content).toEqual(before)
  })

  test('ERROR deferred needs and loyalty remain owned by the choice model', () => {
    const content = contentWithPantry()
    const memory: MarketMemory = { pantry: [], futureDemandDebits: [],
      deferredNeeds: [{ id: 'deferred', cohortId: content.cohorts[0].id, categoryId: content.categories[0].id,
        comparisonGroupId: 'group', units: 2, budgetVnd: 10_000, createdDay: 1, expiryDay: 3 }],
      loyalty: [{ kind: 'BRAND', cohortId: content.cohorts[0].id, brandId: 'brand', affinityBps: 1000 }] }
    const booked = purchase(content, { maxQty: 2 }, memory)
    const next = advancePantryDay({ day: 2, content, memory: booked.memory, needs: [need(content, 2)] })
    expect(next.memory.deferredNeeds).toEqual(memory.deferredNeeds)
    expect(next.memory.loyalty).toEqual(memory.loyalty)
    expect(memory.pantry).toEqual([])
  })

  test.each([1, 2, 3])('ERROR conserved 52-week pantry resume seed=%i week=52', seed => {
    const content = contentWithPantry()
    content.market!.categories[0].pantry!.capacityUnitsPerHousehold = 35
    let memory: MarketMemory | undefined
    let bought = 0, consumed = 0, discarded = 0, adjusted = 0, totalDemand = 0
    for (let day = 1; day <= 364; day++) {
      const demand = 3 + (day * seed) % 8
      totalDemand += demand
      const next = advancePantryDay({ content, day, memory, needs: [need(content, day, demand)] })
      consumed += next.consumed.reduce((sum, lot) => sum + lot.qty, 0)
      discarded += next.discarded.reduce((sum, lot) => sum + lot.qty, 0)
      adjusted += next.needs[0].units
      const futureNeeds = Array.from({ length: Math.min(14, 364 - day) }, (_, i) =>
        need(content, day + i + 1, 3 + ((day + i + 1) * seed) % 8))
      const boughtToday = purchase(content, { day, maxQty: day % 7 === 1 ? 100 : 0,
        expiryDay: day + 100, futureNeeds }, next.memory)
      bought += boughtToday.qty
      memory = JSON.parse(JSON.stringify(boughtToday.memory)) as MarketMemory
      assertConserved(content, memory)
      expect(memory.pantry.length, `ERROR bounded lots seed=${seed} week=${Math.ceil(day / 7)}`).toBeLessThanOrEqual(14)
      expect(memory.futureDemandDebits.every(row => row.day > day && row.day <= 364)).toBe(true)
      expect(bought).toBe(consumed + discarded + units(content, memory))
      expect(adjusted + consumed).toBe(totalDemand)
    }
    expect(memory!.pantry).toEqual([])
    expect(memory!.futureDemandDebits).toEqual([])
    expect(bought).toBe(consumed)
    expect(bought + adjusted).toBe(totalDemand)
  })

  test('ERROR maximum 52-week window drains without retaining historical debit rows week=52', () => {
    const content = contentWithPantry()
    content.market!.categories[0].pantry!.maxWeeks = 52
    const futureNeeds = Array.from({ length: 363 }, (_, i) => need(content, i + 2, 1))
    const booked = purchase(content, { futureNeeds })
    expect(booked.qty).toBe(363)
    let memory = booked.memory
    for (let day = 2; day <= 364; day++) {
      const next = advancePantryDay({ content, memory, day, needs: [need(content, day, 1)] })
      expect(next.needs[0].units).toBe(0)
      memory = next.memory
      expect(memory.pantry).toHaveLength(364 - day)
      expect(memory.futureDemandDebits).toHaveLength(364 - day)
    }
    expect(memory.pantry).toEqual([])
    expect(memory.futureDemandDebits).toEqual([])
  })

  test('ERROR household cohorts never share pantry capacity or prepaid demand', () => {
    const content = contentWithPantry()
    content.cohorts.push({ ...structuredClone(content.cohorts[0]), id: 'other_cohort' })
    content.market!.categories[0].pantry!.capacityUnitsPerHousehold = 10
    const first = purchase(content, { futureNeeds: [need(content, 2)] })
    const secondNeed = { ...need(content, 2), cohortId: 'other_cohort' }
    const second = purchase(content, { cohortId: 'other_cohort', futureNeeds: [secondNeed] }, first.memory)
    expect(first.qty).toBe(10)
    expect(second.qty).toBe(10)
    const next = advancePantryDay({ content, memory: second.memory, day: 2, needs: [need(content, 2), secondNeed] })
    expect(next.needs.map(row => row.units)).toEqual([0, 0])
    expect(next.consumed).toHaveLength(2)
    expect(next.memory.pantry).toEqual([])
  })

  test.each([
    { maxQty: -1 }, { maxQty: 0.5 }, { maxQty: Number.MAX_SAFE_INTEGER + 1 },
    { day: 0 }, { day: 1.5 }, { expiryDay: -1 }, { cohortId: 'unknown' }, { skuId: 'unknown' },
  ])('ERROR rejects malformed purchase %j', overrides => {
    expect(() => purchase(contentWithPantry(), overrides)).toThrow()
  })

  test('ERROR rejects invalid future references, duplicates, dates and unsafe units', () => {
    const content = contentWithPantry()
    for (const futureNeeds of [[need(content, 2), need(content, 2)], [{ ...need(content, 2), cohortId: 'unknown' }],
      [{ ...need(content, 2), categoryId: 'unknown' }], [need(content, 1)], [need(content, 2, -1)],
      [need(content, 2, Number.MAX_SAFE_INTEGER + 1)]]) {
      expect(() => purchase(content, { futureNeeds })).toThrow()
    }
    expect(() => advancePantryDay({ content, day: 2, needs: [need(content, 3)] })).toThrow()
  })

  test('ERROR rejects stale or tampered saved reservations rather than inventing consumption', () => {
    const content = contentWithPantry()
    const booked = purchase(content, { maxQty: 10 }).memory
    const tampered = structuredClone(booked)
    tampered.futureDemandDebits[0].units++
    expect(() => advancePantryDay({ content, day: 2, memory: tampered, needs: [need(content, 2)] })).toThrow('disagree')
    const unknown = structuredClone(booked)
    unknown.pantry[0].skuId = 'unknown'
    expect(() => advancePantryDay({ content, day: 2, memory: unknown, needs: [] })).toThrow()
    const expired = structuredClone(booked)
    expired.pantry[0].expiryDay = 2
    expect(() => advancePantryDay({ content, day: 2, memory: expired, needs: [] })).toThrow()
    expect(() => advancePantryDay({ content, day: 3, memory: booked, needs: [] })).toThrow('consecutive days')
    expect(() => purchase(content, { day: 2, futureNeeds: [need(content, 3)] }, booked)).toThrow()
    expect(() => advancePantryDay({ content, day: 1, memory: booked, needs: [] })).toThrow()
  })

  test('ERROR rejects overflow in storage capacity and pack-unit totals', () => {
    const content = contentWithPantry()
    content.market!.categories[0].pantry!.capacityUnitsPerHousehold = Number.MAX_SAFE_INTEGER
    content.cohorts[0].count = 2
    expect(() => purchase(content)).toThrow()
    content.cohorts[0].count = 1
    content.skus[0].pack.standardUnits = Number.MAX_SAFE_INTEGER
    const memory: MarketMemory = { pantry: [{ id: 'pantry_2_0', cohortId: content.cohorts[0].id,
      skuId: content.skus[0].id, qty: 2, receivedDay: 1, expiryDay: 366 }],
    futureDemandDebits: [need(content, 2, Number.MAX_SAFE_INTEGER)], deferredNeeds: [], loyalty: [] }
    expect(() => advancePantryDay({ content, day: 2, memory, needs: [] })).toThrow('overflow')
  })
})
