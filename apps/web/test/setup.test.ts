import { describe, expect, it } from 'vitest'
import { fixtureContentMini } from '@tc/contracts'
import type { PublicContent } from '../src/screens/types.ts'
import { canStartMatch, getClusterPins, getOpenRegions } from '../src/screens/setup/selectors.ts'

describe('setup selectors', () => {
  it('filters out locked regions', () => {
    const content = {
      ...fixtureContentMini,
      regions: [...fixtureContentMini.regions, { id: 'locked', name: 'Khu khóa', open: false, households: 0, outletCount: 0, weeklyRentVnd: 0 }],
    } as PublicContent
    expect(getOpenRegions(content).map(region => region.id)).toEqual(['industrial'])
  })

  it('places cluster pins at outlet-centroid percent coordinates within the map frame', () => {
    const [pin] = getClusterPins(fixtureContentMini)
    expect(pin).toMatchObject({ id: 'factory_gate', count: 3, xPct: 14, yPct: 26.25, x: 140, y: 183.75 })
    expect(pin.xPct).toBeGreaterThanOrEqual(0)
    expect(pin.xPct).toBeLessThanOrEqual(100)
    expect(pin.yPct).toBeGreaterThanOrEqual(0)
    expect(pin.yPct).toBeLessThanOrEqual(100)
  })

  it('enables ready only after a region and category are chosen', () => {
    expect(canStartMatch(null, null)).toBe(false)
    expect(canStartMatch('industrial', null)).toBe(false)
    expect(canStartMatch(null, 'C07')).toBe(false)
    expect(canStartMatch('industrial', 'C07')).toBe(true)
  })
})
