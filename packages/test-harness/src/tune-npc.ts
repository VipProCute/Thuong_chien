import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { registerHooks } from 'node:module'
import { availableParallelism } from 'node:os'
import { dirname } from 'node:path'
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { parseArgs } from 'node:util'
import { z } from 'zod'
import type { Content, Rng } from '@tc/contracts'
import type { NPC_PARAMS } from '@tc/sim-core'
import type { PlanMeasurement, SeatMeasurement } from './experiments/npc-strength.ts'

export type Theta = { -readonly [P in keyof typeof NPC_PARAMS]: { -readonly [K in keyof typeof NPC_PARAMS[P]]: number } }
export const bounds = {
  priorElasticity: [-8, -0.1, 0.5], shareWeight: [0, 3000, 300], marginWeight: [0, 2000, 200],
  lowPriceWeight: [0, 5_000_000, 500_000], cashPenaltyWeight: [0, 8, 1], carryingWeight: [0, 0.5, 0.05],
  tau: [10_000, 2_000_000, 200_000], safetyWeeks: [0, 6, 1], paybackWeeks: [1, 8, 1],
  setupOutletWeight: [0, 2000, 200], setupMarginWeight: [0, 2000, 200], setupCreditWeight: [0, 0.1, 0.01],
  setupRentWeight: [0, 3, 0.3], setupNoise: [0, 10_000_000, 1_000_000], newsTrust: [0, 0.6, 0.05], warningCoverDays: [0, 7, 1],
} satisfies Record<keyof Theta[keyof Theta], number[]>

const positiveInteger = z.number().int().positive().safe()
const parameterSchema = z.object(Object.fromEntries(Object.entries(bounds).map(([key, [low, high]]) =>
  [key, ['safetyWeeks', 'paybackWeeks', 'warningCoverDays'].includes(key) ? z.number().int().min(low).max(high) : z.number().min(low).max(high)])) as Record<keyof typeof bounds, z.ZodNumber>).strict()
const thetaSchema = z.object({ COST_LEADER: parameterSchema, COVERAGE_BUILDER: parameterSchema, DIGITAL_OPTIMIZER: parameterSchema }).strict()
const energySchema = z.union([z.number().nonnegative().finite(), z.literal('Infinity').transform(() => Infinity)])
const cacheKeySchema = z.string().superRefine((key, ctx) => {
  try { thetaSchema.parse(JSON.parse(key)) }
  catch { ctx.addIssue({ code: 'custom', message: 'Invalid cached theta' }) }
})
const checkpointSchema = z.object({
  iteration: z.number().int().nonnegative().safe(), current: thetaSchema, currentEnergy: energySchema,
  best: thetaSchema, bestEnergy: energySchema, cache: z.array(z.tuple([cacheKeySchema, energySchema])),
  iterations: positiveInteger, seeds: positiveInteger, contentHash: z.string().regex(/^[a-f0-9]{64}$/),
}).strict().superRefine((value, ctx) => {
  const cache = new Map(value.cache)
  if (value.iteration > value.iterations || value.bestEnergy > value.currentEnergy || cache.size !== value.cache.length
    || cache.get(JSON.stringify(value.current)) !== value.currentEnergy || cache.get(JSON.stringify(value.best)) !== value.bestEnergy) {
    ctx.addIssue({ code: 'custom', message: 'Inconsistent annealing checkpoint' })
  }
})
export type Checkpoint = z.infer<typeof checkpointSchema>
export type AnnealingState = Pick<Checkpoint, 'iteration' | 'current' | 'currentEnergy' | 'best' | 'bestEnergy'>
type Training = Pick<Checkpoint, 'iterations' | 'seeds' | 'contentHash'>

export function loadCheckpoint(path: string, training: Training): Checkpoint {
  const saved = checkpointSchema.parse(JSON.parse(readFileSync(path, 'utf8')))
  for (const key of ['seeds', 'iterations', 'contentHash'] as const) {
    if (saved[key] !== training[key]) throw new Error(`checkpoint ${key} differs: saved=${saved[key]} requested=${training[key]}`)
  }
  return saved
}

