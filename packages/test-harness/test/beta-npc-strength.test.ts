import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { createExperiment, summary, winnerShares } from '../src/experiments/beta-npc-strength.ts'
import { priceCoverArms, profiles, type BetaRow } from '../src/experiments/beta-common.ts'

function rows(): BetaRow[] {
  return [1, 10].flatMap(seed => priceCoverArms().flatMap(arm => ['PLAYER', ...profiles].flatMap((profile, index) =>
    Array.from({ length: 52 }, (_, i): BetaRow => ({
      arm: arm.id, seed, week: i + 1, sampleSeat: 'seat', companyId: profile, profile,
      regionId: 'region', categoryId: 'category', priceIndexBps: 10000, gtPacksSold: 0,
      revenueVnd: 0, profitVnd: (seed === 1 ? arm.id === 'p110-c21' : arm.id === 'p95-c7') ? 10 : 0, cashVnd: 0, marginBps: '', fillBps: '', fillWeightPacks: 0,
      bankrupt: 0, unpaidWages: 0, techInvestmentVnd: 0, techFeesVnd: 0, ownedTech: 0, equippedTech: 0,
      marketplaceRevenueVnd: '', d2cRevenueVnd: '', ownedStoreRevenueVnd: '', finalRank: i === 51 ? (seed === 1 ? (index === 0 ? 1 : index + 1) : (index < 2 ? 1 : index + 1)) : '', stateHash: 'x',
    })))))
}

describe('H02 NPC strength', () => {
  it('ERROR beta-strength-ties seed=1 week=52: splits winners and conserves one win', () => {
    expect(winnerShares([1, 1, 3, 4, 5, 6, 7, 8])).toEqual([0.5, 0.5, 0, 0, 0, 0, 0, 0])
    expect(winnerShares(Array(8).fill(1)).reduce((a, b) => a + b, 0)).toBe(1)
    expect(() => winnerShares([2, 2, 3, 4, 5, 6, 7, 8])).toThrow()
  })
  it('ERROR beta-strength-holdout seed=1 week=0: separates seed ranges and records options', () => {
    const experiment = createExperiment({ seeds: 2, seats: 1, holdoutFrom: 10, npcModel: 'utility-v3', player: 'service' })
    expect(experiment.trainingSeeds).toEqual([1, 2])
    expect(experiment.holdoutSeeds).toEqual([10, 11])
    expect(experiment.seeds).toEqual([1, 2, 10, 11])
    expect(experiment.npcModel).toBe('utility-v3')
    expect(experiment.arms.every(arm => arm.player === 'service')).toBe(true)
    expect(() => createExperiment({ seeds: 2, holdoutFrom: 2 })).toThrow(/disjoint/)
    expect(() => createExperiment({ seeds: 2, holdoutFrom: 0xffffffff })).toThrow()
  })
  it('ERROR beta-strength-summary seed=1 week=52: freezes the training plan and evaluates targets', () => {
    const result = summary(rows(), [10])
    expect(result).toContain('training best grid=p110-c21')
    expect(result).toContain('In-sample best plan win share=1.0000')
    expect(result).toContain('Held-out best plan win share=0.5000 PASS')
    expect(result).toContain('Sensible player win share=0.5000 FAIL')
    expect(result).toContain('NPC bankruptcy share=0.0000 PASS')
    expect(result).toContain(`${profiles[0]} | 0.5000 | 1 | 0.5000 | FAIL`)
    expect(result).toContain('too small')
    const noRank = rows(); noRank.find(row => row.seed === 10 && row.arm === 'p100-c14' && row.week === 52)!.finalRank = ''
    expect(() => summary(noRank, [10])).toThrow(/rank/)
  })
  it('ERROR beta-strength-options seed=invalid week=0: rejects invalid CLI options before any match', () => {
    const cli = fileURLToPath(new URL('../src/experiment-cli.ts', import.meta.url))
    for (const args of [
      ['beta-npc-strength', '--player', 'wrong'], ['beta-npc-strength', '--npc-model', '!'],
      ['beta-npc-strength', '--holdout-from', '-1'], ['beta-npc-strength', '--seeds', '2', '--holdout-from', '2'],
      ['beta-balance', '--npc-model', 'utility-v2'], ['beta-balance', '--holdout-from', '10'],
    ]) {
      const result = spawnSync(process.execPath, [cli, ...args], { encoding: 'utf8', timeout: 30000 })
      expect(result.status).toBe(1)
      expect(result.stderr).toContain('ERROR experiment:')
    }
  })
})
