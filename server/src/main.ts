import { mkdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import Fastify from 'fastify'
import * as engine from '@tc/sim-core'
import * as content from '@tc/content'
import { buildServer } from './app.ts'
import { runPlanInWorker } from './plan-worker.ts'

const loadContent = (content as { loadContent: (version: string) => import('@tc/contracts').Content }).loadContent
const dbPath = process.env.TC_DB_PATH ?? resolve(dirname(fileURLToPath(import.meta.url)), '../data/game.sqlite')
mkdirSync(dirname(dbPath), { recursive: true })
const devTools = process.env.TC_DEV_TOOLS === '1' || process.env.NODE_ENV !== 'production'
const app = buildServer({ engine, loadContent, dbPath, now: () => Date.now(), devTools, runPlan: runPlanInWorker })
const port = Number(process.env.PORT ?? 8787)
await app.listen({ port, host: process.env.HOST ?? '127.0.0.1' })
