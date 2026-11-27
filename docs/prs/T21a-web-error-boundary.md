T21a Error boundary around screens, refresh at deadline
Scope: apps/web/src/App.tsx, apps/web/src/api/useMatch.ts, packages/ui/src/composites/data/States.tsx
What: A render error inside a screen shows ErrorState "Tai lai" and logs it; HUD and timer stay alive. useMatch re-reads state once when the PREPARE countdown hits 0 so the lazy finalize runs. ErrorState gains an optional retryLabel.
Tests: npx vitest run apps/web/test -> green except T15 (in progress); build ok (coordinator run)
Limits: the worker's server change that invented a 30 s deadline when it found null was rejected (symptom fix); root cause goes to T24 together with the e2e test it wrote
Worker: gpt-6-luna - Reviewer: coordinator
