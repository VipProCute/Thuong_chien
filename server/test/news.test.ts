import { afterEach, describe, expect, it, vi } from 'vitest'
import { DatabaseSync } from 'node:sqlite'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import * as engine from '@tc/sim-core'
import { loadContent } from '@tc/content'
import { runPlan } from '@tc/test-harness'
import { ContentSchema, type Content, type MatchConfig, type MarketNews } from '@tc/contracts'
import { buildServer } from '../src/app.ts'

const dirs: string[] = []
const apps: ReturnType<typeof buildServer>[] = []
afterEach(async () => {
  for (const app of apps.splice(0)) await app.close()
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

const content = ContentSchema.parse({
  ...loadContent('an-phu-m1'),
  scenarioStarts: [1, 20, 45],
  seasons: [{
    id: 'test-season', name: 'Public season', fromWeek: 1, toWeek: 52,
    scope: { regionIds: ['industrial'], categoryIds: ['C07'] },
    effects: [{ target: 'demand', bps: 11000 }],
  }],
  events: [{
    id: 'test-event', name: 'Public event', newsText: 'Demand rises then falls', weight: 1,
    scope: { regionIds: ['industrial'], categoryIds: ['C07'] },
    phases: [
      { weeks: 1, effects: [{ target: 'demand', bps: 13000 }] },
      { weeks: 1, effects: [{ target: 'demand', bps: 8000 }] },
    ],
  }],
  eventRules: { firstWeek: 4, gapWeeks: { min: 4, max: 4 }, warningAccuracyBps: 10000 },
})

async function create(data: Content = content) {
  const dir = mkdtempSync(join(tmpdir(), 'tc-news-')); dirs.push(dir)
  const dbPath = join(dir, 'news.sqlite')
  let now = 1_800_000_000_000
  const resolveWeek = vi.fn(engine.resolveWeek)
  const app = buildServer({ engine: { ...engine, resolveWeek }, loadContent: () => data, dbPath, now: () => now })
  apps.push(app)
  const created = await app.inject({ method: 'POST', url: '/api/matches', payload: { contentVersion: data.contentVersion, weeks: 12 } })
  expect(created.statusCode, 'ERROR news-create').toBe(200)
  const cookie = String(created.headers['set-cookie']).split(';')[0]!
  const id = created.json().state.matchId as string
  const request = (method: 'GET' | 'POST', path: string, payload?: object) =>
    app.inject({ method, url: `/api/matches/${id}${path}`, headers: { cookie }, payload })
  return { created, dbPath, id, request, resolveWeek, expire: () => { now += 30_001 } }
}

function stored(dbPath: string, id: string) {
  const db = new DatabaseSync(dbPath)
  try {
    return db.prepare('SELECT config_json, state_json FROM matches WHERE id=?').get(id) as { config_json: string; state_json: string }
  } finally { db.close() }
}

function saveConfig(dbPath: string, id: string, config: MatchConfig) {
  const db = new DatabaseSync(dbPath)
  try { db.prepare('UPDATE matches SET config_json=? WHERE id=?').run(JSON.stringify(config), id) } finally { db.close() }
}

describe('public market news', () => {
  it.each([undefined, [], [1, 20, 45]])('stores seeded new-match defaults for scenarioStarts=%j', async scenarioStarts => {
    const h = await create({ ...content, scenarioStarts })
    const cfg: MatchConfig = JSON.parse(stored(h.dbPath, h.id).config_json)
    const error = `ERROR news-defaults seed=${cfg.seed} week=0`
    expect(cfg.events, error).toBe('on')
    expect(cfg.npcModel, error).toBe('utility-v1')
    if (scenarioStarts?.length) {
      const picked = scenarioStarts[engine.createRng(engine.seedFor(cfg.seed, 'start-week', 0)).nextInt(scenarioStarts.length)]
      expect(cfg.startWeekOfYear, error).toBe(picked)
      expect(h.created.json().state.startWeekOfYear, error).toBe(picked)
    } else {
      expect(cfg, error).not.toHaveProperty('startWeekOfYear')
      expect(h.created.json().state, error).not.toHaveProperty('startWeekOfYear')
    }
    expect(h.created.json().state.marketNews, error).toEqual([])
    const start = await h.request('POST', '/start', { regionId: 'industrial', categoryId: 'C07' })
    expect(start.statusCode, error).toBe(200)
    expect(start.json().state.marketNews.every((item: { kind: string }) => item.kind === 'SEASON'), error).toBe(true) // events on: round 1 shows public seasons, no event before firstWeek
    expect(stored(h.dbPath, h.id).config_json, error).toBe(JSON.stringify(cfg))
  })

  it('plays all twelve weeks without changing an old config missing event/calendar fields', async () => {
    const h = await create()
    const cfg: MatchConfig = JSON.parse(stored(h.dbPath, h.id).config_json)
    delete cfg.events
    delete cfg.startWeekOfYear
    saveConfig(h.dbPath, h.id, cfg)
    let response = await h.request('POST', '/start', { regionId: 'industrial', categoryId: 'C07' })
    for (let week = 1; week <= 12; week++) {
      const error = `ERROR news-old-save seed=${cfg.seed} week=${week}`
      expect(response.statusCode, error).toBe(200)
      expect(response.json().state, error).not.toHaveProperty('startWeekOfYear')
      expect(response.json().state.marketNews, error).toEqual([])
      const ready = await h.request('POST', `/rounds/${week}/ready`, { expectedVersion: response.json().state.version, idempotencyKey: `old-${week}` })
      expect(ready.statusCode, error).toBe(200)
      expect(ready.json().report.marketNews, error).toEqual([])
      if (week < 12) response = await h.request('POST', '/next')
      else expect(ready.json().state.phase, error).toBe('FINISHED')
      expect(stored(h.dbPath, h.id).config_json, error).toBe(JSON.stringify(cfg))
    }
  })

  it('exposes only public, current news and next-week warnings through every week and response path', async () => {
    const h = await create()
    const cfg: MatchConfig = { ...JSON.parse(stored(h.dbPath, h.id).config_json), seed: 63, events: 'on', startWeekOfYear: 1 }
    saveConfig(h.dbPath, h.id, cfg)
    const schedule = engine.eventSchedule(cfg, content)
    expect(schedule.map(event => event.startRound), 'ERROR news-schedule seed=63 week=0').toEqual([4, 8, 12])
    const seen = new Set<string>()
    const check = (body: any, week: number) => {
      const error = `ERROR news-no-leak seed=63 week=${week}`
      const serialized = JSON.stringify(body)
      for (const key of ['phases', 'effects', 'weight', 'eventSchedule', 'eventRules']) {
        expect(serialized, error).not.toContain(`"${key}"`)
      }
      for (const key of ['eventSchedule', 'eventRules']) expect(serialized, error).not.toContain(key)
      for (const record of [body.state, body.report].filter(Boolean)) {
        expect(record.marketNews.length, error).toBeLessThanOrEqual(8)
        if (record === body.state) expect(record.marketNews, error).toEqual(engine.newsFor(cfg, content, schedule, week).slice(0, 8))
        else expect(record.marketNews, error).toEqual(h.resolveWeek.mock.results.at(-1)!.value.report.marketNews)
        for (const item of record.marketNews as MarketNews[]) {
          // demandDirection is a public addition to the current contract, not a hidden effect value.
          expect(Object.keys(item).sort(), error).toEqual(['kind', 'id', 'name', 'text', 'regionIds', 'categoryIds', 'weeksLeft', 'demandDirection'].sort())
          seen.add(item.kind)
          if (item.kind === 'SEASON') continue
          const visible = schedule.filter(event => event.eventId === item.id && event.startRound <= week + 1
            && (item.kind === 'WARNING' ? event.startRound === week + 1 && event.warned
              : event.phases.some(phase => phase.fromRound <= week + (record === body.report ? 1 : 0) && phase.toRound >= week)))
          expect(visible.length, error).toBeGreaterThan(0)
        }
      }
      if (body.state) expect(body.state.startWeekOfYear, error).toBe(1)
    }
    const started = await h.request('POST', '/start', { regionId: 'industrial', categoryId: 'C07' })
    expect(started.statusCode, 'ERROR news-start seed=63 week=1').toBe(200)
    check(started.json(), 1)
    for (let week = 1; week <= 12; week++) {
      const error = `ERROR news-flow seed=63 week=${week}`
      const state = await h.request('GET', '/state')
      expect(state.statusCode, error).toBe(200)
      expect(state.json().state.phase, error).toBe('PREPARE')
      check(state.json(), week)
      if (week % 2 === 0) h.expire()
      const readyBody = { expectedVersion: state.json().state.version, idempotencyKey: `news-${week}` }
      const ready = await h.request('POST', `/rounds/${week}/ready`, readyBody)
      expect(ready.statusCode, error).toBe(200)
      check(ready.json(), week)
      const retry = await h.request('POST', `/rounds/${week}/ready`, readyBody)
      expect(retry.json(), error).toEqual(ready.json())
      const after = await h.request('GET', '/state')
      expect(after.statusCode, error).toBe(200)
      check(after.json(), week)
      const report = await h.request('GET', `/rounds/${week}/report`)
      expect(report.statusCode, error).toBe(200)
      check(report.json(), week)
      expect(report.json().report, error).toEqual(ready.json().report)
      const saved = stored(h.dbPath, h.id)
      const db = new DatabaseSync(h.dbPath)
      try {
        const row = db.prepare('SELECT report_json FROM round_results WHERE match_id=? AND round=?').get(h.id, week) as { report_json: string }
        expect(report.json().report, error).toEqual(JSON.parse(row.report_json))
      } finally { db.close() }
      for (const text of [saved.config_json, saved.state_json]) {
        expect(text, error).not.toContain('eventSchedule')
        expect(text, error).not.toContain('eventRules')
      }
      if (week < 12) {
        const next = await h.request('POST', `/next?round=${week}`)
        expect(next.statusCode, error).toBe(200)
        check(next.json(), week + 1)
        const nextRetry = await h.request('POST', `/next?round=${week}`)
        expect(nextRetry.json(), error).toEqual(next.json())
      } else expect(ready.json().state.phase, error).toBe('FINISHED')
    }
    expect([...seen].sort(), 'ERROR news-kinds seed=63 week=12').toEqual(['EVENT', 'SEASON', 'WARNING'])
  })

  it('runs a known forced event through the real plan runner and rejects an unknown event', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'tc-news-plan-')); dirs.push(dir)
    const app = buildServer({ engine, loadContent: () => content, dbPath: join(dir, 'plan.sqlite'), now: () => 1_800_000_000_000, devTools: true, runPlan })
    apps.push(app)
    const payload = { contentVersion: content.contentVersion, regionId: 'industrial', categoryId: 'C07', firstSeed: 63, seeds: 1, weeks: 4, events: 'on', startWeekOfYear: 1, forceEventId: 'test-event' }
    const known = await app.inject({ method: 'POST', url: '/api/dev/plan', payload })
    const error = 'ERROR news-real-plan seed=63 week=4'
    expect(known.statusCode, error).toBe(200)
    expect(known.json().request, error).toMatchObject(payload)
    expect(known.json().weeks, error).toHaveLength(4)
    expect(known.json().summary.invariantViolations, error).toBe(0)
    const unknown = await app.inject({ method: 'POST', url: '/api/dev/plan', payload: { ...payload, forceEventId: 'unknown-event' } })
    expect(unknown.statusCode, error).toBe(400)
    expect(unknown.json(), error).toEqual({ error: { code: 'UNKNOWN_EVENT', message: 'Unknown event' } })
  })

  it('caps the owner projection at eight public news items', async () => {
    const crowded = ContentSchema.parse({ ...content, seasons: Array.from({ length: 10 }, (_, index) => ({ ...content.seasons![0], id: `season-${index}` })) })
    const h = await create(crowded)
    const cfg: MatchConfig = { ...JSON.parse(stored(h.dbPath, h.id).config_json), seed: 63, events: 'on', startWeekOfYear: 1 }
    saveConfig(h.dbPath, h.id, cfg)
    const start = await h.request('POST', '/start', { regionId: 'industrial', categoryId: 'C07' })
    expect(start.statusCode, 'ERROR news-cap seed=63 week=1').toBe(200)
    expect(start.json().state.marketNews, 'ERROR news-cap seed=63 week=1').toEqual(engine.newsFor(cfg, crowded, engine.eventSchedule(cfg, crowded), 1).slice(0, 8))
    expect(start.json().state.marketNews, 'ERROR news-cap seed=63 week=1').toHaveLength(8)
  })
})
