import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads'
import type { Content, PlanRequest, PlanResult } from '@tc/contracts'

if (!isMainThread) {
  const { runPlan } = await import('@tc/test-harness')
  const { request, content } = workerData as { request: PlanRequest; content: Content }
  parentPort!.postMessage(runPlan(request, content))
}

export function runPlanInWorker(request: PlanRequest, content: Content): Promise<PlanResult> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL(import.meta.url), { workerData: { request, content } })
    let settled = false
    worker.once('message', (result: PlanResult) => {
      settled = true
      resolve(result)
    })
    worker.once('error', error => {
      settled = true
      reject(error)
    })
    worker.once('exit', code => {
      if (!settled) reject(new Error(`Plan worker exited with code ${code} before returning a result`))
    })
  })
}
