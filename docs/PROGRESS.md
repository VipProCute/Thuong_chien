# PROGRESS — Thương Chiến Online

**Read this first in every new session.** It says where the project stands and what to do next. Update it after every merge.
Last update: 2026-11-27, session 3 — **D3 step 1 done: gate G1 passes on `logit-v2`** — **default model for new matches is now `logit-v2`** (server; harness/plan simulator after T71). Session 3 works on branch `claude/game-market-engine-improvement-7db7dd` (worktree); fast-forward `main` to it when the session ends.
Also read before any market, content-balance or engine work: `docs/PLAN-MARKET.md` (order, gates G1–G4) and `docs/ENGINE-INTEGRATION.md` (how market models plug in).

## Where we are
Milestone **M1** = GDD §12.3 "one real week on the web" + 12 weeks headless (scope: `docs/PLAN-M1.md`). Against the GDD §12.4 five-day plan (M1 slice only — tech shop/vendors/20 categories are out of M1): **D1 and D2 gates passed**, D3 partly.
- Engine: contracts 0.4.0 (market seam fields, all optional); market is a swappable `MarketModel` (`logit-v1` registered, `makeResolveWeek(models)`, conformance suite in the harness); market (sell-out, 4 stock-out branches, reorder, 7-day sales history, stale GT orders expire), RNG, double-entry ledger, FEFO lots, round runner, validator with cash reservation (wages, due payables, open POs), carried wage/rent/logistics debt, rent + logistics posted, alerts (7 rules, max 3) + stock-out days, market share per category × region, 0★ feature gating + generic price index, NPCs (3 profiles, days-of-cover buying, same cash rule as the validator).
- Content: An Phú, 2 open regions, 4 categories × 3 SKUs, 12 GT outlets; rebalanced credit/terms/opening stock (`docs/seed-rationale.md`).
- Server: Fastify + `node:sqlite`, owner cookie, idempotent drafts/Ready/next-week, lazy deadline, PREPARE-deadline invariant, real-engine 12-week e2e test, independent-review P0s fixed (commands were dropped; hidden demand leaked). Binds 127.0.0.1.
- Web: design system + 7 mockups (`docs/design`), Blender map art, `@tc/ui`, app shell (phase chrome, shortcuts, error boundary), 5 screens (setup, DMS, ERP, HRMS, report) visually reviewed against the mockups.
- Tester tools: **experiment runner** `npm run experiment -w packages/test-harness -- price-response [--seeds N]` (paired seeds → `packages/test-harness/results/<name>/rows.csv` + `manifest.json`, ~110 s for 8 seeds × 14 arms); `node packages/test-harness/src/cli.ts --seed 1 --weeks 12`; `npm run sweep -w packages/test-harness` (1000 seeds); `node packages/test-harness/src/experiments/economy.ts` (3 policies × 50 seeds); **plan simulator** `npm run plan -w packages/test-harness -- --region industrial --category C07 --price 95 --cover 14 --seeds 50` (~35 s) and the web panel `http://localhost:5173/?tester=1` (dev only; the server runs plans in a worker thread since T67).
- Tests: ~630, all green at the end of session 1 (contracts 141, sim-core 370, harness 35, server 23, web 47, content 9, ui 5); typecheck clean; web build OK.
- Reviews: `docs/reviews/economy-m1.md`, `docs/reviews/architecture-qa-m1.md` (P0 fixed; most P1 fixed; P2/P3 open).

## Balance status (the main D3 problem)
Plan simulator, industrial · C07 · price 95% · cover 14 days · 50 seeds: median weekly profit about −10…−18M in every week, total 12-week profit median −148M, player share rises 43% → 79%, cost-leader NPC 57% → 21%. Rent (4.2M/week) + logistics (300đ/pack, assumed) + payroll 18M/week exceed the gross margin. Before rent/logistics and NPC competition the best policy was slightly positive. **No plan is profitable yet.**

