import { DatabaseSync, type SQLInputValue } from 'node:sqlite'
import { Pool, types, type PoolClient } from 'pg'

export interface Db {
  readonly dialect: 'sqlite' | 'postgres'
  get<T>(sql: string, ...args: unknown[]): Promise<T | undefined>
  all<T>(sql: string, ...args: unknown[]): Promise<T[]>
  run(sql: string, ...args: unknown[]): Promise<void>
  exec(sql: string): Promise<void>
  // Scoped tx runs inline without a savepoint; caught inner failures leave writes in the outer transaction.
  tx<T>(work: (t: Db) => Promise<T>): Promise<T>
  close(): Promise<void>
}

export function sqliteDb(path: string): Db {
  const connection = new DatabaseSync(path)
  let queue = Promise.resolve()

  function enqueue<T>(work: () => Promise<T>): Promise<T> {
    const result = queue.then(work)
    queue = result.then(() => {}, () => {})
    return result
  }

  // Scoped operations bypass the queue so yielding callbacks retain exclusive access.
  const scoped: Db = {
    dialect: 'sqlite',
    async get<T>(sql: string, ...args: unknown[]) {
      return connection.prepare(sql).get(...args as SQLInputValue[]) as T | undefined
    },
    async all<T>(sql: string, ...args: unknown[]) {
      return connection.prepare(sql).all(...args as SQLInputValue[]) as T[]
    },
    async run(sql, ...args) {
      connection.prepare(sql).run(...args as SQLInputValue[])
    },
    async exec(sql) { connection.exec(sql) },
    async tx(work) { return work(scoped) },
    async close() { throw new Error('Cannot close a transaction-scoped Db') },
  }

  return {
    dialect: 'sqlite',
    get<T>(sql: string, ...args: unknown[]) { return enqueue(() => scoped.get<T>(sql, ...args)) },
    all<T>(sql: string, ...args: unknown[]) { return enqueue(() => scoped.all<T>(sql, ...args)) },
    run(sql, ...args) { return enqueue(() => scoped.run(sql, ...args)) },
    exec(sql) { return enqueue(() => scoped.exec(sql)) },
    tx(work) {
      return enqueue(async () => {
        connection.exec('BEGIN IMMEDIATE')
        try {
          const result = await work(scoped)
          connection.exec('COMMIT')
          return result
        } catch (error) {
          try { connection.exec('ROLLBACK') }
          catch { console.error('Database rollback failed') }
          throw error
        }
      })
    },
    close() { return enqueue(async () => { connection.close() }) },
  }
}

// shortcut: SQL has no literal question marks; use a tokenizer if that changes.
export function postgresSql(sql: string): string {
  let index = 0
  return sql.replace(/\?/g, () => `$${++index}`)
}

export function postgresDb(connectionString: string): Db {
  types.setTypeParser(20, Number) // Epoch ms and COUNT(*) fit within JS safe integers.
  const pool = new Pool({ connectionString, connectionTimeoutMillis: 2_000 })
  pool.on('error', () => { console.error('Database pool connection failed') })

  function bind(connection: Pool | PoolClient): Db {
    const scoped: Db = {
      dialect: 'postgres',
      async get<T>(sql: string, ...args: unknown[]) {
        return (await connection.query(postgresSql(sql), args)).rows[0] as T | undefined
      },
      async all<T>(sql: string, ...args: unknown[]) {
        return (await connection.query(postgresSql(sql), args)).rows as T[]
      },
      async run(sql, ...args) { await connection.query(postgresSql(sql), args) },
      async exec(sql) { await connection.query(postgresSql(sql)) },
      async tx(work) { return work(scoped) },
      async close() { throw new Error('Cannot close a transaction-scoped Db') },
    }
    return scoped
  }

  return {
    ...bind(pool),
    async tx(work) {
      const client = await pool.connect()
      try {
        await client.query('BEGIN')
        // Match SQLite BEGIN IMMEDIATE: one writer transaction across all server instances.
        await client.query('SELECT pg_advisory_xact_lock(42)')
        const result = await work(bind(client))
        await client.query('COMMIT')
        return result
      } catch (error) {
        try { await client.query('ROLLBACK') }
        catch { console.error('Database rollback failed') }
        throw error
      } finally { client.release() }
    },
    async close() { await pool.end() },
  }
}
