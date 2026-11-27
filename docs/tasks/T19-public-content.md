# T19 — public content for the client (owner: `packages/content/src/public.ts` + test, `server/src/app.ts` one route + test, `apps/web/src/api/client.ts` one function + test)

Read `AGENTS.md` (Ponytail **full**), `apps/web/src/screens/types.ts` (`PublicContent = Omit<Content, 'cohorts'>`), GDD §10.1 line 818 (no oracle on hidden demand).

## Do exactly this
1. `packages/content/src/public.ts`: `publicContent(content): PublicContent` — drops `cohorts` (hidden demand), keeps everything else. Export from `packages/content/src/index.ts`. Test: result has no `cohorts` key and no number from any cohort appears in `JSON.stringify(result)` for the An Phú scenario.
2. Server: `GET /api/matches/:id/content` — same ownership check as the other routes, returns `publicContent(loadContent(match contentVersion))`, `Cache-Control: private, max-age=3600`. Test: owner gets it without cohorts; another owner gets 404.
3. Web client: `getContent(matchId): Promise<PublicContent>` in `apps/web/src/api/client.ts` (parse with `ContentSchema.omit({ cohorts: true })` — if `superRefine` blocks `.omit`, validate the inner object shape and document why in one line). Test with mocked fetch.

Run `npm test -w packages/content`, `npm test -w server`, `npx vitest run apps/web/test`, `npm run typecheck`.
