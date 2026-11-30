import type { FastifyInstance } from 'fastify'
import { PlanRequestSchema, PlanResultSchema } from '@tc/contracts'
import type { Content } from '@tc/contracts'
import type { ServerDeps } from '../app.ts'

export function registerDev(app: FastifyInstance, ctx: {
  deps: ServerDeps
  bad: (reply: any, status: number, code: string, message: string) => any
  failed: (app: FastifyInstance, reply: any, status: number, code: string, message: string, err: unknown) => any
}) {
  const { deps, bad, failed } = ctx
  const MAX_PLAN_SEEDS = 200 // shortcut: fixed cap bounds CPU per request, raise only with a faster runPlan
  // Never touches the matches database; the flag allows one run at a time.
  let planRunning = false
  const runPlan = deps.runPlan
  if (deps.devTools && runPlan) app.post('/api/dev/plan', async (req, reply) => {
    const parsed = PlanRequestSchema.safeParse(req.body)
    if (!parsed.success) return bad(reply, 400, 'BAD_REQUEST', parsed.error.message)
    if (parsed.data.seeds > MAX_PLAN_SEEDS) return bad(reply, 400, 'BAD_REQUEST', `seeds must be at most ${MAX_PLAN_SEEDS} on the dev plan route`)
    if (planRunning) return bad(reply, 429, 'PLAN_BUSY', 'A plan is already running')
    let content: Content
    try { content = deps.loadContent(parsed.data.contentVersion) } catch (e) { return failed(app, reply, 400, 'INVALID_CONTENT', 'Could not load content', e) }
    if (parsed.data.forceEventId !== undefined && !content.events?.some(event => event.id === parsed.data.forceEventId)) {
      return bad(reply, 400, 'UNKNOWN_EVENT', 'Unknown event')
    }
    planRunning = true
    try { return PlanResultSchema.parse(await runPlan(parsed.data, content)) } catch (e) { return failed(app, reply, 500, 'PLAN_FAILED', 'Could not run the plan', e) } finally { planRunning = false }
  })
}