export function writeCheckpoint(path: string, checkpoint: Checkpoint): void {
  // Zero-revenue plans can have infinite energy; JSON must not silently turn it into null.
  const serialized = JSON.stringify(checkpoint, (_key, value: unknown) => value === Infinity ? 'Infinity' : value)
  checkpointSchema.parse(JSON.parse(serialized))
  mkdirSync(dirname(path), { recursive: true })
  const temporary = `${path}.${process.pid}.tmp`
  writeFileSync(temporary, `${serialized}\n`)
  renameSync(temporary, path)
}

export function neighbour(theta: Theta, rng: Rng): Theta {
  const next = structuredClone(theta), profiles = Object.keys(next) as (keyof Theta)[]
  const profile = profiles[rng.nextInt(profiles.length)]
  const keys = Object.keys(bounds) as (keyof typeof bounds)[], key = keys[rng.nextInt(keys.length)]
  const [low, high, step] = bounds[key], old = next[profile][key]
  const direction = rng.nextInt(2) ? 1 : -1
  const candidate = old + direction * step
  next[profile][key] = Number(Math.max(low, Math.min(high, candidate === old || candidate < low || candidate > high
    ? old - direction * step : candidate)).toFixed(6))
  return next
}

export async function anneal(initial: Theta, iterations: number, rngForIteration: (iteration: number) => Rng,
  evaluate: (theta: Theta) => Promise<number>, progress: (state: AnnealingState) => void | Promise<void> = () => {}, resume?: AnnealingState) {
  positiveInteger.parse(iterations)
  const current = structuredClone(initial), currentEnergy = resume ? resume.currentEnergy : await evaluate(current)
  const state: AnnealingState = resume ? structuredClone({ iteration: resume.iteration, current: resume.current,
    currentEnergy: resume.currentEnergy, best: resume.best, bestEnergy: resume.bestEnergy })
    : { iteration: 0, current, currentEnergy, best: structuredClone(current), bestEnergy: currentEnergy }
  if (state.iteration > iterations) throw new Error('checkpoint iteration exceeds budget')
  await progress(structuredClone(state))
  for (let iteration = state.iteration + 1; iteration <= iterations; iteration++) {
    const rng = rngForIteration(iteration), next = neighbour(state.current, rng), nextEnergy = await evaluate(next)
    const temperature = 0.1 * (0.001 / 0.1) ** (iteration / iterations)
    if (nextEnergy <= state.currentEnergy || rng.nextU32() / 0x1_0000_0000 < Math.exp((state.currentEnergy - nextEnergy) / temperature)) {
      state.current = next; state.currentEnergy = nextEnergy
    }
    if (nextEnergy < state.bestEnergy) { state.best = structuredClone(next); state.bestEnergy = nextEnergy }
    state.iteration = iteration
    await progress(structuredClone(state))
  }
  return { theta: state.best, energy: state.bestEnergy }
}

export function threadCount(value = process.env.TC_THREADS): number {
  const requested = value === undefined ? Math.max(1, availableParallelism() - 1) : Number(value)
  if (!Number.isSafeInteger(requested) || requested < 1) throw new Error('TC_THREADS must be a positive integer')
  return requested
}

