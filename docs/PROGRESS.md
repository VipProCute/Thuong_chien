# PROGRESS — Thương Chiến Online

**Read this first in every new session.** It says where the project stands and what to do next. Update it after every merge.
Last update: 2026-11-30 midday, session 5 (worktree branch `claude/continue-project-653b14`, not yet fast-forwarded to `main`). **PvP slice mostly built:** contracts 0.9.2, lobby, per-seat setup/drafts/Ready barrier/private reports/report acks on the server, lobby + waiting UI on the web. T82 (week-1 orders) is still in flight. G4 measured: FAIL (G4.1 24 %).
Also read before any market, content-balance or engine work: `docs/PLAN-MARKET.md` (status table, gates G1–G4) and `docs/ENGINE-INTEGRATION.md` (how market models plug in). For NPCs: `docs/model/npc-utility-v1.md`.

## Where we are
Milestone **M1** = GDD §12.3 "one real week on the web" + 12 weeks headless, plus the market slice "M1.5" from `docs/PLAN-MARKET.md`. The PvE bot mode is playable end to end in the browser. It is not yet ready to deploy: see "Go-live blockers".

**Engine** (contracts **0.8.0**; every field added since 0.3 is optional, so old saves replay):
- Market is a swappable `MarketModel`. The default is `logit-v2`: anchored price weights, a no-buy option, local supply, and memory across weeks.
- Content sets the outlet markup and a per-category consumer β (T77).
- Seasons and seeded random demand events (T59/T60): a pure schedule, never stored; demand, budget and sensitivity modifiers on both models; supply effects (PO cost and lead time, delivery capacity, logistics); market news in the report and a `MARKET_EVENT` alert.
- One `runRound`/`setupPicks` is shared by the server and the harness (T81), so server and harness hashes are identical.
- NPC models `rules-v1` and `utility-v1`, both reading public news (T62). Ledger and replay inputs are persisted (T73).

**Content (An Phú):**
- Rebalanced for G2 (T57, T78).
- Public calendar plus 8 hidden events with Vietnamese news (T61).
- Public region and category facts for SETUP (T38b).
- Every number is in `docs/seed-rationale.md`.

**Server:**
- Fastify + `node:sqlite`.
- New matches write `marketModel: 'logit-v2'`, `npcModel: 'utility-v1'`, `events: 'on'` and a seeded `startWeekOfYear`.
- The owner projection carries `marketNews` (≤ 8 items, never a future event).
- Hardened in T68: fixed error messages, cookie Max-Age, match cap, idempotency.

**Web:**
- 5 screens.
- SETUP shows the map, the season strip (12 weeks, one row per season name) and every public region and category fact. No "—" is left on An Phú.
- DMS has the "Tin thị trường" panel; the report has "Tin thị trường tuần tới" and the 12-week match summary.
- The tester panel can turn events on and off, set the start week and force an event.

**Tester tools** (paired seeds; results in `packages/test-harness/results/<name>/`):
- `npm run experiment -w packages/test-harness -- <price-response | g2-balance | g3-events | npc-strength> [--seeds N]`
- `npm run tune-npc -w packages/test-harness -- --iterations N` (simulated annealing for NPC parameters)
- `npm run plan …`, `npm run sweep …`
- web `?tester=1`

**Tests** at the end of session 4 (final run, stopped before the sweep when the user shut down): contracts 236, content 10, server 47, web 63 all pass; **sim-core 2 failed / 574 passed and harness 4 failed / 263 passed / 21 skipped — not yet investigated.** These are probably timing tests (the run shared the CPU) or golden hashes. First job of the next session: re-run each failing suite alone and fix it.

## Gates (PLAN-MARKET)
| Gate | Status | Numbers |
|---|---|---|
| G1 price response | PASS | v2-base packs fall at every step 95→110 %, elasticity −2.85 (8 seeds) |
| G2 balance | PASS 6/6 (50 seeds) | capacity ≥ 1.87×, fill 63–89 %, positive weekly profit W6–12 in all 8 seats, max margin 24.98 %, profit-max price 100/105 everywhere; industrial C07 plan 100/14: 12-week median +184M (was −128M) |
| G3 demand drivers | PASS 6/6 (50 seeds) | every demand-side event moves sell-out the stated way on ≥ 90 % of firing seeds; with events on, all 8 seats stay profitable W6–12 |
| G4 information has value | not started | T65 |
| NPC strength (PO: "harder") | **not met** | sensible player wins 72 % (target 20–40 %), best plan 77 % (≤ 60 %), NPC profiles 10 / 4 / 13 % (15–40 % each); untuned it was 96 % and 2 / 3 / 0 % |

## How work is done
- One task = one brief in `docs/tasks/Txx-*.md` = one branch `task/Txx-*` = one local PR (merge `--no-ff`, description in `docs/prs/`). Rules in `docs/WORKFLOW.md`. List PRs: `git log --first-parent --oneline main`.
- Coordinator (Claude Opus) writes briefs, reviews diffs, runs tests and gate experiments, merges. Workers code.
- Workers, in priority order:
  - GPT via proxy (`bash scripts/agents/run-worker.sh <model> docs/tasks/Txx.md logs/Txx.log`, in the background): `gpt-6.1-sol` for hard logic, `gpt-6.1-terra` for UI, `gpt-6-luna` for small tasks;
  - then Claude Sonnet/Haiku.
  - **Gemini is OFF.** When GPT's window is out (429 "reset after …"), wait; never ask to use the reset card. sol and terra share one limit. When relaunching a stopped task, append a "Resume note" to its brief so the worker continues from the partial diff.
