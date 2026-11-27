# PROGRESS — Thương Chiến Online

**Read this first in every new session.** It says where the project stands and what to do next. Update it after every merge.
Last update: 2026-11-27 (session 1).

## Where we are
Milestone **M1** = GDD §12.3 "one real week on the web" + 12 weeks headless (scope: `docs/PLAN-M1.md`).
- Done and merged: contracts, engine (market, RNG, ledger, FEFO lots, round runner, validator, NPC), An Phú content, server API, web API client, UI design system + 7 mockups, `@tc/ui` components, app shell, Blender map art.
- Not done yet: the DMS screen, the acceptance harness, a full play-through in the browser, independent review.

## How work is done
- One task = one brief in `docs/tasks/Txx-*.md` = one branch `task/Txx-*` = one local PR (merge `--no-ff`, description in `docs/prs/`). Rules in `docs/WORKFLOW.md`. List PRs: `git log --first-parent --oneline main`.
- Coordinator (Claude Opus) writes briefs, reviews diffs, runs tests, merges. Workers code.
- Run a worker: `bash scripts/agents/run-worker.sh <model> docs/tasks/Txx.md logs/Txx.log` (Bash, in background). Stop one: `bash scripts/agents/stop-worker.sh docs/tasks/Txx.md` (kills the whole process tree — stopping only the wrapper leaves it running).
- Accept: read the diff, run its tests, write `docs/prs/Txx.md`, then `bash scripts/agents/accept-task.sh Txx-slug <paths…>`.
- Workers: GPT via the proxycli skill (`gpt-6.1-sol` hardest work, `gpt-6.1-terra` UI, `gpt-6-luna` small tasks). **Gemini via proxy is off** (paid Google account banned 2026-11-27); Gemini only through the Antigravity app driven by the user, or a Gemini API key. Claude Sonnet for design/Blender/review.
- Ponytail: level **lite** for every UI/visual task, **full** for logic (rules live in `AGENTS.md`).
- Repo stays local; do not push to GitHub until the user says so.

## In flight at end of session 1 (check `git status` — these are uncommitted in the working tree)
| Task | Worker | State |
|---|---|---|
| T09 0★ gating + `SET_PRICE_INDEX` (contracts 0.2.0) | gpt-6.1-sol | done, waiting for coordinator review + merge |
| T20 "next week" REPORT → PREPARE | gpt-6-luna | done, waiting for review; shares `packages/contracts/test/schemas.test.ts` with T09 → merge T09 then T20 |
| T08 acceptance harness + 12-week CLI | gpt-6.1-sol | running or done; check `logs/T08-harness.log` |
| T14 setup screen, T16 ERP, T17 HRMS, T18 report | gpt-6-luna / gpt-6.1-terra | done, need visual review against `docs/design/screens/*` in the browser, then merge one PR each |
| coordinator fix: `apps/web/src/api/draft.ts` handles `SET_PRICE_INDEX` | — | in working tree, goes with T09 |

## Next steps (in order)
1. Review + merge T09, T20, T08, then T14/T16/T17/T18 (visual check each with the `design` and `web` preview servers in `.claude/launch.json`).
2. Write and run **T15 DMS screen** (mockups 02 + 06; uses `SET_PRICE_INDEX` and delivery limits capped at requested packs).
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
