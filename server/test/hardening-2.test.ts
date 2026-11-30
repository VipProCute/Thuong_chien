import { afterEach, expect, it, vi } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import * as engine from '@tc/sim-core'
import { loadContent } from '@tc/content'
import { PlanRequestSchema } from '@tc/contracts'
import { buildServer, type ServerDeps } from '../src/app.ts'
import { runPlanInWorker } from '../src/plan-worker.ts'

const dirs: string[] = []
const apps: ReturnType<typeof buildServer>[] = []
afterEach(async () => {
  for (const app of apps.splice(0)) await app.close()
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
  vi.unstubAllEnvs()
})
function build(options: Partial<ServerDeps> = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'tc-hardening-2-')); dirs.push(dir)
  const app = buildServer({ engine, loadContent, dbPath: join(dir, 'test.sqlite'), now: () => 1_800_000_000_000, ...options })
  apps.push(app)
  return app
}
const plan = { contentVersion: 'an-phu-m1', regionId: 'industrial', categoryId: 'C07', seeds: 1 }

it('uses only exact host-prefixed owner cookies in production', async () => {
  vi.stubEnv('NODE_ENV', 'production')
  const app = build({ publicUrl: 'https://game.example' })
  const created = await app.inject({ method: 'POST', url: '/api/matches', payload: { contentVersion: 'an-phu-m1' } })
  expect(created.statusCode).toBe(200)
  const cookie = String(created.headers['set-cookie'])
  expect(cookie).toMatch(/^__Host-owner=[0-9a-f]{32};/)
  expect(cookie).toContain('; Secure')
  expect(cookie).toContain('; HttpOnly; SameSite=Lax; Path=/')
  expect(cookie).not.toMatch(/;\s*Domain=/i)
  const token = cookie.split(';')[0]!.split('=')[1]!
  const url = `/api/matches/${created.json().state.matchId}/state`
  for (const value of [`owner=${token}`, '__Host-owner=abc', `__Host-owner=${token}x`, `__Host-owner=A${token.slice(1)}`]) {
    expect((await app.inject({ method: 'GET', url, headers: { cookie: value } })).statusCode).toBe(404)
  }
  expect((await app.inject({ method: 'GET', url, headers: { cookie: `__Host-owner=${token}` } })).statusCode).toBe(200)
})

it('keeps local owner cookies working without accepting the production name', async () => {
  vi.stubEnv('NODE_ENV', 'development')
  const app = build()
  const created = await app.inject({ method: 'POST', url: '/api/matches', payload: { contentVersion: 'an-phu-m1' } })
  expect(created.statusCode).toBe(200)
  const cookie = String(created.headers['set-cookie'])
  expect(cookie).toMatch(/^owner=[0-9a-f]{32};/)
  expect(cookie).not.toContain('; Secure')
  const pair = cookie.split(';')[0]!
  const url = `/api/matches/${created.json().state.matchId}/state`
  expect((await app.inject({ method: 'GET', url, headers: { cookie: pair } })).statusCode).toBe(200)
  expect((await app.inject({ method: 'GET', url, headers: { cookie: `__Host-${pair}` } })).statusCode).toBe(404)
})

it('registers the plan route only when explicitly enabled', async () => {
  const runPlan = vi.fn(async () => { throw new Error('test') })
  for (const devTools of [undefined, false, true]) {
    const app = build({ devTools, runPlan })
    const response = await app.inject({ method: 'POST', url: '/api/dev/plan', payload: plan })
    expect(response.statusCode).toBe(devTools ? 500 : 404)
  }
  expect(runPlan).toHaveBeenCalledTimes(1)
})

it('rejects expired workers and releases the plan busy flag', async () => {
  const content = loadContent('an-phu-m1')
  await expect(runPlanInWorker(PlanRequestSchema.parse(plan), content, 1)).rejects.toThrow('Plan worker deadline exceeded')
  const runPlan = vi.fn((request, workerContent) => runPlanInWorker(request, workerContent, 1))
  const app = build({ devTools: true, runPlan })
  for (let i = 0; i < 2; i++) {
    const response = await app.inject({ method: 'POST', url: '/api/dev/plan', payload: plan })
    expect(response.statusCode).toBe(500)
    expect(response.json().error.code).toBe('PLAN_FAILED')
  }
  expect(runPlan).toHaveBeenCalledTimes(2)
})
