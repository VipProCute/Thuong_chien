# T03a — seeded RNG (owner: `packages/sim-core/src/rng/index.ts`, `packages/sim-core/test/rng.test.ts`)

Read `AGENTS.md` and `packages/contracts/src/engine.ts` (`Rng`, `SeedFor`). Ponytail level **full**. Other agents edit sim-core now; touch only your two files.

Write `src/rng/index.ts` exporting:
- `createRng(seed: number): Rng` — mulberry32 (32-bit state, `nextU32()` returns 0..2^32-1, `nextInt(max)` rejects max ≤ 0 or non-integer and uses rejection sampling to avoid modulo bias).
- `seedFor(matchSeed: number, stream: string, week: number): number` — FNV-1a 32-bit over `${matchSeed}:${stream}:${week}`, unsigned.

Test `test/rng.test.ts`: golden values (first 5 `nextU32()` for seed 1 and seed 123456789 — compute once, hard-code); same seed ⇒ same sequence; different `stream` ⇒ different seed; `nextInt(6)` over 60.000 draws: every bucket within ±5% of 10.000; `nextInt(0)` throws.
Run `npx vitest run packages/sim-core/test/rng.test.ts`. Keep the file under 40 lines.
