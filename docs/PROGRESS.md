# PROGRESS — Thương Chiến Online

**Read this first in every new session.** It says where the project stands and what to do next. Update it after every merge.
Last update: 2026-11-27, session 1 (after merging T08, T14, T16, T18, T21a).

## Where we are
Milestone **M1** = GDD §12.3 "one real week on the web" + 12 weeks headless (scope: `docs/PLAN-M1.md`).
- Done and merged: contracts 0.2.0, engine (market, RNG, ledger, FEFO lots, round runner, validator, NPC, 0★ gating + price index), An Phú content + public content, server API (+ next week), web API client, UI design system + 7 mockups, `@tc/ui` components, app shell + error boundary, Blender map art, screens setup / ERP / HRMS / report, `.ts` import fix, headless harness + 12-week CLI (`node packages/test-harness/src/cli.ts --seed 1 --weeks 12` → OK).
- First real browser run (session 1): server + web start, a match is created, the setup screen with the Blender map works and starts week 1. Then two integration bugs showed up (deadline becomes null in PREPARE; the React app unmounts) → task T21.
- Harness finding: the scripted player loses ≈17M VND every week and every report has 0 alerts → T25 diagnosis.
- Not done yet: DMS screen (T15), the deadline + report-money bugs (T24), economy fixes (after T25), full play-through, visual review of every screen, independent review.

## How work is done
- One task = one brief in `docs/tasks/Txx-*.md` = one branch `task/Txx-*` = one local PR (merge `--no-ff`, description in `docs/prs/`). Rules in `docs/WORKFLOW.md`. List PRs: `git log --first-parent --oneline main`.
- Coordinator (Claude Opus) writes briefs, reviews diffs, runs tests, merges. Workers code.
- Run a worker: `bash scripts/agents/run-worker.sh <model> docs/tasks/Txx.md logs/Txx.log` (Bash, in background). Stop one: `bash scripts/agents/stop-worker.sh docs/tasks/Txx.md` (kills the whole process tree — stopping only the wrapper leaves it running).
- Accept: read the diff, run its tests, write `docs/prs/Txx.md`, then `bash scripts/agents/accept-task.sh Txx-slug <paths…>`. The script never checks out a branch (workers edit the same tree); it builds the task commit and the `--no-ff` merge with git plumbing. Keep the index clean before running it.
- After a worker finishes, always run the app for real (server + web), not only the unit tests — session 1 had all tests green while the server could not start.
- Workers: GPT via the proxycli skill (`gpt-6.1-sol` hardest work, `gpt-6.1-terra` UI, `gpt-6-luna` small tasks). Gemini via proxy: paid Pro account banned 2026-11-27; the user then OKed using the free/family accounts (only `gemini-4-hydrogen-xhigh` and `gemini-3.8-flash-high` return 200). Ask once per new session before using Gemini. GPT weekly quota ≈50% left, user holds the reset card — prefer Gemini for now. Claude Sonnet for design/Blender/review.
- Ponytail: level **lite** for every UI/visual task, **full** for logic (rules live in `AGENTS.md`).
- Repo stays local; do not push to GitHub until the user says so.

## In flight (uncommitted in the working tree; check `git status` and `logs/<task>.log`)
| Task | Worker | State |
|---|---|---|
| T15 DMS screen | gpt-6.1-sol | running; 2 of its selector tests failed in a mid-run check |
| T24 root causes: PREPARE without deadline + report revenue ≠ receivables (with `server/test/e2e.test.ts`) | gemini-4-hydrogen-xhigh | running |
| T25 economy diagnosis → `docs/reviews/economy-m1.md` (no engine edits) | gemini-4-hydrogen-xhigh | running |
If a worker process is gone but its log has no final report, rerun it with the same brief.

## Next steps (in order)
1. Review + merge T15, T24; read T25 and turn its ranked fixes into small tasks (content numbers vs code bugs). Cut the 200-seed harness test to a quick default (it takes ~6.5 min).
2. Visual check of every screen against `docs/design/screens/*` in the browser (preview servers `design`, `server`, `web` in `.claude/launch.json`). Note: when the browser pane is hidden, screenshots are stale — read the DOM instead, or ask the user to show the pane.
3. Replace the shell's `import.meta.glob` screen lookup with static imports once all five screens exist.
4. Play GDD §12.3 end to end in the browser (setup → DMS alert → delivery limit → Ready → report → Tuần tiếp) and fix what breaks.
5. Independent review pass (GDD §13.1 roles: economy, architect, UX, QA/red team) by a reviewer that did not write the code.
6. Optimise the map image (2.4 MB PNG → WebP).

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
