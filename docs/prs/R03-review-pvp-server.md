R03 Review of the merged PvP server rounds and web driver
Scope: docs/reviews/r03-pvp-server.md
What: 9 findings: SETUP can stall after a disconnected blocker (R03-01), gameplay actions do not renew the lease (R03-02), a refresh between save and Ready can erase the draft (R03-03), REPORT waits after its last blocker disconnects (R03-04), background-tab throttling causes NPC takeover (R03-05), stale responses can roll the UI back (R03-06), Ready idempotency history is round-scoped (R03-07), reconnect does not restore the own pending setup pick (R03-08), finished room links (R03-09); plus an R01 status table. No path to double resolution or cross-seat report leaks found.
Tests: none, review only.
Follow-ups: T107 (web: R03-03/05/06); server items after T106a (shared app.ts).
Worker: gpt-6.1-terra · Reviewer: Claude Opus (coordinator)
