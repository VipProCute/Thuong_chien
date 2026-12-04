import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { postgresDb, sqliteDb } from '../src/db.ts'

const fake = vi.hoisted(() => ({
  exec: vi.fn(), close: vi.fn(), query: vi.fn(), release: vi.fn(), connect: vi.fn(), end: vi.fn(),
}))

vi.mock('node:sqlite', () => ({
  DatabaseSync: class {
    exec = fake.exec
    close = fake.close
  },
}))
vi.mock('pg', () => ({
  Pool: class {
    query = fake.query
    connect = fake.connect
    end = fake.end
    on = vi.fn()
  },
  types: { setTypeParser: vi.fn() },
}))

beforeEach(() => {
  vi.resetAllMocks()
  fake.connect.mockResolvedValue({ query: fake.query, release: fake.release })
})
afterEach(() => { vi.restoreAllMocks() })

describe.each(['sqlite', 'postgres'] as const)('%s transaction failures with a fake connection', dialect => {
  it.each([
    { phase: 'callback', rollbackFails: false },
    { phase: 'commit', rollbackFails: false },
    { phase: 'callback', rollbackFails: true },
    { phase: 'commit', rollbackFails: true },
  ])('ERROR preserves $phase error and remains usable when rollbackFails=$rollbackFails', async ({ phase, rollbackFails }) => {
    const original = new Error('original failure with private data')
    const rollbackError = new Error('rollback failure with connection credentials')
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    const statements: string[] = []
    let commitFails = phase === 'commit'
    const execute = (sql: string) => {
      statements.push(sql)
      if (sql === 'COMMIT' && commitFails) {
        commitFails = false
        throw original
      }
      if (sql === 'ROLLBACK' && rollbackFails) throw rollbackError
    }
    fake.exec.mockImplementation(execute)
    fake.query.mockImplementation(async (sql: string) => {
      execute(sql)
      return { rows: [] }
    })
    const db = dialect === 'sqlite' ? sqliteDb(':memory:') : postgresDb('fake connection')
    const failed = db.tx(async t => {
      await t.exec('SELECT 1')
      if (phase === 'callback') throw original
      return 'not committed'
    })
    const queued = db.exec('SELECT 2')
    await expect(failed).rejects.toBe(original)
    await queued
    await expect(db.tx(async t => {
      await t.exec('SELECT 3')
      return 'committed'
    })).resolves.toBe('committed')

    expect(statements.filter(sql => /^(BEGIN|COMMIT|ROLLBACK)/.test(sql))).toEqual([
      dialect === 'sqlite' ? 'BEGIN IMMEDIATE' : 'BEGIN',
      ...(phase === 'commit' ? ['COMMIT'] : []),
      'ROLLBACK',
      dialect === 'sqlite' ? 'BEGIN IMMEDIATE' : 'BEGIN',
      'COMMIT',
    ])
    if (dialect === 'sqlite') {
      expect(statements.indexOf('SELECT 2')).toBeGreaterThan(statements.indexOf('ROLLBACK'))
    } else {
      expect(fake.release.mock.calls).toEqual([[], []])
    }
    expect(log.mock.calls).toEqual(rollbackFails ? [['Database rollback failed']] : [])
    expect(fake.close).not.toHaveBeenCalled()
    expect(fake.end).not.toHaveBeenCalled()
    await db.close()
    expect(dialect === 'sqlite' ? fake.close : fake.end).toHaveBeenCalledOnce()
  })
})
