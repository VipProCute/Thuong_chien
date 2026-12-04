import { z } from 'zod'
import type { Content } from '@tc/contracts'
import { publicSeatContribution } from '@tc/sim-core'
import { seatAvailable } from '@tc/contracts'
import type { Seat } from './beta-common.ts'

export const PlayerSeatSchema = z.enum(['fixed', 'public-best'])
export type PlayerSeat = z.infer<typeof PlayerSeatSchema>

/** First pick: no occupancy or public share exists yet, so v3's score is the public contribution. */
export function publicBestSeat(content: Content): Seat {
  let best: (Seat & { score: number }) | undefined
  for (const region of content.regions.filter(row => row.open)) for (const category of content.categories) {
    if (!seatAvailable(content, region.id, category.id)) continue
    const score = publicSeatContribution(content, region.id, category.id)
    if (score === null) continue
    const id = `${region.id}-${category.id}`
    if (!best || score > best.score || (score === best.score && id < best.id)) best = { id, regionId: region.id, categoryId: category.id, score }
  }
  if (!best) throw new Error('No eligible public player seat')
  return { id: best.id, regionId: best.regionId, categoryId: best.categoryId }
}
