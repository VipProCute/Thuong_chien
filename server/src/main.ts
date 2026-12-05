import { mkdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { FastifyInstance } from 'fastify'
import { postgresDb, sqliteDb } from './db.ts'
import * as engine from '@tc/sim-core'
import * as content from '@tc/content'
import { buildServer } from './app.ts'
import { runPlanInWorker } from './plan-worker.ts'

export function installShutdown(app: FastifyInstance): void {
  let closing = false
  const shutdown = () => {
    if (closing) return
    closing = true
    const timer = setTimeout(() => {
      app.log.error('Server shutdown timed out')
      process.exit(1)
    }, 10_000)
    void app.close().then(() => {
      clearTimeout(timer)
      process.exit(0)
    }, () => {
      clearTimeout(timer)
      app.log.error('Server shutdown failed')
      process.exit(1)
    })
  }
  process.on('SIGTERM', shutdown)
  process.on('SIGINT', shutdown)
  app.addHook('onClose', async () => {
    process.off('SIGTERM', shutdown)
    process.off('SIGINT', shutdown)
  })
}

async function main() {
  const production = process.env.NODE_ENV === 'production'
  const databaseUrl = process.env.DATABASE_URL?.trim()
  const devTools = process.env.TC_DEV_TOOLS === '1' || process.argv.includes('--dev-tools')
  if (production && !databaseUrl) throw new Error('Production requires DATABASE_URL')
  if (production && devTools) throw new Error('Production forbids TC_DEV_TOOLS=1 and --dev-tools')
  const loadContent = (content as { loadContent: (version: string) => import('@tc/contracts').Content }).loadContent
  const dbPath = process.env.TC_DB_PATH ?? resolve(dirname(fileURLToPath(import.meta.url)), '../data/game.sqlite')
  if (!databaseUrl) mkdirSync(dirname(dbPath), { recursive: true })
  const db = databaseUrl ? postgresDb(databaseUrl) : sqliteDb(dbPath)
  const allowedOrigins = (process.env.TC_ALLOWED_ORIGINS ?? (production ? '' : 'http://localhost:5173,http://127.0.0.1:5173')).split(',').filter(Boolean)
  let app: FastifyInstance | undefined
  try {
    app = buildServer({ engine, loadContent, db, dbPath, now: () => Date.now(), devTools, runPlan: runPlanInWorker, allowedOrigins,
      googleClientId: process.env.GOOGLE_CLIENT_ID, googleClientSecret: process.env.GOOGLE_CLIENT_SECRET,
      publicUrl: process.env.TC_PUBLIC_URL, trustProxy: process.env.TC_TRUST_PROXY === '1' ? 1 : false })
    installShutdown(app)
    await app.listen({ port: Number(process.env.PORT ?? 8787), host: process.env.HOST ?? '127.0.0.1' })
  } catch {
    console.error('Server startup failed: check DATABASE_URL, TC_PUBLIC_URL and Google sign-in configuration (requires both GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET; production requires HTTPS TC_PUBLIC_URL)')
    if (app) await app.close()
    else await db.close()
    process.exitCode = 1
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main()
