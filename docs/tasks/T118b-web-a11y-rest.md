# T118b — remaining R07 items (R07-11 … R07-17)

Owner paths (touch nothing else): files under `apps/web/src/**` named by findings R07-11 … R07-17 in `docs/reviews/r07-web-a11y.md`, and their tests. No server/packages. No dependencies. **Ponytail lite.**

Fix each with its smallest fix from the review; one test per finding (fails before, passes after). Keep existing tests green. If a finding needs a design decision (copy change the review leaves open, or a server change), skip it and say why.

## Acceptance (run, paste summary lines)
- `npm test -w apps/web`, `npm run typecheck -w apps/web`; one line per finding: fixed / skipped (why).
Do not commit. Final report in the AGENTS.md shape.
