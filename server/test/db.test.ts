import { afterEach, describe, expect, it } from 'vitest'
import { sqliteDb, type Db } from '../src/db.ts'

const databases: Db[] = []
afterEach(async () => {
  for (const db of databases.splice(0)) await db.close()
})

async function database() {
  const db = sqliteDb(':memory:')
  databases.push(db)
  await db.exec('CREATE TABLE items(id INTEGER PRIMARY KEY, name TEXT)')
  return db
}

function gate() {
  let resolve!: () => void
  const promise = new Promise<void>(done => { resolve = done })
  return { promise, resolve }
}

const rows = 'SELECT id, name FROM items ORDER BY id'

describe('SQLite Db', () => {
  it('ERROR rollback on throw preserves the error and lets the next transaction commit', async () => {
    const db = await database()
    const error = new Error('abort')
    const failed = db.tx(async t => {
      await t.run('INSERT INTO items VALUES (?, ?)', 1, 'discarded')
      throw error
    })
    const next = db.tx(async t => {
      await t.run('INSERT INTO items VALUES (?, ?)', 2, 'kept')
      return 'committed'
    })
    await expect(failed).rejects.toBe(error)
    await expect(next).resolves.toBe('committed')
    expect(await db.all(rows)).toEqual([{ id: 2, name: 'kept' }])
    expect(await db.get('SELECT * FROM items WHERE id=?', 1)).toBeUndefined()
  })

  it('ERROR concurrent transactions run in invocation order across async yields', async () => {
    const db = await database()
    const started = gate()
    const release = gate()
    const order: string[] = []
    const first = db.tx(async t => {
      order.push('first:start')
      await t.run('INSERT INTO items VALUES (?, ?)', 1, 'first')
      started.resolve()
      await release.promise
      order.push('first:end')
    })
    await started.promise
    const second = db.tx(async t => {
      order.push('second:start')
      expect(await t.get('SELECT name FROM items WHERE id=?', 1)).toEqual({ name: 'first' })
      order.push('second:end')
    })
    await Promise.resolve()
    const whilePaused = [...order]
    release.resolve()
    await Promise.all([first, second])
    expect(whilePaused).toEqual(['first:start'])
    expect(order).toEqual(['first:start', 'first:end', 'second:start', 'second:end'])
  })

  it('ERROR nested transactions run inline and return their callback result', async () => {
    const db = await database()
    const result = await db.tx(async t => {
      await t.run('INSERT INTO items VALUES (?, ?)', 1, 'outer')
      return t.tx(async nested => {
        await nested.run('INSERT INTO items VALUES (?, ?)', 2, 'inner')
        return nested.all(rows)
      })
    })
    expect(result).toEqual([{ id: 1, name: 'outer' }, { id: 2, name: 'inner' }])
    expect(await db.all(rows)).toEqual(result)
  })

  it('ERROR a caught nested failure commits inner writes with the outer transaction without a savepoint', async () => {
    const db = await database()
    const error = new Error('nested failure')
    await db.tx(async t => {
      await t.run('INSERT INTO items VALUES (?, ?)', 1, 'outer')
      await expect(t.tx(async nested => {
        await nested.run('INSERT INTO items VALUES (?, ?)', 2, 'inner')
        throw error
      })).rejects.toBe(error)
      await t.run('INSERT INTO items VALUES (?, ?)', 3, 'continued')
    })
    expect(await db.all(rows)).toEqual([
      { id: 1, name: 'outer' }, { id: 2, name: 'inner' }, { id: 3, name: 'continued' },
    ])
  })

  it('ERROR an uncaught nested failure rolls back the whole transaction', async () => {
    const db = await database()
    await expect(db.tx(async t => {
      await t.run('INSERT INTO items VALUES (?, ?)', 1, 'outer')
      await t.tx(async nested => {
        await nested.run('INSERT INTO items VALUES (?, ?)', 2, 'inner')
        throw new Error('nested failure')
      })
    })).rejects.toThrow('nested failure')
    expect(await db.all(rows)).toEqual([])
  })

  it('ERROR root get/all/run/exec wait outside a yielding transaction', async () => {
    const db = await database()
    const started = gate()
    const release = gate()
    const transaction = db.tx(async t => {
      await t.run('INSERT INTO items VALUES (?, ?)', 1, 'uncommitted')
      started.resolve()
      await release.promise
      throw new Error('rollback')
    })
    const rejected = expect(transaction).rejects.toThrow('rollback')
    await started.promise
    const completed: string[] = []
    const get = db.get('SELECT name FROM items WHERE id=?', 1).then(value => { completed.push('get'); return value })
    const all = db.all(rows).then(value => { completed.push('all'); return value })
    const run = db.run('INSERT INTO items VALUES (?, ?)', 2, 'root run').then(() => { completed.push('run') })
    const exec = db.exec("INSERT INTO items VALUES (3, 'root exec')").then(() => { completed.push('exec') })
    await Promise.resolve()
    await Promise.resolve()
    const whilePaused = [...completed]
    release.resolve()
    await rejected
    expect(await get).toBeUndefined()
    expect(await all).toEqual([])
    await Promise.all([run, exec])
    expect(whilePaused).toEqual([])
    expect(completed).toEqual(['get', 'all', 'run', 'exec'])
    expect(await db.all(rows)).toEqual([{ id: 2, name: 'root run' }, { id: 3, name: 'root exec' }])
  })

  it('ERROR a rejected root query does not poison the queue', async () => {
    const db = await database()
    const invalid = db.run('INSERT INTO missing_table VALUES (?)', 1)
    const valid = db.run('INSERT INTO items VALUES (?, ?)', 1, 'kept')
    await expect(invalid).rejects.toThrow('no such table')
    await valid
    expect(await db.get('SELECT name FROM items WHERE id=?', 1)).toEqual({ name: 'kept' })
  })

  it('ERROR close waits for queued work and rejects later queries', async () => {
    const db = sqliteDb(':memory:')
    const started = gate()
    const release = gate()
    const order: string[] = []
    const transaction = db.tx(async t => {
      started.resolve()
      await release.promise
      await t.exec('CREATE TABLE items(id INTEGER)')
      order.push('transaction')
    })
    await started.promise
    const query = db.get('SELECT COUNT(*) AS count FROM items').then(value => { order.push('query'); return value })
    const closed = db.close().then(() => { order.push('close') })
    await Promise.resolve()
    const whilePaused = [...order]
    release.resolve()
    await transaction
    expect(await query).toEqual({ count: 0 })
    await closed
    expect(whilePaused).toEqual([])
    expect(order).toEqual(['transaction', 'query', 'close'])
    await expect(db.get('SELECT 1')).rejects.toThrow()
  })
})
