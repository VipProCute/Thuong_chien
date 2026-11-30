# T86 — PvP plan draft (S6): design document only, no code

Owner paths (touch nothing else): create `docs/PLAN-PVP.md`. Read-only everywhere else. No code, no tests, no dependencies.

## Goal
Write the implementation plan for PvP mode = **N humans + (8 − N) NPCs filling the empty seats; a disconnected human is played by an NPC until they reconnect** (user decision, see `docs/PROGRESS.md` "Decisions"). Target: build this week (2026-11-30 → 12-14); 12-15 → 12-31 is testing only. The plan must be small tasks a worker can do in ≤ 400 lines each.

## Read first (only these)
- `docs/PROGRESS.md` (all; especially Decisions → PvP bullet and "Next steps" 4, 7, 8)
- `AGENTS.md`, `docs/WORKFLOW.md`
- GDD `docs/Thuong_Chien_Online_GDD_TDD_v1.3_Final.md`: §1.3 (modes), §2 and §2.1 (round, phases, 30 s rule), §7.5 (attack cards from week 8 — note only, attack cards are LATER unless already in M1), §10.1–10.3 (architecture, data model, minimal API), §10.5 (app security). Use `grep -n` to find them; do not read the whole GDD.
- `server/src/app.ts` (routes, owner cookie, how `companies[0]` is treated as the only human, idempotency, match cap), `server/src/main.ts`
- `packages/contracts/src/` (match config, state, owner projection, commands) — list file names first, read the ones the server uses.
- `packages/sim-core/src/round.ts` or wherever `runRound` / `setupPicks` live (grep), `packages/sim-core/src/npc/` (how NPCs pick a seat and decide commands)
- `apps/web/src/api/` (how the web client creates a match and polls/sends drafts)

## What the plan must contain (keep it under ~250 lines, English, plain sentences)
1. **Current state**: what in server/contracts/web assumes one human today (cite file:line).
2. **Target flow**: create room → invite code / join → seat pick at SETUP (each human picks region×category; NPCs fill the rest with the existing `setupPicks`) → each round: humans submit drafts, **Ready barrier** (all connected humans Ready, or the phase deadline, 30 s rule from GDD §2.1) → resolve → next week. Disconnect: the seat's commands come from its NPC model until the human returns.
3. **Contracts changes** (exact new optional fields / schemas, version bump to 0.9.0, keep old saves replaying): e.g. per-company `ownerId`/`controller: 'HUMAN'|'NPC'`, room/lobby schema, ready state. Mark each as optional for replay.
4. **Server changes**: one owner per seat (cookie → account → company), lobby endpoints, Ready barrier and deadline using the injected `now()` (no timers inside sim-core), reconnect, `competitors` max 7, fairness: every client only gets its own owner projection.
5. **Transport**: keep HTTP polling unless there is a strong reason; if you propose SSE/WebSocket, say why and what Fastify built-in offers (no new dependency without asking).
6. **Web changes**: lobby screen, waiting-for-others state on Ready, who is Ready (names only, no rival data).
7. **Fairness/security rules**: no rival private data in any response; idempotent Ready; deadline enforced server-side; rate limits that already exist.
8. **Task list**: T87… each with owner paths, what, acceptance tests, suggested worker (`gpt-6.1-sol` logic, `gpt-6.1-terra` UI, `gpt-6-luna` small), and dependencies; mark which can run in parallel (no shared files).
9. **Open questions for the user** (max 5), each with a recommended default.
10. **Out of scope** for this PvP slice (attack cards, chat, matchmaking, ranking, auth beyond the current cookie — auth is a separate go-live task).

## Acceptance
`docs/PLAN-PVP.md` exists, follows the sections above, cites real file paths, and proposes no dependency. Final report in the AGENTS.md shape (Tests: "none, doc only").
