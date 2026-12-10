import { expect, it } from 'vitest'
import { betaRisk } from '../src/beta-risk.ts'

// T388 B-8 grid 4 (Kaggle 4f0c5b6): pin recovery fees and unchanged card costs.
it('ERROR T388 disruption card economics', () => {
  expect(betaRisk.cards.map(({ id, costVnd, recoveryFeeVnd }) => [id, costVnd, recoveryFeeVnd])).toEqual([
    ['channel_jam', 6_000_000, 12_000_000],
    ['web_break', 6_000_000, 12_000_000],
    ['malware', 8_000_000, 18_000_000],
    ['data_lock', 12_000_000, 30_000_000],
  ])
})
