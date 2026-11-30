import { DatabaseSync, type SQLInputValue } from 'node:sqlite'

export interface Db {
  get<T>(sql: string, ...args: unknown[]): Promise<T | undefined>
  all<T>(sql: string, ...args: unknown[]): Promise<T[]>
  run(sql: string, ...args: unknown[]): Promise<void>
  exec(sql: string): Promise<void>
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
          connection.exec('ROLLBACK')
          throw error
        }
      })
    },
    close() { return enqueue(async () => { connection.close() }) },
  }
}
