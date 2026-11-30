# T118 — web accessibility/UX fixes from review R07 (all 10 items)

Owner paths (touch nothing else): files under `apps/web/src/**` named by findings R07-01 … R07-10 in `docs/reviews/r07-web-a11y.md`, and their tests in `apps/web/**`. No server/packages changes. No dependencies. **Ponytail lite: full visual fidelity** (tokens and `tc-*` classes from `docs/design/`).

## Do exactly this
Fix each finding with its "smallest fix" from the review, in ranked order (R07-01 first). For each, add or update one test that fails before and passes after (keyboard events, focus target, aria-live throttling, error+retry state, scrollable home at a short viewport via CSS class assertion, stepper target size class, phase-change announcement). Do not change behaviour beyond the finding. Keep PvE and PvP flows working (existing tests).

## Acceptance (run, paste summary lines)
- `npm test -w apps/web`, `npm run typecheck -w apps/web`
- One line per finding: fixed / not fixed (why).
Do not commit. Final report in the AGENTS.md shape.
