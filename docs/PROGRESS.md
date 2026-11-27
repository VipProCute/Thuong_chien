# PROGRESS — Thương Chiến Online

**Read this first in every new session.** It says where the project stands and what to do next. Update it after every merge.
Last update: 2026-11-27, session 1 (after T28, T29, T30, T31, T33, T40, T41, T42).

## Where we are
Milestone **M1** = GDD §12.3 "one real week on the web" + 12 weeks headless (scope: `docs/PLAN-M1.md`).
- Done and merged: contracts 0.2.0, engine (market, RNG, ledger, FEFO lots, round runner, validator, NPC, 0★ gating + price index), An Phú content + public content, server API (+ next week), web API client, UI design system + 7 mockups, `@tc/ui` components, app shell + error boundary, Blender map art, screens setup / ERP / HRMS / report, `.ts` import fix, headless harness + 12-week CLI (`node packages/test-harness/src/cli.ts --seed 1 --weeks 12` → OK).
- First real browser run (session 1): server + web start, a match is created, the setup screen with the Blender map works and starts week 1. Then two integration bugs showed up (deadline becomes null in PREPARE; the React app unmounts) → task T21.
- Harness finding: the scripted player loses ≈17M VND every week and every report has 0 alerts → T25 diagnosis.
- Economy diagnosis merged (`docs/reviews/economy-m1.md`): payroll 18M/week vs a ~10M/week gross-profit ceiling from outlet credit; 6/7 alert kinds missing; sales history reset weekly; rent/logistics never posted.
- First visual review done on the real app (setup, DMS, ERP, report; phone report): style matches the mockups; fixes T28–T31 running.
- Not done yet: the economy fixes, the visual fixes, HRMS visual check, full play-through, independent review.

## How work is done
- One task = one brief in `docs/tasks/Txx-*.md` = one branch `task/Txx-*` = one local PR (merge `--no-ff`, description in `docs/prs/`). Rules in `docs/WORKFLOW.md`. List PRs: `git log --first-parent --oneline main`.
- Coordinator (Claude Opus) writes briefs, reviews diffs, runs tests, merges. Workers code.
- Run a worker: `bash scripts/agents/run-worker.sh <model> docs/tasks/Txx.md logs/Txx.log` (Bash, in background). Stop one: `bash scripts/agents/stop-worker.sh docs/tasks/Txx.md` (kills the whole process tree — stopping only the wrapper leaves it running).
- Accept: read the diff, run its tests, write `docs/prs/Txx.md`, then `bash scripts/agents/accept-task.sh Txx-slug <paths…>`. The script never checks out a branch (workers edit the same tree); it builds the task commit and the `--no-ff` merge with git plumbing. Keep the index clean before running it.
- After a worker finishes, always run the app for real (server + web), not only the unit tests — session 1 had all tests green while the server could not start.
- Workers: GPT via the proxycli skill (`gpt-6.1-sol` hardest work, `gpt-6.1-terra` UI, `gpt-6-luna` small tasks). **Gemini is OFF** (2026-11-27): the paid account was banned, then all three accounts hit a ~7-day quota and the main one looks blocked; the user will appeal and use Gemini themselves later. `run-worker.sh` refuses `gemini-*` unless `TC_ALLOW_GEMINI=1` (only with the user’s OK). GPT weekly quota ≈50% left; when a GPT 5-hour window runs out, wait for it — do not ask to use the reset card.
- Ponytail: level **lite** for every UI/visual task, **full** for logic (rules live in `AGENTS.md`).
- Repo stays local; do not push to GitHub until the user says so.

## In flight (uncommitted in the working tree; check `git status` and `logs/<task>.log`)
| Task | Worker | State |
|---|---|---|
| T32 content balance (credit/terms, opening stock for every SKU) | claude-sonnet (GPT attempt stopped on quota) | running |
| T34 market flow: stale GT orders, empty offers, 7-day sales history (contracts 0.3.0) — touches `round.ts` | claude-sonnet | running |
| T37 harness scripted player orders sensibly | glm-4.7-flash | running |
| T43 server P0/P1 fixes from the review (commands validated on the LOCKED state ⇒ all dropped; create response leaks hidden demand; late drafts; error masking; bricked match on resolve error; /next round guard) | claude-sonnet | running |
| T45 Stepper hint spacing + vi-VN decimals, Card className/flush | claude-haiku | running |
GPT 5-hour window ran out at ~10:00 (reset ~3.5 h later). Gemini is off.

## Next steps (in order)
1. Review + merge T32, T34, T37, T43, T45.
   - Then T38: public content fields the setup screen shows as "—" (region traits, customer groups, warehouse, delivery conditions, category buying pattern and wholesale margin, fit/risk tags) — contracts + content + setup; after T32 (same content file).
   - Then T44: sim-core P1s from `docs/reviews/architecture-qa-m1.md` (cash reservation ignores open POs/payables/wages; unpaid wages and payables forgiven) — after T34 (same `round.ts`/`validate.ts`). Then the P2/P3 list of that review as small tasks.
2. Economy fixes from `docs/reviews/economy-m1.md`, **one at a time because they all touch `packages/sim-core/src/round.ts`** (start each after the previous merges):
   - T34 market flow: expire stale GT orders after 1–2 days, no offers for SKUs with no stock and no incoming PO, persist 7-day sales history across weeks (contracts change → bump to 0.3.0) (fix #2)
   - T35 market share per category × region instead of across all categories (fix #4)
   - T36 post weekly rent and logistics to the ledger (fix #5; only after T32 balance)
   - T37 harness scripted player: order in week 1 and for every SKU (`packages/test-harness/src/match.ts`)
   Re-run `node packages/test-harness/src/experiments/economy.ts` after each and record the 50-seed medians in the PR.
3. Week 1 should open with pending GT orders (GDD §12.3 step 2) — check after T34; may need a small content/setup task.
4. Play GDD §12.3 end to end in the browser, then the independent review pass (GDD §13.1 roles).
5. Optimise the map image (2.4 MB PNG → WebP).
6. `scripts/agents/run-worker.sh`: only edit it when no worker is running (bash re-reads the file while it runs); then wrap the body in a function and allow `npm run build*`.

## Decisions (keep unless the user changes them)
- Stack: npm workspaces, TypeScript run natively by Node 25, zod, vitest, Vite + React, Fastify, `node:sqlite` (PostgreSQL at beta).
- Design in HTML/CSS mockups, not Figma (Figma seat is view-only).
- M1 follows GDD §3 free features: generic price index only, wage change / per-SKU price / auto-replenishment shown locked.

## Known limits and open items
- Shelf retail price and dated sales history are not persisted across weeks (contract change requested in T03d).
- `EXPAND_OUTLETS` is rejected until outlet acquisition cost is in content.
- HUD stock-days KPI shows 0 until the report carries it.
- Several test titles start with "ERROR" (misread rule) — cosmetic.
- Open question to the user: move GPT workers from the proxy to the official Codex CLI login (ToS-safer, but the Codex sandbox blocks `node`, so the coordinator would run all tests).
