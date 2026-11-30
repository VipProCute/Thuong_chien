import { mkdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { postgresDb, sqliteDb } from './db.ts'
import * as engine from '@tc/sim-core'
import * as content from '@tc/content'
import { buildServer } from './app.ts'
import { runPlanInWorker } from './plan-worker.ts'
import { mailerFromEnv } from './mailer-resend.ts'

const loadContent = (content as { loadContent: (version: string) => import('@tc/contracts').Content }).loadContent
const dbPath = process.env.TC_DB_PATH ?? resolve(dirname(fileURLToPath(import.meta.url)), '../data/game.sqlite')
const databaseUrl = process.env.DATABASE_URL
if (!databaseUrl) mkdirSync(dirname(dbPath), { recursive: true })
const db = databaseUrl ? postgresDb(databaseUrl) : sqliteDb(dbPath)
// Dev tools (plan route) are opt-in: TC_DEV_TOOLS=1 or the local `npm run dev` flag; never on by default.
const devTools = process.env.TC_DEV_TOOLS === '1' || process.argv.includes('--dev-tools')
// The web app reaches the API through a proxy (Vite in dev, Render rewrite in prod), so its Origin differs from Host.
const allowedOrigins = (process.env.TC_ALLOWED_ORIGINS ?? (process.env.NODE_ENV === 'production' ? '' : 'http://localhost:5173,http://127.0.0.1:5173')).split(',').filter(Boolean)
const app = buildServer({ engine, loadContent, db, dbPath, now: () => Date.now(), devTools, runPlan: runPlanInWorker, allowedOrigins,
  mailer: mailerFromEnv(), publicUrl: process.env.TC_PUBLIC_URL, trustProxy: process.env.TC_TRUST_PROXY === '1' ? 1 : false })
const port = Number(process.env.PORT ?? 8787)
await app.listen({ port, host: process.env.HOST ?? '127.0.0.1' })
