import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads'
import type { Content, PlanRequest, PlanResult } from '@tc/contracts'

if (!isMainThread) {
  const { runPlan } = await import('@tc/test-harness')
  const { request, content } = workerData as { request: PlanRequest; content: Content }
  parentPort!.postMessage(runPlan(request, content))
}

const PLAN_DEADLINE_MS = 60_000 // Bound worker time so a stalled plan cannot block the route indefinitely.

export function runPlanInWorker(request: PlanRequest, content: Content, deadlineMs = PLAN_DEADLINE_MS): Promise<PlanResult> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL(import.meta.url), { workerData: { request, content } })
    let settled = false
    const timer = setTimeout(() => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      void worker.terminate().catch(() => {})
      reject(new Error('Plan worker deadline exceeded'))
    }, deadlineMs)
    worker.once('message', (result: PlanResult) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      resolve(result)
    })
    worker.once('error', error => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      reject(error)
    })
    worker.once('exit', code => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      reject(new Error(`Plan worker exited with code ${code} before returning a result`))
    })
  })
}