## How work is done
- One task = one brief in `docs/tasks/Txx-*.md` = one branch `task/Txx-*` = one local PR (merge `--no-ff`, description in `docs/prs/`). Rules in `docs/WORKFLOW.md`. List PRs: `git log --first-parent --oneline main`.
- Coordinator (Claude Opus) writes briefs, reviews diffs, runs tests, merges. Workers code.
- Workers, in priority order: GPT via proxy (`bash scripts/agents/run-worker.sh <model> docs/tasks/Txx.md logs/Txx.log`, background): `gpt-6.1-sol` hard logic, `gpt-6.1-terra` UI, `gpt-6-luna` small; then Claude Sonnet/Haiku via the Agent tool (do use them — the user asked not to skimp); GLM only for one-shot questions (too slow in agent loops). **Gemini is OFF** until the user turns it back on (`run-worker.sh` refuses `gemini-*` unless `TC_ALLOW_GEMINI=1`). When GPT's 5-hour window is out, wait — never ask to use the reset card.
- Stop a worker: `bash scripts/agents/stop-worker.sh docs/tasks/Txx.md` (kills the process tree).
- Accept: read the diff, run **every** affected suite and only then merge, chaining with `&&` (`bash scripts/agents/accept-task.sh Txx-slug <paths…>`; it never checks out a branch). Do not let two workers edit the same file, docs included.
- After merging UI or server work, run the app for real (preview servers `design`, `server`, `web` in `.claude/launch.json`). When the browser pane is hidden screenshots are stale — read the DOM or ask the user to show the pane.
- Ponytail: level **lite** for UI/visual work, **full** for logic (`AGENTS.md`).
- Repo stays local; do not push to GitHub until the user says so.

## In flight
- T71 `resolveWeek` speed, results byte-identical (`gpt-6.1-sol`, `docs/tasks/T71-resolve-week-speed.md`): target ≤ 0.35 s per `logit-v2` match, 50 plan seeds < 20 s; restores the plan-test timeouts relaxed in T55.
- After T71 merges: switch the harness default (`matchConfig` with no model → `logit-v2`), keep the conformance golden for an explicit `logit-v1`, run the 1000-seed sweep on `logit-v2`.
- Worktree note: this worktree had no `node_modules`, so `@tc/*` resolved to the root checkout. Junctions in `node_modules/@tc/*` now point at the worktree packages; recreate them in any new worktree before trusting cross-package tests.

## Session 3 findings
- Second supply ceiling (PLAN-MARKET §1) = company warehouse 12,000 units; with ×5 warehouse the next limit is warehouse staff ≈ 14,000 packs/week (T52, 8 seeds). Base content arc elasticity 95→110 = +0.15, households ÷ 20 = −0.24: price still does nothing under `logit-v1`.
- **G1 passed (T56b)** on `logit-v2`, 8 paired seeds, base content + provisional market params: packs 67,274 / 62,955 / 59,033 / 51,804 at 95/100/105/110 %, arc elasticity −1.78; spare-stock variant −2.25. `logit-v1` on the same seeds: −0.01. Profit is still negative in every arm → G2.
- A match costs ~0.9 s (`logit-v1`) / ~1.1 s (`logit-v2`) since local supply (T55); T71 fixes it.
- G1 is judged where supply is not the binding limit (spare stock); on base content demand ≫ supply, so the price effect there only appears after the G2 rebalance (channel capacity ≥ 1.2 × demand).

