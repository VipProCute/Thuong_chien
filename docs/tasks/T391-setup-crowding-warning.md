# T391 — SETUP: warn when a seat loses money once it gets crowded

Work in the repository you were started in (your current directory). Read `AGENTS.md` (UI work: **ponytail level lite** — full visual fidelity, states, focus, accessibility). Model: gpt-6.1-terra. **Owns only** `apps/web/src/screens/setup-beta/**` and its tests under `apps/web/test/**` (a new test file or the existing setup-beta test). No contracts/content/engine edits.

## Why
New seat par (`packages/content/src/beta-seat-par.ts`) has 29 cells where the benchmark annual profit is negative once 2 or 3 companies share the seat (mostly the suburban region and C04/C09/C12/C17), while every single-company cell is positive. The GDD forbids capping companies per industry (§4.5), so players must be warned instead. Review: the coordinator's `I:/AnhTu/Side_Project/thuong-chien-dms/.claude/worktrees/game-balance-vps-645669/docs/reviews/r25-losing-seats.md` §4 "SETUP warning".

## Do
In `apps/web/src/screens/setup-beta/index.tsx`, inside the existing "Điểm chuẩn ghế" block (`tcb-seat-par`, built from `setupSeatPar(...)`), add a warning line when the par is ≤ 0 at occupancy 2 or 3 and > 0 at occupancy 1:
- negative from 2: **"Ghế dễ chật: khi có từ 2 công ty cùng khu và ngành, mức lãi tham chiếu cả năm là âm. Một mình vẫn có lãi; đây không phải cam kết lợi nhuận."**
- negative only at 3: same with "từ 3 công ty".
- Never claim to know the other companies' choices (picks stay sealed until reveal), never call it a cap.
Use the existing badge/note styles of this screen (e.g. `tc-badge tc-badge--warn` with the `alert` icon plus a `tc-category__meta` sentence); include it in the radio's `aria-describedby` so screen readers read it; keep layout on narrow screens. No warning when all three values are positive or par is missing.

Tests: warning text appears for a negative-from-2 fixture, the "từ 3" variant for a negative-only-at-3 fixture, nothing for an all-positive seat, and the warning id is in `aria-describedby`.

## Checks (run exactly)
`npm test -w @tc/web` and `npm run typecheck`.

## Report
AGENTS.md shape.
