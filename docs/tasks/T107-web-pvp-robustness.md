# T107 — web PvP robustness from review R03 (drafts, stale responses, tab return)

Owner paths (touch nothing else): `apps/web/src/api/draft.ts`, `apps/web/src/api/useMatch.ts`, their tests in `apps/web/test/**`. Do NOT touch `App.tsx` (another worker edits it), screens, server, packages. No dependencies. Ponytail **full**.

## Read first
`docs/reviews/r03-pvp-server.md` findings **R03-03, R03-05, R03-06** (each has the failure scenario and the smallest fix); `apps/web/src/api/draft.ts`, `apps/web/src/api/useMatch.ts`, `apps/web/src/App.tsx` (read only: how Ready calls save then ready).

## Do exactly this
1. **R03-03:** keep the local session-storage draft after a successful save; delete it only when the round changes (a newer round number is seen) or when Ready is confirmed for that round (expose a small `markCommitted()` or similar from `useDraft` if App needs to call it — if App must call it, list that one-line call under Requests instead of editing App). On load, an existing local draft for the same match/company/round wins over an empty one, so a refresh between save and Ready can no longer overwrite the server draft with `[]`.
2. **R03-06:** `useMatch` drops responses older than the newest applied one: keep a request sequence number and the last applied `state.version` (same `matchId`); ignore a response whose sequence is older than the last applied response, or whose `version` is lower than the current state's; an error from an older request must not overwrite a newer success.
3. **R03-05:** on `visibilitychange` to visible and on window `focus`, refresh immediately and reset the backoff to 2 s (PvP and PvE). Remove listeners on unmount.

## Tests
- draft: save → simulated refresh (new hook instance) before Ready → the commands are still there; after the round changes, the old key is gone.
- useMatch: two overlapping requests resolved in reverse order → the newer state stays; a late error after a newer success does not set `error`; visibility→visible triggers one immediate refresh and resets backoff (fake timers, dispatch the event).

## Acceptance (run, paste summary lines)
- `npm test -w apps/web`
- `npm run typecheck -w apps/web`
Do not commit. Final report in the AGENTS.md shape.