export function createEvaluator(count = threadCount()) {
  positiveInteger.parse(count)
  const pool: { worker: Worker; failure?: Error }[] = []
  let lastContent: Content | undefined, closed = false
  const request = <T>(cell: typeof pool[number], job: unknown) => new Promise<T>((resolve, reject) => {
    if (cell.failure) { reject(cell.failure); return }
    const { worker } = cell
    const cleanup = () => { worker.off('message', message); worker.off('error', error); worker.off('exit', exit) }
    const message = (reply: { result: T; error?: string }) => {
      cleanup(); if (reply.error) reject(new Error(reply.error)); else resolve(reply.result)
    }
    const error = (cause: Error) => { cleanup(); reject(cause) }
    const exit = (code: number) => error(new Error(`NPC evaluator exited ${code}`))
    worker.once('message', message); worker.once('error', error); worker.once('exit', exit)
    worker.postMessage(job)
  })
  return {
    async evaluate(theta: Theta, content: Content, seedCount: number): Promise<SeatMeasurement[]> {
      if (closed) throw new Error('NPC evaluator is closed')
      positiveInteger.parse(seedCount)
      const { seats, prices, covers } = await import('./experiments/g2-balance.ts')
      const { combinePlans } = await import('./experiments/npc-strength.ts')
      const allSeats = seats(content), grid = prices.flatMap(price => covers.map(cover => ({ price, cover })))
      if (!pool.length) for (let i = 0; i < Math.min(count, allSeats.length * grid.length); i++) {
        const cell: typeof pool[number] = { worker: new Worker(new URL(import.meta.url), { workerData: { tuneNpc: true }, execArgv: [] }) }
        cell.worker.on('error', error => { cell.failure = error instanceof Error ? error : new Error(String(error)) })
        cell.worker.on('exit', code => { cell.failure = new Error(`NPC evaluator exited ${code}`) })
        pool.push(cell)
      }
      const results: PlanMeasurement[][] = allSeats.map(() => new Array(grid.length))
      let cursor = 0
      await Promise.all(pool.map(async cell => {
        await request(cell, { type: 'configure', theta, seedCount, ...(lastContent === content ? {} : { content }) })
        while (cursor < allSeats.length * grid.length) {
          const index = cursor++, seatIndex = Math.floor(index / grid.length), planIndex = index % grid.length
          results[seatIndex][planIndex] = await request<PlanMeasurement>(cell,
            { type: 'plan', seat: allSeats[seatIndex], ...grid[planIndex] })
        }
      }))
      lastContent = content
      return allSeats.map((seat, index) => combinePlans(seat.id, results[index]))
    },
    async close() { closed = true; await Promise.all(pool.map(cell => cell.worker.terminate())) },
  }
}

