T13s Screen seam: ScreenProps between app shell and screens
Scope: apps/web/src/screens/types.ts, docs/tasks/T08,T09,T13,T19 briefs
What: Coordinator-owned types so the shell and each screen can be built in parallel: PublicContent (Content without hidden cohort demand), Route, DraftApi, ScreenProps (owner view, content, draft, latest report, focused cluster, navigate).
Tests: npm run typecheck -w apps/web -> clean
Limits: none
Worker: coordinator (Opus) - Reviewer: coordinator
