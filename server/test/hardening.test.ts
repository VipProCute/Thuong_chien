import { afterEach, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import * as engine from '@tc/sim-core'
import { loadContent } from '@tc/content'
import { ApiErrorSchema } from '@tc/contracts'
import { buildServer } from '../src/app.ts'
import { createLimiter } from '../src/limits.ts'

const dirs: string[] = []
afterEach(() => { for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true }) })
function harness(allowedOrigins?: string[]) {
  const dir = mkdtempSync(join(tmpdir(), 'tc-hardening-')); dirs.push(dir)
  let now = 1_800_000_000_000
  const app = buildServer({ engine, loadContent, dbPath: join(dir, 'test.sqlite'), now: () => now, allowedOrigins })
  return { app, advance: (ms: number) => { now += ms } }
}
const room = { contentVersion: 'an-phu-m1', displayName: 'Host' }
const match = { contentVersion: 'an-phu-m1' }
const guess = { inviteCode: 'AAAAAAAA', displayName: 'Guest' }

it('shares the creation limit across matches and rooms without cookies and resets it', async () => {
  const h = harness()
  try {
    for (let i = 0; i < 200; i++) {
      const res = await h.app.inject({ method: 'POST', url: i === 0 ? '/api/matches' : '/api/rooms', payload: i === 0 ? match : room })
      expect(res.statusCode).toBe(200)
    }
    for (const [url, payload] of [['/api/matches', match], ['/api/rooms', room]] as const) {
      const res = await h.app.inject({ method: 'POST', url, payload })
      expect(res.statusCode).toBe(429); expect(res.json().error.code).toBe('MATCH_LIMIT')
    }
    h.advance(3_600_000)
    expect((await h.app.inject({ method: 'POST', url: '/api/rooms', payload: room })).statusCode).toBe(200)
  } finally { await h.app.close() }
})

it('limits failed joins by IP despite rotating owner cookies', async () => {
  const h = harness()
  try {
    for (let i = 0; i < 21; i++) {
      const res = await h.app.inject({ method: 'POST', url: '/api/rooms/join', headers: { cookie: `owner=${i.toString(16).padStart(32, '0')}` }, payload: guess })
      expect(res.statusCode).toBe(i < 20 ? 404 : 429)
      if (i === 20) expect(res.json().error.code).toBe('JOIN_LIMIT')
    }
    h.advance(60_000)
    expect((await h.app.inject({ method: 'POST', url: '/api/rooms/join', payload: guess })).statusCode).toBe(404)
  } finally { await h.app.close() }
})

it('caps failed joins globally across IPs', async () => {
  const h = harness()
  try {
    for (let i = 0; i <= 2000; i++) {
      const res = await h.app.inject({ method: 'POST', url: '/api/rooms/join', remoteAddress: `10.0.${Math.floor(i / 20)}.${i % 20}`, headers: { cookie: `owner=${i.toString(16).padStart(32, '0')}` }, payload: guess })
      expect(res.statusCode).toBe(i < 2000 ? 404 : 429)
    }
  } finally { await h.app.close() }
})

it('bounds limiter memory and evicts expired keys before old live keys', () => {
  const limiter = createLimiter({ windowMs: 100, max: 1, maxKeys: 3 })
  expect(limiter.hit('old', 0)).toBe(true)
  expect(limiter.hit('live', 50)).toBe(true)
  expect(limiter.hit('new', 100)).toBe(true)
  expect(limiter.hit('another', 100)).toBe(true)
  expect(limiter.limited('live', 100)).toBe(true)
  for (let i = 0; i < 10_000; i++) { limiter.hit(`key${i}`, 100); expect(limiter.size).toBeLessThanOrEqual(3) }
  expect(limiter.hit('key9999', 100)).toBe(false)
  expect(limiter.hit('key9999', 200)).toBe(true)
})

it('rejects cross-host and malformed origins on mutations', async () => {
  const h = harness()
  try {
    for (const origin of ['http://evil.example', 'null']) {
      const res = await h.app.inject({ method: 'POST', url: '/api/rooms', headers: { host: 'localhost', origin }, payload: room })
      expect(res.statusCode).toBe(403); expect(res.json().error.code).toBe('BAD_ORIGIN')
    }
    for (const headers of [{ host: 'localhost', origin: 'http://localhost:5173' }, { host: 'localhost' }]) {
      expect((await h.app.inject({ method: 'POST', url: '/api/rooms', headers, payload: room })).statusCode).toBe(200)
    }
    expect((await h.app.inject({ method: 'PUT', url: '/api/no-route', headers: { host: 'localhost', origin: 'http://evil.example' } })).statusCode).toBe(403)
    expect((await h.app.inject({ method: 'DELETE', url: '/api/no-route', headers: { host: 'localhost', origin: 'http://evil.example' } })).statusCode).toBe(403)
  } finally { await h.app.close() }
})

it('accepts a configured web origin behind a proxy (Vite dev, Render rewrite)', async () => {
  const h = harness(['http://localhost:5173'])
  try {
    const ok = await h.app.inject({ method: 'POST', url: '/api/rooms', headers: { host: 'localhost:8787', origin: 'http://localhost:5173' }, payload: room })
    expect(ok.statusCode).toBe(200)
    const denied = await h.app.inject({ method: 'POST', url: '/api/rooms', headers: { host: 'localhost:8787', origin: 'http://localhost:5174' }, payload: room })
    expect(denied.statusCode).toBe(403)
  } finally { await h.app.close() }
})

it('returns fixed envelopes for parse and uncaught errors', async () => {
  const h = harness()
  h.app.get('/api/throws', async () => { throw new Error('secret cookie and stack') })
  try {
    const invalid = await h.app.inject({ method: 'POST', url: '/api/rooms', headers: { 'content-type': 'application/json' }, payload: '{' })
    expect(invalid.statusCode).toBe(400)
    expect(ApiErrorSchema.parse(invalid.json())).toEqual({ error: { code: 'BAD_REQUEST', message: 'Invalid request' } })
    const thrown = await h.app.inject({ method: 'GET', url: '/api/throws' })
    expect(thrown.statusCode).toBe(500)
    expect(ApiErrorSchema.parse(thrown.json())).toEqual({ error: { code: 'INTERNAL', message: 'Internal error' } })
    expect(thrown.body).not.toContain('secret')
  } finally { await h.app.close() }
})
