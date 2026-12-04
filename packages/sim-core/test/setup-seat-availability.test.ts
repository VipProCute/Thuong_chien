import { expect, test } from 'vitest'
import { fixtureContentMini, fixtureMatchConfig, type Content } from '@tc/contracts'
import { anPhuBeta } from '../../content/src/an-phu-beta.ts'
import { anPhuM1 } from '../../content/src/an-phu-m1.ts'
import { seatAvailable, SEAT_UNAVAILABLE_REASON, sectorStorageAvailable } from '../src/sector.ts'
import { createInitialState, startMatch, validateSetupPick } from '../src/setup.ts'
import { pickNpcSetup } from '../src/npc/index.ts'
import { createRng } from '../src/rng/index.ts'

const player = { id: 'player', name: 'Player', profile: 'PLAYER' as const }
const config = { ...fixtureMatchConfig, seed: 7, contentVersion: anPhuBeta.contentVersion }
const unavailable = ['industrial-C14', 'suburban-C06', 'suburban-C14']
const seats = anPhuBeta.regions.filter(row => row.open).flatMap(region => anPhuBeta.categories.map(category =>
  ({ regionId: region.id, categoryId: category.id, id: `${region.id}-${category.id}` })))

test('ERROR setup offers exactly the other 97 Beta seats and starts each safely seed=7 week=0', () => {
  const state = createInitialState(config, anPhuBeta, [player])
  const before = JSON.stringify({ state, content: anPhuBeta })
  expect(seats).toHaveLength(100)
  expect(seats.filter(seat => !seatAvailable(anPhuBeta, seat.regionId, seat.categoryId)).map(seat => seat.id)).toEqual(unavailable)
  for (const seat of seats) {
    const message = `ERROR setup-seat-${seat.id} seed=7 week=0`
    if (unavailable.includes(seat.id)) {
      expect(() => validateSetupPick(anPhuBeta, seat), message).toThrow(SEAT_UNAVAILABLE_REASON)
      expect(() => startMatch(state, [{ companyId: player.id, regionId: seat.regionId, categoryId: seat.categoryId }], anPhuBeta, 30000), message).toThrow(SEAT_UNAVAILABLE_REASON)
    } else {
      expect(() => validateSetupPick(anPhuBeta, seat), message).not.toThrow()
      const started = startMatch(state, [{ companyId: player.id, regionId: seat.regionId, categoryId: seat.categoryId }], anPhuBeta, 30000)
      expect(started.companies[0], message).toMatchObject({ regionId: seat.regionId, categoryId: seat.categoryId })
      expect(sectorStorageAvailable(state, started.companies[0], anPhuBeta, seat.categoryId), message).toBe(true)
    }
  }
  expect(JSON.stringify({ state, content: anPhuBeta })).toBe(before)
})

test('ERROR setup storage uses any compatible regional outlet and the exact sector fallback seed=7 week=0', () => {
  const content = structuredClone(fixtureContentMini)
  const category = content.categories[0]
  category.storage = 'chilled'
  expect(seatAvailable(content, 'industrial', category.id)).toBe(false)
  content.outlets.at(-1)!.storageCapabilities = { ambient: true, chilled: true, frozen: false, fresh: false }
  content.startingOutletCount = 1
  expect(seatAvailable(content, 'industrial', category.id)).toBe(true)
  content.outlets.at(-1)!.storageCapabilities!.chilled = false
  expect(seatAvailable(content, 'industrial', category.id)).toBe(false)
  delete content.outlets.at(-1)!.storageCapabilities
  content.outlets.at(-1)!.storage = 'chilled'
  expect(seatAvailable(content, 'industrial', category.id)).toBe(true)
  category.storage = 'ambient'
  content.outlets.forEach(outlet => { outlet.storage = 'chilled' })
  expect(seatAvailable(content, 'industrial', category.id)).toBe(false)
  content.regions[0].open = false
  expect(seatAvailable(content, 'industrial', category.id)).toBe(false)
  expect(seatAvailable(content, 'unknown', category.id)).toBe(false)
  expect(seatAvailable(content, 'industrial', 'unknown')).toBe(false)
})

test('ERROR setup preserves M1 choices and legacy unsupported-storage semantics seed=7 week=0', () => {
  const state = createInitialState({ ...fixtureMatchConfig, contentVersion: anPhuM1.contentVersion }, anPhuM1, [player])
  for (const region of anPhuM1.regions.filter(row => row.open)) for (const category of anPhuM1.categories) {
    const pick = { regionId: region.id, categoryId: category.id }
    expect(() => validateSetupPick(anPhuM1, pick)).not.toThrow()
    expect(startMatch(state, [{ companyId: player.id, ...pick }], anPhuM1, 30000).phase).toBe('PREPARE')
  }
  const legacy = structuredClone(fixtureContentMini)
  legacy.categories[0].storage = 'frozen'
  const pick = { regionId: 'industrial', categoryId: legacy.categories[0].id }
  expect(seatAvailable(legacy, pick.regionId, pick.categoryId)).toBe(false)
  expect(() => validateSetupPick(legacy, pick)).not.toThrow()
  expect(startMatch(createInitialState(fixtureMatchConfig, legacy, [player]), [{ companyId: player.id, ...pick }], legacy, 30000).phase).toBe('PREPARE')
})

for (const model of ['utility-v1', 'utility-v2', 'utility-v3']) {
  test(`ERROR npc ${model} excludes all three unavailable seats and retains the other 97 seed=7 week=0`, () => {
    const state = createInitialState(config, anPhuBeta, [{ ...player, profile: 'COST_LEADER' }])
    for (const seat of seats) {
      // Isolate availability from v3's existing minimum-footprint score filter.
      const content: Content = { ...anPhuBeta, startingOutletCount: 1,
        regions: anPhuBeta.regions.filter(row => row.id === seat.regionId),
        categories: anPhuBeta.categories.filter(row => row.id === seat.categoryId) }
      const pick = () => pickNpcSetup(state, player.id, content, createRng(7), model)
      const message = `ERROR npc-${model}-${seat.id} seed=7 week=0`
      if (unavailable.includes(seat.id)) expect(pick, message).toThrow(/No (open|eligible) NPC setup/)
      else {
        expect(pick, message).not.toThrow()
        expect(pick(), message).toEqual({ regionId: seat.regionId, categoryId: seat.categoryId })
      }
    }
  })
}
