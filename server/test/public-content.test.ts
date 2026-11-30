import { expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { loadContent } from '@tc/content'
import * as engine from '@tc/sim-core'
import { buildServer } from '../src/app.ts'

it('hides event rules in both public content responses', async () => {
  const content = loadContent('an-phu-m1')
  expect(content.eventRules).toBeDefined()
  const dir = mkdtempSync(join(tmpdir(), 'tc-public-content-'))
  const app = buildServer({ engine, loadContent: () => content, dbPath: join(dir, 'test.sqlite'), now: () => 1_800_000_000_000 })
  try {
    const created = await app.inject({ method: 'POST', url: '/api/matches', payload: { contentVersion: content.contentVersion } })
    expect(created.statusCode, 'ERROR public-content-create').toBe(200)
    expect(created.json().content).not.toHaveProperty('eventRules')
    const cookie = String(created.headers['set-cookie']).split(';')[0]!
    const id = created.json().state.matchId
    const response = await app.inject({ method: 'GET', url: `/api/matches/${id}/content`, headers: { cookie } })
    expect(response.statusCode, 'ERROR public-content-get').toBe(200)
    expect(response.json()).not.toHaveProperty('eventRules')
    expect(response.json()).toEqual(created.json().content)
  } finally {
    await app.close()
    rmSync(dir, { recursive: true, force: true })
  }
})