- Accept: read the diff and run every affected suite before merging. Use `bash scripts/agents/accept-task.sh Txx-slug <paths…>`; it never checks out a branch.
- **Before accepting, check shared files** (`sim-core/src/index.ts`, `server/src/app.ts`, `match.ts`) for another running worker's hunks. T59 once picked up T81's export line and had to be redone.
- Golden hashes change whenever content or engine behaviour changes. The coordinator regenerates them at merge: a temporary script in `packages/test-harness` prints `runMatch({seed, weeks: 12, content, model}).stateHashes` for seeds 1–3 × `logit-v2`/`logit-v1`; paste the values into `test/conformance.test.ts` (`goldenV2`, `goldenHashes`) and `sim-core/test/perf.test.ts`. To prove an engine change keeps hashes, run the same script against `git show HEAD:packages/content/src/an-phu-m1.ts`.
- Workers may run `npm test|typecheck|build|experiment|sweep|plan|tune-npc`, `npx vitest`, `node packages/*` (allow-list in `run-worker.sh`).
- After merging UI or server work, run the app for real (preview servers `server`, `web`, `design` in `.claude/launch.json`).
- Ponytail: level **lite** for UI/visual work, **full** for logic (`AGENTS.md`).
- Repo stays local; do not push to GitHub until the user says so.
- Worktree note: a fresh worktree has no `node_modules`; create junctions `node_modules/@tc/*` → the worktree packages before trusting cross-package tests (PowerShell `New-Item -ItemType Junction`).

## In flight
- **T82** week-1 pending GT orders (gpt-6.1-sol, resume note 2 in its brief: chilled-storage and shared-credit bugs from review R02, then G1/G2 and golden regeneration). Its files are uncommitted in the worktree: `setup.ts`, `reorder.ts`, `an-phu-m1.ts`, `seed-rationale.md`, `local-supply.test.ts`, `perf.test.ts` (also the 2.5 s perf budget), `conformance.test.ts`, both `opening-orders.test.ts`.
- **T96c** PvP waiting/ack UI wired into the match app (sol). **T97** PvP end-to-end server test (terra). **T102** NPC strength re-measure after T87 (luna, data only).

## Next steps (in order)
1. **User acceptance of PvE** (still open): play a 12-week match in the browser. Then a **two-browser PvP smoke**: `?pvp=1` in two browser profiles.
2. Finish and merge **T82** (week-1 orders), regenerate goldens, re-run G1/G2/G3, then re-run G4 and NPC strength on the final content.
3. **G4 fails** (reads-news wins 24 %, target 55–70 %): decide with the user whether to make warnings stronger/more reliable in content or build a better news-reading player; do not tune before G2 is green again.
4. **NPC strength round 2** (`docs/model/npc-utility-v1.md`) using T102's numbers.
5. PvP remaining: T95-style polish of SETUP in PvP (hide rival picks, waiting state), R01 items still open (F07 re-check, F09 done, trustProxy at deploy), PvP load test with rounds.
6. Review findings still open (`docs/reviews/architecture-qa-m1.md`): #14, #16, #17, #21.
7. **Go-live blockers:** auth; PostgreSQL (needs a `pg` dependency — ask the user); Render deploy (blueprint ready: `render.yaml`, `docs/DEPLOY.md`; repo must be on GitHub first); security review of the final PvP; load test on the deployed instance; vendor-name rights; playtest.

## Session 5 results (2026-11-30)
- **Merged** (local PRs): T86 PvP plan; T88 PvP contracts 0.9.0; T98 Render blueprint; T95 lobby screen; T96a PvP waiting components; T94 web room API; T99 PvE load test (20×3, 0 errors); R01 server security review; R02 sim-core diff review; T96b lobby wiring; T92a Ready-barrier policy; T100 hide `eventRules` (0.9.1); T87 NPC seat spreading; T99b PvP lobby load (10 rooms × 8, 0 errors); T91 PvP lobby server + `/api/health`; T101/T103 server hardening (per-IP limits, Origin check, error envelope, `__Host-owner`, dev tools opt-in, plan deadline); T89 per-seat picks/commands + NPC takeover; T90 per-company reports (parity with HEAD proven); T104 stock days in the report/HUD (0.9.2); T93a PvP server rounds; T93b report acks; T65 G4 experiment (FAIL G4.1, PASS G4.2).
- User decisions: NPCs spread over seats; burn GPT's weekly limit until 2026-12-01 (reset card).
- Dev tools: the plan route now needs `TC_DEV_TOOLS=1` or `--dev-tools` (the local `npm run dev -w server` passes it).

