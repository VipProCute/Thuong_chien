import { describe, expect, it } from 'vitest'
import { fixtureContentMini } from '@tc/contracts'
import type { PublicContent } from '../src/screens/types.ts'
import { canStartMatch, getClusterPins, getOpenRegions, getWarehouseMarker, isReadyShortcut } from '../src/screens/setup/selectors.ts'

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

  it('uses distinct schematic warehouse markers for the open map regions', () => {
    expect(getWarehouseMarker('industrial')).toEqual({ x: 535, y: 128 })
    expect(getWarehouseMarker('residential')).toEqual({ x: 105, y: 215 })
    expect(getWarehouseMarker('unknown')).toBeUndefined()
  })

  it('accepts only an unmodified, non-repeating Enter shortcut', () => {
    const event = { key: 'Enter', defaultPrevented: false, repeat: false, altKey: false, ctrlKey: false, metaKey: false, shiftKey: false, target: null }
    expect(isReadyShortcut(event)).toBe(true)
    expect(isReadyShortcut({ ...event, defaultPrevented: true })).toBe(false)
    expect(isReadyShortcut({ ...event, repeat: true })).toBe(false)
    expect(isReadyShortcut({ ...event, ctrlKey: true })).toBe(false)
    expect(isReadyShortcut({ ...event, key: ' ' })).toBe(false)
  })

  it('enables ready only after a region and category are chosen', () => {
    expect(canStartMatch(null, null)).toBe(false)
    expect(canStartMatch('industrial', null)).toBe(false)
    expect(canStartMatch(null, 'C07')).toBe(false)
    expect(canStartMatch('industrial', 'C07')).toBe(true)
  })
})
