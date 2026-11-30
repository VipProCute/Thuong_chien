import { expect, it } from 'vitest'
import { MyMatchSchema, MyMatchesResponseSchema } from '../src/api.ts'

it('validates strict and bounded my-match summaries including setup', () => {
  const match = { matchId: 'match1', mode: 'PVP', phase: 'SETUP', round: 0, roomStatus: 'LOBBY', updatedAt: 1 }
  expect(MyMatchesResponseSchema.parse({ matches: [match] }).matches).toEqual([match])
  expect(MyMatchesResponseSchema.safeParse({ matches: Array(21).fill(match) }).success).toBe(false)
  expect(MyMatchSchema.safeParse({ ...match, otherPlayers: [] }).success).toBe(false)
  expect(MyMatchSchema.safeParse({ ...match, round: -1 }).success).toBe(false)
  expect(MyMatchSchema.safeParse({ ...match, updatedAt: -1 }).success).toBe(false)
})
