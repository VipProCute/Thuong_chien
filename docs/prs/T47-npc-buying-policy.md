T47 NPCs buy by days of cover, so they actually compete
Scope: packages/sim-core/src/npc/index.ts, packages/sim-core/test/npc/npc.test.ts
What: The stock-threshold PO rule (reorder below 25-100 packs, lots of 60-150) is replaced by days of cover per SKU of the NPC's category: cost leader 13, coverage builder 10, digital optimizer 7 days of its own recent sales and open GT orders (week 1: opening stock, floor outletCount x 10 packs), rounded to MOQ, capped by availableCash and warehouse space. Reads only own and public data.
Tests: npx vitest run packages/sim-core -> 367 passed; harness 30 passed; server 17 passed; typecheck clean (coordinator run). Seed 1 industrial noodles: player vs cost leader 4935/5064 bps in week 4, 6369/3630 in week 12; 50-seed median player share 5603 bps (was ~9650)
Limits: GDD 12.5 B-1 (no profile wins > 40% of 4-seat matches) not measured yet; NPC delivery limits unchanged
Worker: claude-sonnet - Reviewer: coordinator