## Session 4 results (2026-11-27 night → 11-28 morning)
- **Merged** (local PRs, in order): T73 ledger + replay inputs; T74 harness default v2; T75 logistics rate in content; T00q LF line endings; T76 play-through UI fixes; T77 outlet markup + per-category β (0.5.0); T79 NPC `utility-v1` + `companyHistory` (0.6.0); T57 rebalance (G2 5/6); T58 seasons/events contracts (0.7.0); T64 web news + season strip; T59 events module (+ public `demandDirection`); T81 shared `runRound` (server NPCs pick their own seat); T63 server news projection; T80 NPC strength experiment + annealing tuner; T62 NPCs read news; T60 events wired into the runner; T38a public region/category facts (0.8.0); T78 G2 passes 6/6; T61 calendar + events, G3 passes; T83 events on for new server matches; T38b An Phú public profile; T80b frozen NPC θ; T84 server NPCs default to `utility-v1`; T85 setup map/season-strip layout fix.
- GPT hit its usage limit twice (around 23:59 and 04:00); T59, T78 and T61 were relaunched or finished by the coordinator.
- Seen in the browser at 1280 px: setup facts and fit labels, season strip (3 rows), DMS news panel, report news section.

## Decisions (keep unless the user changes them)
- Stack: npm workspaces, TypeScript run natively by Node 25 (relative imports must name `.ts`/`.tsx`; a test guards it), zod, vitest, Vite + React, Fastify, `node:sqlite` (PostgreSQL before go-live).
- Design in HTML/CSS mockups, not Figma (Figma seat is view-only); Blender for map art.
- M1 follows GDD §3 free features: generic price index only; per-SKU price, wage change, auto-replenishment shown locked.
- Market behaviour (buyer choice, outlet ordering) is a swappable `MarketModel` behind one seam. Seasons and events are content data applied by the runner, so they work with any model.
  - **Default market model is `logit-v2`** (user's OK after G1, 2026-11-27).
  - **Events are on for new server matches since G3 passed** (2026-11-28).
  - **New server matches use `utility-v1` NPCs** (2026-11-28; the PO asked for harder NPCs; revert T84 to go back).
  - Saves without these config fields replay on `logit-v1` / `rules-v1` / events off. The harness keeps events off and `rules-v1` by default, because G2 is judged that way.
  - Models are TypeScript added by reviewed PR (no runtime loading, no Python bridge).
- A gate in `docs/PLAN-MARKET.md` is not worked on while an earlier gate is red; balance (G2) is always judged with events off.
- NPC strength targets (PO, 2026-11-27, "harder"): sensible player wins 20–40 %, best plan ≤ 60 %, each NPC profile 15–40 %, NPC bankruptcy ≤ 2 %. NPCs see only what a player sees (fairness test in sim-core).
- **Seat crowding (user, 2026-11-30): NPCs prefer seats with fewer companies**, so a seat with a human gets a rival when possible (T87, `utility-v1` only; `rules-v1` picks stay fixed).
- **Go-live storage and login (user, 2026-11-30):** PostgreSQL via the `pg` driver (no ORM; installed as `pg@8.23.1` + `@types/pg@8.23.1` in `server`), and **email magic-link login** (an email-sending service account is needed at deploy).
- **G4 fix direction (user, 2026-11-30): a smarter news-reading player** in the experiment; content (event strength, warning accuracy) is not tuned for G4.
- **PvP (S6, LATER) = N humans + (8 − N) NPCs filling the empty seats; a disconnected human is played by an NPC until they reconnect** (user, 2026-11-27).
  - NPCs keep the same-information rule, so a filled seat is fair.
  - Needed then: one owner per seat (the server now treats `companies[0]` as the only human), a Ready barrier (all humans or the 30 s deadline), `competitors` max 7, lobby and reconnect, and anti-teaming for attack cards.
- **Timeline** (user, 2026-11-27): PvE done this weekend → acceptance + PvP from 2026-11-30 → testing only 2026-12-15 to 12-31 → go live early January 2027. Deploy target: Render (Singapore).
- Research use is a goal: results come from the experiment runner with paired seeds and a manifest; no claim about a real market without calibration (GDD §4.10).

## Known limits and open items
- The SETUP "Đối thủ NPC" card shows 0 rivals: public signals exist only after week 1.
- `EXPAND_OUTLETS` is rejected until outlet acquisition cost is in content.
- HUD stock-days KPI shows 0 until the report carries it.
- G2 max margin has only 0.02 pp headroom (24.98 % vs 25 %). Stronger NPCs or week-1 orders push it over, so revisit the cap together with NPC round 2.
- The pay-week seasons are written as 26 one-week windows in content (no "every N weeks" rule in the schema).
- Wage/rent/logistics debt is stored as payables with `supplierId` 'wages' / 'rent' / 'logistics'.
- Plan simulator checks invariants on the first 3 seeds only.
- Long suites (harness plan-speed, sim-core perf) fail on time when another heavy job shares the CPU; re-run them alone before judging.
- Several test titles start with "ERROR" (misread rule) — cosmetic.
- Open question to the user: move GPT workers from the proxy to the official Codex CLI login (ToS-safer, but the Codex sandbox blocks `node`).
