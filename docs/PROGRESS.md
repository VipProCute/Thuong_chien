# PROGRESS — Thương Chiến Online

**Read this first in every new session.** It says where the project stands and what to do next. Update it after every merge.
Last update: 2026-11-27, end of session 1.

## Where we are
Milestone **M1** = GDD §12.3 "one real week on the web" + 12 weeks headless (scope: `docs/PLAN-M1.md`).
- Done and merged: contracts 0.2.0, engine (market, RNG, ledger, FEFO lots, round runner, validator, NPC, 0★ gating + price index), An Phú content + public content, server API (+ next week), web API client, UI design system + 7 mockups, `@tc/ui` components, app shell, Blender map art, HRMS screen, `.ts` import fix.
- First real browser run (session 1): server + web start, a match is created, the setup screen with the Blender map works and starts week 1. Then two integration bugs showed up (deadline becomes null in PREPARE; the React app unmounts) → task T21.
- Not done yet: DMS screen (T15), setup/ERP/report screens need prop fixes (T22), acceptance harness (T08), full play-through, visual review of every screen, independent review.

## How work is done
- One task = one brief in `docs/tasks/Txx-*.md` = one branch `task/Txx-*` = one local PR (merge `--no-ff`, description in `docs/prs/`). Rules in `docs/WORKFLOW.md`. List PRs: `git log --first-parent --oneline main`.
- Coordinator (Claude Opus) writes briefs, reviews diffs, runs tests, merges. Workers code.
- Run a worker: `bash scripts/agents/run-worker.sh <model> docs/tasks/Txx.md logs/Txx.log` (Bash, in background). Stop one: `bash scripts/agents/stop-worker.sh docs/tasks/Txx.md` (kills the whole process tree — stopping only the wrapper leaves it running).
- Accept: read the diff, run its tests, write `docs/prs/Txx.md`, then `bash scripts/agents/accept-task.sh Txx-slug <paths…>`. The script never checks out a branch (workers edit the same tree); it builds the task commit and the `--no-ff` merge with git plumbing. Keep the index clean before running it.
- After a worker finishes, always run the app for real (server + web), not only the unit tests — session 1 had all tests green while the server could not start.
- Workers: GPT via the proxycli skill (`gpt-6.1-sol` hardest work, `gpt-6.1-terra` UI, `gpt-6-luna` small tasks). **Gemini via proxy is off** (paid Google account banned 2026-11-27); Gemini only through the Antigravity app driven by the user, or a Gemini API key. Claude Sonnet for design/Blender/review.
- Ponytail: level **lite** for every UI/visual task, **full** for logic (rules live in `AGENTS.md`).
- Repo stays local; do not push to GitHub until the user says so.

## In flight at end of session 1 (uncommitted in the working tree; check `git status` and `logs/<task>.log`)
| Task | Worker | State |
|---|---|---|
| T08 acceptance harness + 12-week CLI (`packages/test-harness`) | gpt-6.1-sol | running; an earlier run had a failing replay test at seed=0 week=12 — check whether it is a real determinism bug |
| T15 DMS screen | gpt-6.1-sol | running |
| T21 real end-to-end API test + fix the two browser bugs + error boundary | gpt-6-luna | running |
| T22 setup / ERP / report screens fit the reviewed `@tc/ui` props (they were coded against an unreviewed version that a stray Gemini process wrote and that was reverted) | gpt-6.1-terra | running |
If a worker process is gone but its log has no final report, rerun it with the same brief.

## Next steps (in order)
1. Review + merge T08, T21, T22 (then the setup, ERP and report screens as their own PRs: T14, T16, T18), T15.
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
