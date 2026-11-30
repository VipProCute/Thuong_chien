T100 Hide eventRules from public content (security review F09), contracts 0.9.1
Scope: packages/contracts/src/api.ts (PublicContentSchema), packages/content/src/public.ts, apps/web/src/screens/types.ts, tests, docs/contracts.md, contracts version 0.9.1
What: Public content no longer carries eventRules (first event week, gap range, warning accuracy), so players cannot infer hidden event timing; a response that carries it fails to parse. Seasons/calendar stay public.
Tests: contracts 241 passed (coordinator); content 11, server public-content 1, web 86 passed (worker); server suite 84/84 with the other in-flight work (coordinator).
Worker: gpt-6.1-terra · Reviewer: Claude Opus (coordinator)