const entry = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href
if (entry || !isMainThread && workerData?.tuneNpc) {
  // Source packages retain emitted .js specifiers; native Node runs their .ts sources here.
  registerHooks({ resolve(specifier, context, nextResolve) {
    try { return nextResolve(specifier, context) }
    catch (error) {
      if (error instanceof Error && 'code' in error && error.code === 'ERR_MODULE_NOT_FOUND'
        && specifier.startsWith('.') && specifier.endsWith('.js')) return nextResolve(`${specifier.slice(0, -3)}.ts`, context)
      throw error
    }
  } })
  if (!isMainThread) {
    const { NPC_PARAMS } = await import('@tc/sim-core')
    const { ContentSchema } = await import('@tc/contracts')
    const { measurePlan, eventsOff } = await import('./experiments/npc-strength.ts')
    const { seats } = await import('./experiments/g2-balance.ts')
    const seatSchema = z.object({ id: z.string(), regionId: z.string(), categoryId: z.string() }).strict()
    const jobSchema = z.discriminatedUnion('type', [
      z.object({ type: z.literal('configure'), theta: thetaSchema, content: ContentSchema.optional(), seedCount: positiveInteger }).strict(),
      z.object({ type: z.literal('plan'), seat: seatSchema, price: z.number(), cover: z.number() }).strict(),
    ])
    let content: Content | undefined, seeds: number[] = [], allSeats: ReturnType<typeof seats> = []
    parentPort!.on('message', (input: unknown) => {
      try {
        const job = jobSchema.parse(input)
        if (job.type === 'configure') {
          for (const profile of Object.keys(job.theta) as (keyof Theta)[]) Object.assign(NPC_PARAMS[profile], job.theta[profile])
          if (job.content) { content = eventsOff(job.content); allSeats = seats(content) }
          if (!content) throw new Error('NPC worker has no content')
          if (seeds.length !== job.seedCount) seeds = Array.from({ length: job.seedCount }, (_, i) => i + 1)
          parentPort!.postMessage({ result: null })
        } else {
          if (!content || !seeds.length || !allSeats.some(seat => seat.id === job.seat.id
            && seat.regionId === job.seat.regionId && seat.categoryId === job.seat.categoryId)) throw new Error('Invalid NPC seat job')
          parentPort!.postMessage({ result: measurePlan(content, job.seat, seeds, job.price, job.cover) })
        }
      } catch (error) { parentPort!.postMessage({ error: error instanceof Error ? error.message : String(error) }) }
    })
  } else {
    let evaluator: ReturnType<typeof createEvaluator> | undefined
    try {
      const { values } = parseArgs({ options: { iterations: { type: 'string', default: '200' }, seeds: { type: 'string', default: '10' }, resume: { type: 'boolean', default: false } } })
      const integerArgument = z.string().regex(/^\d+$/).transform(Number).pipe(positiveInteger)
      const iterations = integerArgument.parse(values.iterations), seedCount = integerArgument.parse(values.seeds)
      const { loadContent } = await import('@tc/content')
      const { NPC_PARAMS, createRng, seedFor } = await import('@tc/sim-core')
      const { aggregate, energy, eventsOff, report } = await import('./experiments/npc-strength.ts')
      const content = eventsOff(loadContent('an-phu-m1'))
      const contentHash = createHash('sha256').update(JSON.stringify(content)).digest('hex')
      const training = { iterations, seeds: seedCount, contentHash }
      const checkpointPath = fileURLToPath(new URL('../results/tune-npc/checkpoint.json', import.meta.url))
      const saved = values.resume ? loadCheckpoint(checkpointPath, training) : undefined
      console.log(`Training content SHA256=${contentHash}`)
      if (saved) console.log(`Resuming after iteration=${saved.iteration}/${iterations}; next iteration=${saved.iteration + 1}`)
      evaluator = createEvaluator()
      const cache = new Map<string, number>(saved?.cache)
      const best = await anneal(structuredClone(NPC_PARAMS), iterations, iteration => createRng(seedFor(80, 'npc-annealing', iteration)), async theta => {
        const key = JSON.stringify(theta)
        if (!cache.has(key)) {
          const started = performance.now(), measurements = await evaluator!.evaluate(theta, content, seedCount)
          console.log(`evaluation seeds=1..${seedCount} seconds=${((performance.now() - started) / 1000).toFixed(3)}`)
          if (cache.size === 0) console.log(`Before tuning:\n${report(measurements, Array.from({ length: seedCount }, (_, i) => i + 1)).text}`)
          cache.set(key, energy(aggregate(measurements)))
        }
        return cache.get(key)!
      }, state => {
        writeCheckpoint(checkpointPath, { ...state, ...training, cache: [...cache] })
        console.log(`iteration=${state.iteration}/${iterations} seeds=1..${seedCount} bestEnergy=${state.bestEnergy.toFixed(8)}`)
      }, saved)
      console.log(`Best theta: ${JSON.stringify(best.theta, null, 2)}\nBest energy (seeds 1–${seedCount}): ${best.energy}`)
      // Reload after tuning: content may have changed while this process ran.
      const source = new URL('../../content/src/an-phu-m1.ts', import.meta.url)
      const digest = createHash('sha256').update(readFileSync(source)).digest('hex')
      const { anPhuM1 } = await import(`${source.href}?final=${digest}`)
      const { ContentSchema } = await import('@tc/contracts')
      const finalContent = ContentSchema.parse(anPhuM1)
      console.log(`Final content SHA256=${digest}`)
      console.log(report(await evaluator.evaluate(best.theta, finalContent, 50), Array.from({ length: 50 }, (_, i) => i + 1)).text)
    } catch (error) {
      console.error(`ERROR tune-npc: ${error instanceof Error ? error.message : String(error)}`)
      process.exitCode = 1
    } finally { await evaluator?.close() }
  }
}
