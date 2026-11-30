import { createHash } from 'node:crypto'
import { registerHooks } from 'node:module'
import { availableParallelism } from 'node:os'
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads'
import { pathToFileURL } from 'node:url'
import { parseArgs } from 'node:util'
import type { Content, Rng } from '@tc/contracts'
import type { NPC_PARAMS } from '@tc/sim-core'
import type { SeatMeasurement } from './experiments/npc-strength.ts'

export type Theta = { -readonly [P in keyof typeof NPC_PARAMS]: { -readonly [K in keyof typeof NPC_PARAMS[P]]: number } }
export const bounds = {
  priorElasticity: [-8, -0.1, 0.5], shareWeight: [0, 3000, 300], marginWeight: [0, 2000, 200],
  lowPriceWeight: [0, 5_000_000, 500_000], cashPenaltyWeight: [0, 8, 1], carryingWeight: [0, 0.5, 0.05],
  tau: [10_000, 2_000_000, 200_000], safetyWeeks: [0, 6, 1], paybackWeeks: [1, 8, 1],
  setupOutletWeight: [0, 2000, 200], setupMarginWeight: [0, 2000, 200], setupCreditWeight: [0, 0.1, 0.01],
  setupRentWeight: [0, 3, 0.3], setupNoise: [0, 10_000_000, 1_000_000], newsTrust: [0, 0.6, 0.05], warningCoverDays: [0, 7, 1],
} satisfies Record<keyof Theta[keyof Theta], number[]>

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

export async function anneal(initial: Theta, iterations: number, rng: Rng, evaluate: (theta: Theta) => Promise<number>,
  progress: (iteration: number, energy: number, theta: Theta) => void = () => {}) {
  if (!Number.isSafeInteger(iterations) || iterations < 1) throw new Error('iterations must be a positive safe integer')
  let current = structuredClone(initial), currentEnergy = await evaluate(current)
  let best = structuredClone(current), bestEnergy = currentEnergy
  progress(0, bestEnergy, best)
  for (let iteration = 1; iteration <= iterations; iteration++) {
    const next = neighbour(current, rng), nextEnergy = await evaluate(next)
    const temperature = 0.1 * (0.001 / 0.1) ** (iteration / iterations)
    if (nextEnergy <= currentEnergy || rng.nextU32() / 0x1_0000_0000 < Math.exp((currentEnergy - nextEnergy) / temperature)) {
      current = next; currentEnergy = nextEnergy
    }
    if (nextEnergy < bestEnergy) { best = structuredClone(next); bestEnergy = nextEnergy }
    progress(iteration, bestEnergy, best)
  }
  return { theta: best, energy: bestEnergy }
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
    const { measureSeat } = await import('./experiments/npc-strength.ts')
    parentPort!.on('message', (job: { theta: Theta; content: Content; seedCount: number; seat: Parameters<typeof measureSeat>[1] }) => {
      try {
        for (const profile of Object.keys(job.theta) as (keyof Theta)[]) Object.assign(NPC_PARAMS[profile], job.theta[profile])
        parentPort!.postMessage({ measurement: measureSeat(job.content, job.seat, Array.from({ length: job.seedCount }, (_, i) => i + 1)) })
      } catch (error) { parentPort!.postMessage({ error: error instanceof Error ? error.message : String(error) }) }
    })
  } else {
    const workers: Worker[] = []
    try {
      const { z } = await import('zod')
      const { values } = parseArgs({ options: { iterations: { type: 'string', default: '200' }, seeds: { type: 'string', default: '10' } } })
      const iterations = z.string().regex(/^\d+$/).transform(Number).pipe(z.number().int().positive().safe()).parse(values.iterations)
      const seedCount = z.string().regex(/^\d+$/).transform(Number).pipe(z.number().int().positive().safe()).parse(values.seeds)
      const { loadContent } = await import('@tc/content')
      const { NPC_PARAMS, createRng, seedFor } = await import('@tc/sim-core')
      const { seats } = await import('./experiments/g2-balance.ts')
      const { aggregate, energy, eventsOff, report } = await import('./experiments/npc-strength.ts')
      const content = eventsOff(loadContent('an-phu-m1')), allSeats = seats(content)
      console.log(`Training content SHA256=${createHash('sha256').update(JSON.stringify(content)).digest('hex')}`)
      for (let i = 0; i < Math.min(allSeats.length, availableParallelism()); i++) {
        workers.push(new Worker(new URL(import.meta.url), { workerData: { tuneNpc: true } }))
      }
      const evaluate = async (theta: Theta, data: Content, seedCount: number) => {
        const measurements: SeatMeasurement[] = new Array(allSeats.length)
        let cursor = 0
        await Promise.all(workers.map(async worker => {
          while (cursor < allSeats.length) {
            const index = cursor++
            measurements[index] = await new Promise<SeatMeasurement>((resolve, reject) => {
              const cleanup = () => { worker.off('message', message); worker.off('error', error); worker.off('exit', exit) }
              const message = (reply: { measurement: SeatMeasurement; error?: string }) => {
                cleanup(); if (reply.error) reject(new Error(reply.error)); else resolve(reply.measurement)
              }
              const error = (cause: Error) => { cleanup(); reject(cause) }
              const exit = (code: number) => error(new Error(`NPC evaluator exited ${code}`))
              worker.once('message', message); worker.once('error', error); worker.once('exit', exit)
              worker.postMessage({ theta, content: data, seedCount, seat: allSeats[index] })
            })
          }
        }))
        return measurements
      }
      const cache = new Map<string, number>()
      const best = await anneal(structuredClone(NPC_PARAMS), iterations, createRng(seedFor(80, 'npc-annealing', 0)), async theta => {
        const key = JSON.stringify(theta)
        if (!cache.has(key)) {
          const measurements = await evaluate(theta, content, seedCount)
          if (cache.size === 0) console.log(`Before tuning:\n${report(measurements, Array.from({ length: seedCount }, (_, i) => i + 1)).text}`)
          cache.set(key, energy(aggregate(measurements)))
        }
        return cache.get(key)!
      }, (iteration, bestEnergy, theta) => {
        if (iteration === 0 || iteration % 10 === 0 || iteration === iterations) {
          console.log(`iteration=${iteration}/${iterations} seeds=1..${seedCount} bestEnergy=${bestEnergy.toFixed(8)}`)
          console.log(JSON.stringify(theta))
        }
      })
      console.log(`Best theta: ${JSON.stringify(best.theta, null, 2)}\nBest energy (seeds 1–${seedCount}): ${best.energy}`)
      // Reload after tuning: T78 may have changed the shared content while this process ran.
      const { readFileSync } = await import('node:fs')
      const source = new URL('../../content/src/an-phu-m1.ts', import.meta.url)
      const digest = createHash('sha256').update(readFileSync(source)).digest('hex')
      const { anPhuM1 } = await import(`${source.href}?final=${digest}`)
      const { ContentSchema } = await import('@tc/contracts')
      const finalContent = ContentSchema.parse(anPhuM1)
      console.log(`Final content SHA256=${digest}`)
      console.log(report(await evaluate(best.theta, finalContent, 50), Array.from({ length: 50 }, (_, i) => i + 1)).text)
    } catch (error) {
      console.error(`ERROR tune-npc: ${error instanceof Error ? error.message : String(error)}`)
      process.exitCode = 1
    } finally { await Promise.all(workers.map(worker => worker.terminate())) }
  }
}
