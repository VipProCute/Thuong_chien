# PROGRESS — Thương Chiến Online

**Read this first in every new session.** It says where the project stands and what to do next. Update it after every merge.
Last update: 2026-11-28 morning, end of session 4 (overnight run). **PLAN-MARKET Days 1–4 are done. Gates G1, G2 and G3 pass. New server matches play with seasons and events and with the annealed `utility-v1` NPCs.** Session 4 worked on branch `claude/game-market-engine-improvement-7db7dd`; `main` was fast-forwarded to it at the end of the session (not pushed).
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
Nothing is running.
- Parked, not merged: branch **`task/T82-week1-pending-orders`** (commit `be0ea2d`), GDD §12.3 step 2: day-1 GT orders for every company.
  - The sweep passes and all 34 new tests pass.
  - With orders of 3 shelf-days, G2 max margin rises to 25.40 %. With 1 day (the parked version), margin is 24.96 % but residential C06's optimum moves to 110 % (20 seeds).
  - Before merging: nudge residential C06 (e.g. local supply price 87 % → 90 %), re-run G2 (50 seeds) and G1, regenerate golden hashes, and update the two old "no trade without reorders" tests (sim-core local-supply projection, harness `injected-model`).

## Next steps (in order)
1. **User acceptance of PvE this week.** Play a 12-week match in the browser (events on, `utility-v1` NPCs). Note what feels wrong.
2. **Merge T82** (week-1 pending orders) as described above.
3. **NPC strength, round 2** (`docs/model/npc-utility-v1.md`, "Frozen θ"):
   - tune on 20–30 seeds with more iterations (the 10-seed θ overfits: energy 0.032 → 0.158 on 50 seeds);
   - setup noise for the coverage builder, so the three NPCs do not crowd residential C07;
   - let NPCs read the public `regionFit` labels;
   - then un-skip the strength gate.
4. **Seat crowding / empty seats.** Since T81 NPCs pick their own seat, the player's seat may have no rival. The report lists rivals in other seats with 0 % share. Decide with the user: either one NPC per seat, or show rival shares only for the same seat.
5. **T65 research pack → G4**, and T66 (move the remaining per-category constants, e.g. the outlet-markup fallback table in `reorder.ts`, into content).
6. Review findings still open (`docs/reviews/architecture-qa-m1.md`): #14 shared outlet capacity is first-come by company order; #16 float `exp/log` in the hashed path; #17 32-bit hash; #21 settled AR/AP rows kept and a PO over capacity stuck. #9, #10, #11, #12, #13, #18 and #19 are done.
7. **PvP** (S6) after acceptance: N humans + (8 − N) NPCs (see Decisions).
8. **Go-live blockers** (target early January 2027; 2026-12-15 to 12-31 is testing only):
   - auth (today it is a single owner cookie);
   - deploy on **Render** (Singapore): static site + web service + PostgreSQL. Pin Node 25 via `NODE_VERSION`/`engines`, and serve web and API on one domain so the owner cookie works;
   - SQLite → PostgreSQL;
   - security review and load test;
   - rights to the eight real vendor names (GDD §12.4);
   - playtest with new players.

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
