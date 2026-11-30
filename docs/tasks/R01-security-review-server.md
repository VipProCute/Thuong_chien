# R01 — independent security + correctness review of the server (read-only)

Owner paths: create `docs/reviews/security-server-pvp.md` only. Read-only everywhere else; do not edit code.

## Scope
`server/src/app.ts`, `server/src/rooms.ts`, `server/src/plan-worker.ts`, `server/src/main.ts`, the 0.9.0 room schemas in `packages/contracts/src/api.ts`, `docs/PLAN-PVP.md`, GDD §10.5 (grep "10.5" in `docs/Thuong_Chien_Online_GDD_TDD_v1.3_Final.md`). The PvP lobby code (`rooms`, `/api/rooms*`) is fresh and not merged yet — review it as it is in the working tree.

## Look for (each finding: severity high/medium/low, file:line, concrete failure scenario, smallest fix)
- IDOR / cross-match or cross-seat data leaks in every route (state, content, draft, ready, next, report, rooms); response shapes that could carry rival private data.
- Cookie handling: flags, fixation (join sets a cookie before validation), CSRF exposure of POST routes with SameSite=Lax, missing Origin checks.
- Transactions: every `BEGIN IMMEDIATE` path rolls back on every early return and throw; races on join seat numbering (`player_${seats.length + 1}` after a leave?), duplicate start, Ready vs deadline.
- Input validation at every boundary (zod), error messages leaking internals, logging of secrets (invite codes, cookies).
- Abuse: invite brute force (the in-memory join limiter: per owner only — an attacker can rotate cookies), match/room creation flooding, plan route CPU.
- Determinism/fairness: anything that lets a client influence seed, NPC decisions, or see future events.
End with a ranked top-5 "fix before PvP testing" list.

Final report in the AGENTS.md shape (Tests: none, review only).
