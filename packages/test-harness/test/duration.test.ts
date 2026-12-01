import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { loadContent } from '@tc/content'
import { checkInvariants } from '../src/invariants.ts'
import { matchConfig, runMatch } from '../src/match.ts'
import { runExperiment, toCsv } from '../src/experiment.ts'
import longRun from '../src/experiments/long-run.ts'

const content = loadContent('an-phu-m1')

describe('T208 long matches', () => {
  it('stores the duration: 12 by default, 26/52 on request, nothing between', () => {
    expect(matchConfig(1, content).weeks).toBe(12)
    expect(runMatch({ seed: 1, weeks: 3, content }).weeks).toBe(12)
    expect(() => runMatch({ seed: 1, weeks: 20, content })).toThrow()
  })

  it.each([26, 52] as const)('ERROR duration-%i seed=1 week=%i: a full match passes every invariant in every week', weeks => {
    const result = runMatch({ seed: 1, weeks, content, model: 'logit-v2', npc: 'utility-v1', events: 'on', startWeekOfYear: 44 })
    expect(result.weeks).toBe(weeks)
    expect(result.reports).toHaveLength(weeks)
    expect(result.states.at(-1)!.phase).toBe('FINISHED')
    expect(checkInvariants(result)).toEqual([])
  }, 600_000)

  it('records the long-run diagnostic columns and keeps the default CSV header', () => {
    const { rows } = runExperiment({ ...longRun, seeds: [1], weeks: 2 }, content)
    expect(rows).toHaveLength(2 * 4)
    expect(toCsv(rows).split('\n')[0]).toMatch(/,stockoutDays,events,companyCashVnd,companyProfitVnd,companyRevenueVnd,stockUnits,openPos,payablesVnd,receivablesVnd,alerts,bankrupt$/)
    expect(longRun.summary!(rows)).toContain('Change W1-2')
  }, 60_000)

  it('ERROR cli-weeks seed=1 week=1: the sim CLI runs a 52-week match', () => {
    const cli = fileURLToPath(new URL('../src/cli.ts', import.meta.url))
    const result = spawnSync(process.execPath, [cli, '--weeks', '52'], { encoding: 'utf8' })
    expect(result.stderr).toBe('')
    expect(result.stdout).toContain('W52')
    expect(result.stdout).toContain('OK')
  }, 300_000)
})
