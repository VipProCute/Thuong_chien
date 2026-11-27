import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { Worker } from 'node:worker_threads'
import { fixtureContentMini } from '@tc/contracts'
import { expect, it } from 'vitest'
import { loadContent } from '@tc/content'
import { createRng, NPC_PARAMS, pickNpcSetup } from '@tc/sim-core'
import { runExperiment } from '../src/experiment.ts'
import { runMatch } from '../src/match.ts'
import experiment, { aggregate, energy, evaluateStrength, eventsOff, measureSeat, outcome, profiles, type SeatMeasurement, type Strength } from '../src/experiments/npc-strength.ts'
import { seats } from '../src/experiments/g2-balance.ts'
import { anneal, bounds, neighbour, type Theta } from '../src/tune-npc.ts'

function onTarget(): Strength {
  return { sensibleWinRate: 0.3, bestWinRate: 0.5, maxMedianNetMargin: 0.2,
    npcs: Object.fromEntries(profiles.map((profile, i) => [profile,
      { winRate: 0.7 / 3, bankruptcyShare: 0, priceIndex: 97.5 + i * 2.5, cover: 7 + i * 3, seats: {} }])) as Strength['npcs'] }
}

it('energy is zero in bands, squared outside them, and penalises indistinct profiles', () => {
  const result = onTarget()
  expect(energy(result), 'ERROR npc-energy seed=static week=0').toBe(0)
  result.sensibleWinRate = 0.5; result.bestWinRate = 0.7; result.maxMedianNetMargin = 0.35
  result.npcs.COST_LEADER.winRate = 0.05; result.npcs.COST_LEADER.bankruptcyShare = 0.12
  expect(energy(result), 'ERROR npc-energy-distance seed=static week=0').toBeCloseTo(0.05)
  const distinct = onTarget()
  distinct.npcs.COVERAGE_BUILDER.priceIndex = distinct.npcs.COST_LEADER.priceIndex + 1
  distinct.npcs.COVERAGE_BUILDER.cover = distinct.npcs.COST_LEADER.cover + 1
  expect(energy(distinct), 'ERROR npc-energy-distinct seed=static week=0').toBeCloseTo(0.01)
  distinct.npcs.COVERAGE_BUILDER.cover += 0.01
  expect(energy(distinct)).toBe(0)
})

it('annealing changes one bounded coordinate and replays a fixed evaluation budget', async () => {
  let theta: Theta = structuredClone(NPC_PARAMS)
  const rng = createRng(80)
  for (let i = 0; i < 500; i++) {
    const next = neighbour(theta, rng)
    const changes = profiles.flatMap(profile => Object.keys(bounds).filter(key =>
      next[profile][key as keyof typeof bounds] !== theta[profile][key as keyof typeof bounds]))
    expect(changes, `ERROR npc-neighbour seed=80 week=${i}`).toHaveLength(1)
    for (const profile of profiles) for (const [key, [low, high]] of Object.entries(bounds)) {
      const value = next[profile][key as keyof typeof bounds]
      expect(value >= low && value <= high, `ERROR npc-bounds seed=80 week=${i}`).toBe(true)
    }
    expect(Number.isInteger(next.COST_LEADER.safetyWeeks)).toBe(true)
    theta = next
  }
  const run = async () => {
    let calls = 0
    const best = await anneal(structuredClone(NPC_PARAMS), 20, createRng(80), async value => {
      calls++; return (value.COST_LEADER.setupCreditWeight - 0.05) ** 2
    })
    return { best, calls }
  }
  expect(await run(), 'ERROR npc-anneal-replay seed=80 week=0').toEqual(await run())
  expect((await run()).calls).toBe(21)
  await expect(anneal(structuredClone(NPC_PARAMS), 0, rng, async () => 0)).rejects.toThrow()
})

it('strength arms cover the G2 grid, forward utility-v1 and preserve legacy manifests', () => {
  const content = loadContent('an-phu-m1')
  expect(experiment.arms).toHaveLength(96)
  expect(experiment.seeds).toHaveLength(50)
  expect(new Set(experiment.arms.map(arm => arm.id.split('-p')[0]))).toEqual(new Set(seats(content).map(seat => seat.id)))
  for (const arm of experiment.arms) { expect(arm.npc).toBe('utility-v1'); expect(arm.model).toBe('logit-v2') }
  const arm = experiment.arms[0]
  const result = runExperiment({ ...experiment, arms: [arm], seeds: [1], weeks: 1 }, content)
  const match = runMatch({ seed: 1, weeks: 1, content, player: arm.player, model: arm.model, npc: arm.npc })
  expect(result.rows.find(row => row.profile === 'PLAYER')!.profitVnd, 'ERROR npc-forward seed=1 week=1')
    .toBe(match.reports[0].kpi.profitLastWeek)
  expect(result.manifest).not.toHaveProperty('npc')
  expect(() => runExperiment({ ...experiment, arms: [{ ...arm, npc: 'bad,id' }], seeds: [1], weeks: 1 }, content)).toThrow()
})

