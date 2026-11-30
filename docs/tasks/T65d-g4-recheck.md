# T65d — re-measure G4 on the merged week-1 content; soften once if above 70 %

Owner paths (touch nothing else): `packages/test-harness/src/experiments/g4-information.ts` (one documented constant only), `docs/PLAN-MARKET.md` (G4 row). No other files. Ponytail **full**.
T82 (week-1 opening orders) is merged, so earlier G4 numbers (36/50 = 72 %, target 55–70 %) are stale. Run `npm run experiment -w packages/test-harness -- g4-information --seeds 50`. If G4.1 is within 55–70 %, record PASS. If above 70 %, change exactly one documented constant of the reads-news rule in the softening direction (e.g. the WARNING fraction), re-run once, record both. If below 55 %, record and stop. Never touch the ignore arm.
Acceptance: the 50-seed summary line(s); `npx vitest run test/g4-information.test.ts` inside `packages/test-harness`. Do not commit. Final report in the AGENTS.md shape.
