T19 Public content for the client, without hidden demand
Scope: packages/content/src/public.ts + index export + test, server GET /api/matches/:id/content + test, apps/web getContent + test
What: publicContent() drops cohorts (hidden demand, GDD 10.1 no oracle); the owner-checked route returns it with Cache-Control private, max-age=3600; the web client parses it against the content schema without cohorts.
Tests: npm test -w packages/content -> 8 passed; npm test -w server -> 5 passed; npx vitest run apps/web/test -> 9 passed (coordinator run)
Limits: the "no cohort number leaks" test skips cohort values that legitimately equal public values
Worker: gpt-6-luna - Reviewer: coordinator
