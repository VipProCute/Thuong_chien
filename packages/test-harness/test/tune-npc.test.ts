import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { availableParallelism, tmpdir } from 'node:os'
import { join } from 'node:path'
import { fixtureContentMini } from '@tc/contracts'
import { createRng, NPC_PARAMS, seedFor } from '@tc/sim-core'
import { expect, it } from 'vitest'
import { anneal, createEvaluator, loadCheckpoint, threadCount, writeCheckpoint, type AnnealingState, type Checkpoint, type Theta } from '../src/tune-npc.ts'
import { combinePlans, type PlanMeasurement } from '../src/experiments/npc-strength.ts'
import { covers, prices } from '../src/experiments/g2-balance.ts'

const training = { iterations: 4, seeds: 2, contentHash: 'a'.repeat(64) }
const rngForIteration = (iteration: number) => createRng(seedFor(80, 'npc-annealing', iteration))
const initial = () => structuredClone(NPC_PARAMS)

it('four iterations equal two completed iterations plus a resumed two, including state and cache', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'tc-npc-resume-')), path = join(directory, 'checkpoint.json')
  const uninterrupted = new Map<string, number>(), resumed = new Map<string, number>(), calls: string[] = []
  const evaluator = (cache: Map<string, number>) => async (theta: Theta) => {
    const key = JSON.stringify(theta)
    if (!cache.has(key)) {
      calls.push(key)
      cache.set(key, Object.values(theta).reduce((total, profile) => total
        + Object.values(profile).reduce((sum, value) => sum + (value / 1_000_000) ** 2, 0), 0))
    }
    return cache.get(key)!
  }
  let fullState: AnnealingState | undefined, resumedState: AnnealingState | undefined
  try {
    const full = await anneal(initial(), 4, rngForIteration, evaluator(uninterrupted), state => { fullState = state })
    const fullCalls = [...calls]; calls.length = 0
    await expect(anneal(initial(), 4, rngForIteration, evaluator(resumed), state => {
      writeCheckpoint(path, { ...state, ...training, cache: [...resumed] })
      if (state.iteration === 2) throw new Error('simulated shutdown')
    })).rejects.toThrow('simulated shutdown')
    const saved = loadCheckpoint(path, training)
    expect(saved.iteration, 'ERROR npc-checkpoint-iteration seed=80 week=2').toBe(2)
    const cache = new Map(saved.cache), callsBeforeResume = calls.length
    const actual = await anneal(initial(), 4, rngForIteration, evaluator(cache), state => {
      resumedState = state
      writeCheckpoint(path, { ...state, ...training, cache: [...cache] })
    }, saved)
    expect(actual, 'ERROR npc-resume-best seed=80 week=4').toEqual(full)
    expect(resumedState, 'ERROR npc-resume-state seed=80 week=4').toEqual(fullState)
    expect([...cache], 'ERROR npc-resume-cache seed=80 week=4').toEqual([...uninterrupted])
    expect(calls, 'ERROR npc-resume-evaluations seed=80 week=4').toEqual(fullCalls)
    expect(calls.length - callsBeforeResume).toBeLessThanOrEqual(2)
    expect(loadCheckpoint(path, training).iteration).toBe(4)
    expect(readdirSync(directory)).toEqual(['checkpoint.json'])
    await anneal(initial(), 4, rngForIteration, async () => { throw new Error('must not re-evaluate a completed run') }, () => {}, loadCheckpoint(path, training))
  } finally { rmSync(directory, { recursive: true, force: true }) }
})

function checkpoint(): Checkpoint {
  const theta = initial()
  return { ...training, iteration: 1, current: theta, currentEnergy: 0.5, best: theta, bestEnergy: 0.5,
    cache: [[JSON.stringify(theta), 0.5]] }
}

