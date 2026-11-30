# T65b — experiment runner: per-experiment/per-arm events flag in the manifest

Owner paths (touch nothing else): `packages/test-harness/src/experiment.ts`, `packages/test-harness/src/experiment-cli.ts`, `packages/test-harness/src/experiments/g4-information.ts` and `g3-events.ts` (only to use the new flag instead of their workarounds), `packages/test-harness/test/experiment.test.ts`. Do NOT touch `match.ts`, sim-core, content, other tests (another worker is regenerating golden hashes in `conformance.test.ts`). No dependencies. Ponytail **full**.

## Why
T65 report: "the shared runner lacks an events flag", so G4 wrote its events-on evidence to a side file (`results/g4-information/events-on.csv`) and labelled the standard CSV/manifest as events-off controls. Research results must be reproducible from the manifest alone.

## Do exactly this
1. `Experiment` (and each arm, if arms exist) gets optional `events?: 'off' | 'on'` (default `'off'`, matching today), passed to `runMatch` / the config the runner builds (read how `g3-events.ts` turns events on today and centralise it).
2. The manifest records `events` per arm, plus `startWeekOfYear` if set; CSV rows carry an `events` column.
3. `g3-events.ts` and `g4-information.ts` use the flag; G4 writes its real rows through the normal runner (no side file). Results must not change: re-run `npm run experiment -w packages/test-harness -- g4-information --seeds 10` before and after and compare the summary lines (paste both).
4. Test: an experiment with one arm `events: 'on'` and one `'off'` → manifest and CSV show both; same seeds ⇒ identical rows on rerun.

## Acceptance (run, paste summary lines)
- `npx vitest run test/experiment.test.ts` inside `packages/test-harness`
- `npm run typecheck -w packages/test-harness`
- the before/after G4 10-seed summary lines (must match)
Do not commit. Final report in the AGENTS.md shape.
