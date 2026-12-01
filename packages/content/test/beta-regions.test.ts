import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { ClusterSchema, CohortSchema, ContentSchema, OutletSchema, RegionSchema } from '@tc/contracts'
import { anPhuM1 } from '../src/an-phu-m1.ts'
import { betaRegionContent as beta } from '../src/beta-regions.ts'
import { publicContent } from '../src/public.ts'

const regions = new Map(beta.regions.map(region => [region.id, region]))
const clusters = new Map(beta.clusters.map(cluster => [cluster.id, cluster]))
const regionalOutlets = (regionId: string) => beta.outlets.filter(outlet => clusters.get(outlet.clusterId)?.regionId === regionId)
const rationale = readFileSync(new URL('../../../docs/seed-rationale.md', import.meta.url), 'utf8')
  .split('## Beta: Five playable regions: geometry, outlets, cohorts, rents, wages')[1]!

// These four-category budgets only exercise cross-references; T253 supplies real Beta economics.
const validationContent = {
  ...anPhuM1, ...beta,
  cohorts: beta.cohorts.map(cohort => ({
    ...(anPhuM1.cohorts.find(row => row.id === cohort.id) ?? anPhuM1.cohorts[2]!), ...cohort,
  })),
}

// Screen 14's polygons, not bounding boxes: reject points on the river/outside each district.
const polygons: Record<string, number[][]> = {
  industrial: [[495, 30], [950, 36], [960, 225], [690, 215], [495, 200]],
  residential: [[40, 70], [370, 40], [400, 225], [380, 425], [60, 445], [20, 255]],
  central_market: [[510, 250], [650, 235], [705, 340], [620, 425], [505, 412]],
  new_urban: [[715, 245], [955, 255], [945, 440], [745, 445], [720, 350]],
  suburban: [[60, 475], [380, 455], [620, 462], [930, 472], [930, 596], [60, 596]],
}
function inside(point: { x: number; y: number }, polygon: number[][]): boolean {
  let result = false
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [xi, yi] = polygon[i]!
    const [xj, yj] = polygon[j]!
    if ((yi! > point.y) !== (yj! > point.y) && point.x < (xj! - xi!) * (point.y - yi!) / (yj! - yi!) + xi!) result = !result
  }
  return result
}

// Numeric paths use entity IDs so documentation survives a harmless row reorder.
function numericPaths(value: unknown, path = ''): string[] {
  if (typeof value === 'number') return [path]
  if (Array.isArray(value)) return value.flatMap((row, index) => numericPaths(row, `${path}.${row.id ?? index}`))
  if (value && typeof value === 'object') return Object.entries(value).flatMap(([key, row]) => numericPaths(row, path ? `${path}.${key}` : key))
  return []
}