## Next steps — D3 (in order)
Order and gates for steps 1–2 and 6 come from `docs/PLAN-MARKET.md` (lead's request, 2026-11-27). Why: on 8 paired seeds the price index (95–110%) did not change units sold, even with spare shelf stock, so content must not be tuned before the engine reacts to price. Tasks touching `sim-core/src/round.ts` run one at a time.
1. ~~**Make the market a swappable model, then make price matter**~~ — T52–T56 merged, **G1 passed** (T56b). Default switched (see Decisions).
2. **Rebalance on `logit-v2`** — first plan simulator speed (~~move `runPlan` off the server event loop~~ T67 done; profile `resolveWeek` ≈0.5 s/match, 50 seeds < 20 s, verify in the tester panel), then T57 content rebalance: payroll vs margin, rent, logistics rate (move it into content), credit, shelf and warehouse capacity vs demand, local supply size, NPC aggressiveness. **Gate G2.** Record before/after `npm run plan` outputs in `docs/seed-rationale.md`.
3. **T38 public content fields** shown as "—" on the setup screen (region traits, customer groups, warehouse, delivery conditions, category buying pattern + wholesale margin, fit/risk tags) — contracts + content + setup screen.
4. **Week 1 opens with pending GT orders** (GDD §12.3 step 2), so the DMS screen has something to decide in week 1.
5. **Play 12 weeks in the browser** end to end (setup → DMS alert → delivery limit → Ready → report → Tuần tiếp → … → FINISHED), desktop and phone; fix what breaks.
6. **Seasons and random demand events** — T58 contracts 0.5.0, T59 events module, T60 wiring, T61 An Phú calendar + first events (**gate G3**), T62 NPCs, T63 server projection, T64 web, T65 research pack (**gate G4**). Steps 3–5 finish M1 and do not wait for this; T38 shares the content file with T57 and T61, so never run them together.
7. Remaining review findings (`docs/reviews/architecture-qa-m1.md`: #9 ledger not persisted, #10 replay inputs not stored, #13 duplicated round orchestration, #14 shared outlet capacity first-come, #16 float in hashed path, #17 32-bit hash, #19 web draft retry key, #21 settled AR/AP rows kept + PO over capacity stuck). Done this session: #11 cookie Max-Age/Secure + match cap, #12 no internals in errors, #18 draft idempotency (T68); commands-dropped notice (T69).
8. Re-run the 1000-seed sweep after the rebalance; ~~map image WebP~~ (T70, 100 KB); stale market README/types comment fixed by T55/T56.

## Decisions (keep unless the user changes them)
- Stack: npm workspaces, TypeScript run natively by Node 25 (relative imports must name `.ts`/`.tsx`; a test guards it), zod, vitest, Vite + React, Fastify, `node:sqlite` (PostgreSQL at beta).
- Design in HTML/CSS mockups, not Figma (Figma seat is view-only); Blender for map art.
- M1 follows GDD §3 free features: generic price index only; per-SKU price, wage change, auto-replenishment shown locked.

- Market behaviour (buyer choice, outlet ordering) is a swappable `MarketModel` behind one seam; seasons and events are content data applied by the runner, so they work with any model. **Default model is `logit-v2` since 2026-11-27 (user's OK after G1 passed, T56b: elasticity −1.78 on 8 paired seeds).** New server matches write `marketModel: 'logit-v2'`; saves without the field replay on `logit-v1`. Models are TypeScript added by reviewed PR (no runtime loading, no Python bridge).
- A gate in `docs/PLAN-MARKET.md` is not worked on while an earlier gate is red; balance (G2) is always judged with events off.
- Research use is a goal: results come from the experiment runner with paired seeds and a manifest; no claim about a real market without calibration (GDD §4.10).

## Known limits and open items
- Price does not affect units sold yet (see `docs/PLAN-MARKET.md` §1); market share excludes local supply, so one seller alone shows 100%.
- `EXPAND_OUTLETS` is rejected until outlet acquisition cost is in content.
- HUD stock-days KPI shows 0 until the report carries it.
- Wage/rent/logistics debt is stored as payables with `supplierId` 'wages' / 'rent' / 'logistics'.
- Plan simulator checks invariants on the first 3 seeds only.
- Several test titles start with "ERROR" (misread rule) — cosmetic.
- Workers may now run `npm run experiment|sweep|plan` (allow-list in `run-worker.sh`).
- Open question to the user: move GPT workers from the proxy to the official Codex CLI login (ToS-safer, but the Codex sandbox blocks `node`).
