import { afterEach, describe, expect, it, vi } from 'vitest'
import { DatabaseSync } from 'node:sqlite'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import * as engine from '@tc/sim-core'
import { ContentSchema, PlanRequestSchema, PlanResultSchema, fixtureContentMini } from '@tc/contracts'
import type { Content, PlanRequest, PlanResult } from '@tc/contracts'
import { buildServer } from '../src/app.ts'

const dirs: string[] = []
const apps: { close: () => Promise<unknown> }[] = []
afterEach(async () => {
  for (const app of apps.splice(0)) await app.close()
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

const body = { contentVersion: fixtureContentMini.contentVersion, regionId: 'industrial', categoryId: 'C07', seeds: 5 }
const stat = { p10: 0, median: 0, p90: 0 }
const fakeResult = (request: PlanRequest): PlanResult => ({
  request, weeks: [],
  summary: { totalProfit: stat, finalCash: stat, cashCrisisSeeds: 0, invariantViolations: 0, bestSeed: 1, worstSeed: 1 },
  elapsedMs: 0,
})

function build(devTools: boolean, runPlan = vi.fn(async (request: PlanRequest) => fakeResult(request)), content: Content = fixtureContentMini) {
  const dir = mkdtempSync(join(tmpdir(), 'tc-plan-')); dirs.push(dir)
  const dbPath = join(dir, 'plan.sqlite')
  const app = buildServer({ engine, loadContent: () => content, dbPath, now: () => 1_800_000_000_000, devTools, runPlan })
  apps.push(app)
  return { app, dbPath, runPlan }
}

const post = (app: { inject: (o: object) => Promise<any> }, payload: unknown) =>
  app.inject({ method: 'POST', url: '/api/dev/plan', payload })

describe('POST /api/dev/plan', () => {
  it('is not registered when devTools is off', async () => {
    const { app, runPlan } = build(false)
    const res = await post(app, body)
    expect(res.statusCode).toBe(404)
    expect(runPlan).not.toHaveBeenCalled()
  })

  it('rejects a bad body with 400 and never runs the plan', async () => {
    const { app, runPlan } = build(true)
    const res = await post(app, { ...body, seeds: 'lots' })
    expect(res.statusCode).toBe(400)
    expect(runPlan).not.toHaveBeenCalled()
  })

  it('rejects seeds above 200 with 400 and does not cut them silently', async () => {
    const { app, runPlan } = build(true)
    const res = await post(app, { ...body, seeds: 201 })
    expect(res.statusCode).toBe(400)
    expect(res.json().error.message).toContain('at most 200')
    expect(runPlan).not.toHaveBeenCalled()
  })

  it('returns 200 with the plan result and passes parsed defaults to runPlan', async () => {
    const { app, runPlan } = build(true)
    const res = await post(app, body)
    expect(res.statusCode).toBe(200)
    expect(PlanResultSchema.parse(res.json())).toEqual(fakeResult(PlanRequestSchema.parse(body)))
    expect(runPlan).toHaveBeenCalledWith(PlanRequestSchema.parse(body), fixtureContentMini)
  })

  it('forwards event/calendar overrides and accepts a known forced event', async () => {
    const content = ContentSchema.parse({ ...fixtureContentMini, events: [{
      id: 'known-event', name: 'Known event', newsText: 'Public news', weight: 1,
      scope: {}, phases: [{ weeks: 1, effects: [{ target: 'demand', bps: 12000 }] }],
    }] })
    const { app, runPlan } = build(true, undefined, content)
    const payload = { ...body, events: 'on', startWeekOfYear: 50, forceEventId: 'known-event' }
    const res = await post(app, payload)
    expect(res.statusCode, 'ERROR plan-known-event seed=1').toBe(200)
    expect(runPlan, 'ERROR plan-known-event seed=1').toHaveBeenCalledWith(PlanRequestSchema.parse(payload), content)
    expect(res.json().request, 'ERROR plan-known-event seed=1').toEqual(PlanRequestSchema.parse(payload))
  })

  it.each(['unknown-event', 'another-unknown'])('rejects forceEventId=%s without reflecting it or calling runPlan', async forceEventId => {
    const { app, runPlan } = build(true)
    const res = await post(app, { ...body, events: 'on', forceEventId })
    expect(res.statusCode, 'ERROR plan-unknown-event seed=1').toBe(400)
    expect(res.json(), 'ERROR plan-unknown-event seed=1').toEqual({ error: { code: 'UNKNOWN_EVENT', message: 'Unknown event' } })
    expect(runPlan, 'ERROR plan-unknown-event seed=1').not.toHaveBeenCalled()
    expect((await post(app, body)).statusCode, 'ERROR plan-unknown-event seed=1').toBe(200)
  })

  it('returns 429 PLAN_BUSY while another plan is running', async () => {
    let release!: () => void
    const gate = new Promise<void>(r => { release = r })
    const runPlan = vi.fn(async (request: PlanRequest) => { await gate; return fakeResult(request) })
    const { app } = build(true, runPlan)
    const first = post(app, body)
    await vi.waitFor(() => expect(runPlan).toHaveBeenCalledTimes(1))
    const second = await post(app, body)
    expect(second.statusCode).toBe(429)
    expect(second.json().error.code).toBe('PLAN_BUSY')
    release()
    expect((await first).statusCode).toBe(200)
    expect((await post(app, body)).statusCode).toBe(200)
  })

  it('leaves the matches table untouched', async () => {
    const { app, dbPath } = build(true)
    await app.ready()
    const db = new DatabaseSync(dbPath)
    db.prepare('INSERT INTO matches(id,owner_id,config_json,state_json,version,phase,round,deadline) VALUES(?,?,?,?,?,?,?,?)').run('m1', 'owner1', '{}', '{}', 0, 'SETUP', 0, null)
    const before = db.prepare('SELECT * FROM matches').all()
    expect((await post(app, body)).statusCode).toBe(200)
    expect(db.prepare('SELECT * FROM matches').all()).toEqual(before)
    db.close()
  })
})
