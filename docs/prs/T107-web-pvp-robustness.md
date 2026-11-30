T107 Web PvP robustness from review R03 (drafts, stale responses, tab return)
Scope: apps/web/src/api/{draft,useMatch}.ts, apps/web/src/App.tsx (one markCommitted call), apps/web/test/{draft-hook,useMatch,pvp-match}.test.ts(x)
What: R03-03 the local draft survives a successful save and is cleared only when Ready is confirmed (markCommitted, wired by the coordinator after ready()) or a newer round appears, so a refresh between save and Ready cannot overwrite the server draft with []. R03-06 useMatch ignores responses older than the newest applied one (request sequence + version) and late errors after a newer success. R03-05 tab visible / window focus refreshes at once and resets backoff to 2 s.
Tests: web 17 files, 118 passed; typecheck clean (coordinator; added markCommitted to the pvp-match draft mock).
Limits: returning to a tab cannot undo an NPC takeover that already happened while it was in the background (lease policy, R03-05).
Worker: gpt-6.1-terra · Reviewer: Claude Opus (coordinator)