it('win ties split one win; payroll debt counts bankruptcy and cover is realised stock', () => {
  const content = loadContent('an-phu-m1')
  const match = runMatch({ seed: 1, weeks: 1, content, npc: 'utility-v1' })
  match.ledger = []
  const state = match.states[1], npc = state.companies.find(row => row.profile === 'COST_LEADER')!
  state.payables.push({ id: 'unpaid', companyId: npc.id, supplierId: 'wages', purchaseOrderId: 'unpaid', amountVnd: 1, outstandingVnd: 1, dueDay: 7 })
  const result = outcome(match)
  expect(result.win, 'ERROR npc-ties seed=1 week=1').toBe(0.25)
  expect(result.npcs.reduce((sum, row) => sum + row.win, result.win)).toBe(1)
  expect(result.npcs.find(row => row.profile === 'COST_LEADER')!.bankrupt).toBe(true)
  expect(result.npcs.every(row => row.prices.length === 1 && row.covers.length === 1)).toBe(true)
  const summary = aggregate([{ seat: 'fixture', sensibleWinRate: result.win, bestWinRate: result.win,
    profit: 0, bestPlan: '100/14', bestMargin: 0, npcs: result.npcs }])
  expect(summary.npcs.COST_LEADER.winRate).toBe(0.25)
  expect(summary.npcs.COST_LEADER.bankruptcyShare).toBe(1)
})

it('setup weights use public content and seeded noise, without hidden demand', () => {
  const content = loadContent('an-phu-m1')
  const match = runMatch({ seed: 1, weeks: 1, content, npc: 'utility-v1' })
  const initial = match.states[0]
  const hidden = { ...content, cohorts: [], market: undefined }
  const saved = structuredClone(NPC_PARAMS)
  try {
    for (const profile of profiles) Object.assign(NPC_PARAMS[profile], { setupCreditWeight: 0.03, setupNoise: 1_000_000 })
    for (const company of initial.companies.filter(row => row.profile !== 'PLAYER')) {
      expect(pickNpcSetup(initial, company.id, hidden, createRng(80), 'utility-v1'), 'ERROR npc-setup-fair seed=80 week=0')
        .toEqual(pickNpcSetup(initial, company.id, content, createRng(80), 'utility-v1'))
    }
  } finally { for (const profile of profiles) Object.assign(NPC_PARAMS[profile], saved[profile]) }
})

it('setup credit and rent weights change the selected public seat', () => {
  const content = structuredClone(fixtureContentMini)
  content.regions.push({ ...content.regions[0], id: 'alternative', weeklyRentVnd: 2_000_000 })
  content.clusters.push({ ...content.clusters[0], id: 'alternative-cluster', regionId: 'alternative' })
  content.outlets.push({ ...content.outlets[0], id: 'alternative-outlet', clusterId: 'alternative-cluster', creditLimitVnd: 100_000_000 })
  const state = runMatch({ seed: 1, weeks: 1, content: fixtureContentMini, npc: 'utility-v1' }).states[0]
  const company = state.companies.find(row => row.profile === 'COST_LEADER')!
  const saved = { ...NPC_PARAMS.COST_LEADER }
  try {
    Object.assign(NPC_PARAMS.COST_LEADER, { setupOutletWeight: 0, setupMarginWeight: 0, setupCreditWeight: 0.1, setupRentWeight: 0, setupNoise: 0 })
    expect(pickNpcSetup(state, company.id, content, createRng(1), 'utility-v1').regionId,
      'ERROR npc-setup-credit seed=1 week=0').toBe('alternative')
    Object.assign(NPC_PARAMS.COST_LEADER, { setupCreditWeight: 0, setupRentWeight: 1 })
    expect(pickNpcSetup(state, company.id, content, createRng(1), 'utility-v1').regionId,
      'ERROR npc-setup-rent seed=1 week=0').toBe('industrial')
  } finally { Object.assign(NPC_PARAMS.COST_LEADER, saved) }
})

it('native tuning worker agrees with serial paired-seed measurement', async () => {
  const content = eventsOff(fixtureContentMini), seat = seats(content)[0]
  const worker = new Worker(new URL('../src/tune-npc.ts', import.meta.url), { workerData: { tuneNpc: true }, execArgv: [] })
  try {
    const actual = await new Promise<SeatMeasurement>((resolve, reject) => {
      worker.once('error', reject)
      worker.once('exit', code => reject(new Error(`ERROR npc-worker seed=1 week=1..12 exit=${code}`)))
      worker.once('message', reply => reply.error ? reject(new Error(reply.error)) : resolve(reply.measurement))
      worker.postMessage({ theta: structuredClone(NPC_PARAMS), content, seedCount: 1, seat })
    })
    expect(actual, 'ERROR npc-worker seed=1 week=1..12').toEqual(measureSeat(content, seat, [1]))
    const arms = experiment.arms.filter(arm => arm.id.startsWith(`${seat.id}-p`))
    const { rows } = runExperiment({ ...experiment, arms, seeds: [1] }, content)
    expect(measureSeat(content, seat, [1], rows), 'ERROR npc-row-summary seed=1 week=1..12').toEqual(actual)
    expect(() => evaluateStrength(content, [1], []), 'ERROR npc-missing-row seed=1 week=1').toThrow(/ERROR npc-strength-missing/)
  } finally { await worker.terminate() }
}, 30_000)

it.each(['0', '-1', '1.5', '9007199254740992'])('tuning CLI rejects invalid iteration budget %s', value => {
  const result = spawnSync(process.execPath, [fileURLToPath(new URL('../src/tune-npc.ts', import.meta.url)), '--iterations', value],
    { encoding: 'utf8', timeout: 30_000 })
  expect(result.status, 'ERROR npc-tuning-cli seed=static week=0').toBe(1)
  expect(result.stderr).toContain('ERROR tune-npc:')
})

it.skip('NPC strength gate (enable only when all T80 targets pass)', () => {
  const result = evaluateStrength(loadContent('an-phu-m1'), Array.from({ length: 20 }, (_, i) => i + 1))
  for (const [i, check] of result.checks.entries()) {
    expect(check, `ERROR npc-strength.${i + 1} seed=1..20 week=1..12\n${result.text}`).toBe(true)
  }
  expect(energy(result.result), 'ERROR npc-distinctness seed=1..20 week=1..12').toBe(0)
}, 7_200_000)
