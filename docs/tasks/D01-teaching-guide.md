# D01 — classroom / research guide (doc only)

Owner paths (touch nothing else): new `docs/TEACHING.md`. Read-only everywhere else. No code.

## Why
The user wants the game to double as a teaching and research tool (`docs/PROGRESS.md` Decisions: "Research use is a goal"; PLAN-MARKET gates; GDD §4.10 calibration). Teachers and researchers need one short guide.

## Read first
`docs/PROGRESS.md`, `docs/PLAN-MARKET.md` (gates G1–G4 and what each proves), `docs/ENGINE-INTEGRATION.md` (swappable market models), `docs/model/logit-v2.md`, `docs/model/npc-utility-v1.md`, `docs/LOAD-TEST.md`, `docs/PLAN-PVP.md`, the experiment runner usage in `packages/test-harness/src/experiment-cli.ts` and `src/experiments/*.ts` (names only + what each measures), GDD §4.10 and §12.5 (grep the headings).

## Write (Vietnamese, plain, ≤ 250 lines; headings in Vietnamese)
1. **Dành cho giảng viên:** a 90-minute class plan with PvP (`?pvp=1`): room setup, 4–8 students per room, NPCs fill seats, what to discuss after weeks 1, 4, 8, 12 (price vs volume, stock-outs, credit, seasons/events, reading market news). What the teacher can show from the weekly report.
2. **Dành cho nhà nghiên cứu:** how to run paired-seed experiments (`npm run experiment -w packages/test-harness -- <name> --seeds N`), what each built-in experiment measures (price-response, g2-balance, g3-events, g4-information, npc-strength), where results and manifests land, how to swap a market model (ENGINE-INTEGRATION), and the rule "no claim about a real market without calibration" (GDD §4.10).
3. **Giới hạn hiện tại:** list honestly: G4 fails (news-reading player wins 24 %), NPC strength target not met, numbers are illustrative An Phú content, single-server SQLite until Postgres, login not live yet.
Cite file paths; do not invent features.

Final report in the AGENTS.md shape (Tests: none, doc only).
