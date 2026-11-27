T41 Independent architecture and QA/red-team review of M1
Scope: docs/reviews/architecture-qa-m1.md
What: Read-only review in two GDD 13.1 roles, 22 findings (P0 2, P1 6, P2 8, P3 6) with file:line, concrete case, smallest fix and the test that would catch it. P0: commands validated against the LOCKED state so every player and NPC command is dropped (confirmed with the real engine; server tests use a fake validator); POST /api/matches returns full content with hidden cohort demand.
Tests: reviewer probes with the real engine (read-only)
Limits: npc economics, outletReorderDay, UI screens beyond api/App, multi-process sqlite not checked
Worker: claude-sonnet (did not write the code) - Reviewer: coordinator verified both P0 in server/src/app.ts