describe('Beta region content', () => {
  it('ERROR T252 schema pieces and full-content cross-reference integration', () => {
    expect(ContentSchema.shape.map.parse(beta.map)).toEqual(beta.map)
    for (const region of beta.regions) expect(RegionSchema.parse(region)).toEqual(region)
    for (const cluster of beta.clusters) expect(ClusterSchema.parse(cluster)).toEqual(cluster)
    for (const outlet of beta.outlets) expect(OutletSchema.parse(outlet)).toEqual(outlet)
    for (const cohort of beta.cohorts) {
      expect(Object.keys(cohort).sort()).toEqual(['clusterId', 'count', 'id', 'regionId'])
      for (const field of ['id', 'regionId', 'clusterId', 'count'] as const) expect(CohortSchema.shape[field].parse(cohort[field])).toEqual(cohort[field])
    }
    expect(ContentSchema.parse(validationContent).startingOutletCount).toBe(12)
  })

  it('ERROR T252 five playable regions with unique IDs and complete populated catchments', () => {
    expect(beta.regions.map(region => region.id)).toEqual(['industrial', 'residential', 'central_market', 'new_urban', 'suburban'])
    const ids = [beta.map.id, ...beta.regions.map(row => row.id), ...beta.clusters.map(row => row.id), ...beta.outlets.map(row => row.id), ...beta.cohorts.map(row => row.id)]
    expect(new Set(ids).size).toBe(ids.length)
    for (const region of beta.regions) {
      expect(region.open).toBe(true)
      expect(region.households).toBeGreaterThan(0)
      expect(regionalOutlets(region.id)).toHaveLength(region.outletCount)
      expect(region.outletCount).toBeGreaterThanOrEqual(beta.startingOutletCount)
      expect(beta.cohorts.filter(row => row.regionId === region.id).reduce((sum, row) => sum + row.count, 0)).toBe(region.households)
      expect(region.publicProfile!.customerGroups.reduce((sum, row) => sum + row.shareBps, 0)).toBe(10_000)
      for (const wage of Object.values(region.baseWeeklyWageVndByRole!)) expect(wage).toBeGreaterThan(0)
    }
    for (const cluster of beta.clusters) {
      expect(regions.has(cluster.regionId)).toBe(true)
      expect(beta.outlets.some(outlet => outlet.clusterId === cluster.id)).toBe(true)
      expect(beta.cohorts.some(cohort => cohort.clusterId === cluster.id)).toBe(true)
    }
    for (const cohort of beta.cohorts) expect(clusters.get(cohort.clusterId)?.regionId).toBe(cohort.regionId)
    for (const outlet of beta.outlets) expect(clusters.has(outlet.clusterId)).toBe(true)
  })

  it('ERROR T252 M1 data preserved and scaled for twelve outlets and eight shared companies', () => {
    expect(beta.map).toEqual(anPhuM1.map)
    for (const original of anPhuM1.regions.filter(region => region.open)) {
      const region = regions.get(original.id)!
      expect(region.households).toBe(original.households * (12 / 6) * (8 / 4))
      expect(region.weeklyRentVnd).toBe(original.weeklyRentVnd * 2)
      expect(region.publicProfile).toEqual(original.publicProfile)
      expect(region.publicProfile).not.toBe(original.publicProfile)
      expect(regionalOutlets(region.id)).toHaveLength(12)
    }
    for (const original of anPhuM1.cohorts) expect(beta.cohorts.find(row => row.id === original.id)).toEqual({
      id: original.id, regionId: original.regionId, clusterId: original.clusterId, count: original.count * 4,
    })
    for (const original of anPhuM1.outlets) {
      const outlet = beta.outlets.find(row => row.id === original.id)!
      const { storageCapabilities: _, ...preserved } = outlet
      expect(preserved).toEqual(original)
      expect(outlet.position).not.toBe(original.position)
      const copy = beta.outlets.find(row => row.id === `${original.id}_beta`)!
      expect(copy).toMatchObject({ clusterId: original.clusterId, shelfCapacityPacks: original.shelfCapacityPacks,
        creditLimitVnd: original.creditLimitVnd, receivableDays: original.receivableDays,
        position: { x: original.position.x, y: original.position.y + 20 } })
    }
  })

  it('ERROR T252 all coordinates are distinct, in map bounds and in screen 14 region polygons', () => {
    expect(inside({ x: 600, y: 350 }, polygons.central_market!)).toBe(true)
    expect(inside({ x: 500, y: 350 }, polygons.central_market!)).toBe(false)
    const positions = beta.outlets.map(outlet => `${outlet.position.x},${outlet.position.y}`)
    expect(new Set(positions).size).toBe(positions.length)
    for (const cluster of beta.clusters) expect(inside(cluster.position!, polygons[cluster.regionId]!)).toBe(true)
    for (const outlet of beta.outlets) {
      expect(outlet.position.x).toBeLessThanOrEqual(beta.map.width)
      expect(outlet.position.y).toBeLessThanOrEqual(beta.map.height)
      expect(inside(outlet.position, polygons[clusters.get(outlet.clusterId)!.regionId]!)).toBe(true)
    }
  })

  it('ERROR T252 explicit handling flags preserve primary storage and intentional regional locks', () => {
    const expected = {
      industrial: [12, 4, 0, 12], residential: [12, 4, 2, 12],
      central_market: [12, 10, 6, 12], new_urban: [12, 10, 8, 12], suburban: [12, 0, 0, 12],
    }
    for (const [regionId, counts] of Object.entries(expected)) {
      expect((['ambient', 'chilled', 'frozen', 'fresh'] as const).map(storage => regionalOutlets(regionId).filter(outlet => outlet.storageCapabilities![storage]).length)).toEqual(counts)
    }
    for (const outlet of beta.outlets) {
      expect(outlet.storageCapabilities![outlet.storage]).toBe(true)
      expect(outlet.shelfCapacityPacks).toBeGreaterThan(0)
      expect(outlet.creditLimitVnd).toBeGreaterThan(0)
      expect(outlet.receivableDays).toBe(7)
    }
  })

  it('ERROR T252 fixed population, rents and regional wage assumptions', () => {
    expect(beta.regions.map(({ households, weeklyRentVnd, baseWeeklyWageVndByRole }) => [households, weeklyRentVnd, baseWeeklyWageVndByRole])).toEqual([
      [18_400, 2_100_000, { sales: 2_000_000, warehouse: 1_600_000, admin: 1_800_000 }],
      [20_000, 1_750_000, { sales: 2_000_000, warehouse: 1_600_000, admin: 1_800_000 }],
      [15_200, 5_800_000, { sales: 2_600_000, warehouse: 2_500_000, admin: 2_400_000 }],
      [24_800, 2_800_000, { sales: 2_500_000, warehouse: 2_400_000, admin: 2_300_000 }],
      [12_300, 1_050_000, { sales: 2_000_000, warehouse: 1_800_000, admin: 1_800_000 }],
    ])
  })

  it('ERROR T252 no real vendor in public fields and catchments remain hidden', () => {
    const publicData = publicContent(validationContent)
    expect(publicData).not.toHaveProperty('cohorts')
    expect(JSON.stringify(publicData)).not.toMatch(/viettel|vnpt|misa|fpt|cmc|fast|base\.vn|sap\b|oracle|microsoft|google|amazon|bách hóa xanh|bach hoa xanh|vinamilk|nestl[eé]|aquafina/i)
  })

  it('ERROR T252 every numeric field has a sourced or game-assumption rationale row', () => {
    expect(rationale).toBeTruthy()
    const documented = rationale.split('\n').filter(line => line.startsWith('| `') && /Source:|Game assumption:/.test(line))
      .map(line => line.split('`')[1]!)
    const covered = (path: string) => documented.some(pattern => {
      const regex = pattern.split('*').map(part => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('[^.]+')
      return new RegExp(`^${regex}$`).test(path)
    })
    const paths = numericPaths(beta)
    expect(paths.length).toBeGreaterThan(400)
    expect(paths.filter(path => !covered(path))).toEqual([])
    expect(covered('regions.industrial.undocumentedNumber')).toBe(false)
  })
})