it('checkpoint input rejects mismatched settings, corrupt data and inconsistent energies', () => {
  const directory = mkdtempSync(join(tmpdir(), 'tc-npc-checkpoint-')), path = join(directory, 'checkpoint.json')
  try {
    writeCheckpoint(path, checkpoint())
    expect(loadCheckpoint(path, training)).toEqual(checkpoint())
    for (const [key, value] of [['iterations', 5], ['seeds', 3], ['contentHash', 'b'.repeat(64)]] as const) {
      expect(() => loadCheckpoint(path, { ...training, [key]: value }), `ERROR npc-resume-${key} seed=80 week=1`).toThrow(`checkpoint ${key} differs`)
    }
    const valid = readFileSync(path, 'utf8')
    for (const invalid of ['{', '{}', JSON.stringify({ ...checkpoint(), iteration: 5 }),
      JSON.stringify({ ...checkpoint(), currentEnergy: null }), JSON.stringify({ ...checkpoint(), cache: [] }),
      JSON.stringify({ ...checkpoint(), bestEnergy: 0.1 }), JSON.stringify({ ...checkpoint(), current: {} }),
      JSON.stringify({ ...checkpoint(), cache: [['not-json', 0.5]] })]) {
      writeFileSync(path, invalid)
      expect(() => loadCheckpoint(path, training), 'ERROR npc-corrupt-checkpoint seed=80 week=1').toThrow()
    }
    writeFileSync(path, valid)
    expect(() => writeCheckpoint(path, { ...checkpoint(), bestEnergy: NaN })).toThrow()
    expect(readFileSync(path, 'utf8'), 'ERROR npc-checkpoint-preserve seed=80 week=1').toBe(valid)
  } finally { rmSync(directory, { recursive: true, force: true }) }
})

it('checkpoint round-trips infinite energy without JSON null corruption', () => {
  const directory = mkdtempSync(join(tmpdir(), 'tc-npc-infinite-')), path = join(directory, 'checkpoint.json')
  try {
    const saved = checkpoint()
    saved.currentEnergy = saved.bestEnergy = saved.cache[0][1] = Infinity
    writeCheckpoint(path, saved)
    expect(loadCheckpoint(path, training), 'ERROR npc-infinite-energy seed=80 week=1').toEqual(saved)
    expect(readFileSync(path, 'utf8')).toContain('"Infinity"')
  } finally { rmSync(directory, { recursive: true, force: true }) }
})

it('thread budget defaults to all but one available CPU and respects TC_THREADS', () => {
  expect(threadCount('1')).toBe(1)
  expect(threadCount('15')).toBe(15)
  const previous = process.env.TC_THREADS
  try {
    delete process.env.TC_THREADS
    expect(threadCount()).toBe(Math.max(1, availableParallelism() - 1))
    process.env.TC_THREADS = '3'
    expect(threadCount()).toBe(3)
  } finally { if (previous === undefined) delete process.env.TC_THREADS; else process.env.TC_THREADS = previous }
  for (const value of ['', '0', '-1', '1.5', 'NaN', '9007199254740992']) {
    expect(() => threadCount(value), 'ERROR npc-threads seed=static week=0').toThrow('TC_THREADS')
  }
})

it('evaluator rejects invalid budgets and use after closure without starting workers', async () => {
  expect(() => createEvaluator(0), 'ERROR npc-pool-count seed=static week=0').toThrow()
  const evaluator = createEvaluator(1)
  await expect(evaluator.evaluate(initial(), fixtureContentMini, 0), 'ERROR npc-pool-seeds seed=0 week=0').rejects.toThrow()
  await evaluator.close()
  await expect(evaluator.evaluate(initial(), fixtureContentMini, 1), 'ERROR npc-pool-closed seed=1 week=0').rejects.toThrow('closed')
})

it('split plan reduction preserves fixed-grid ties and only sensible NPC observations', () => {
  const plans: PlanMeasurement[] = prices.flatMap(price => covers.map(cover => ({ price, cover,
    profit: 1, margin: price / 1000, winRate: price / 200, npcs: [] })))
  const actual = combinePlans('fixture', plans)
  expect(actual, 'ERROR npc-plan-ties seed=static week=12').toEqual({ seat: 'fixture', sensibleWinRate: 0.5,
    bestWinRate: 95 / 200, profit: 1, bestPlan: '95/7', bestMargin: 0.11, npcs: [] })
  expect(() => combinePlans('fixture', plans.slice(1))).toThrow('incomplete plan grid')
})
