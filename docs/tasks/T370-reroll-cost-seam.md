# T370 — let content price rerolls below 5M (contract bound) and use it in the T367 candidate

Read `AGENTS.md`, `docs/content-beta/decisions.md` (T367 record: "Rerolls remain 5M VND: the frozen contract prevents cheaper candidate pricing"), `docs/content-beta/tech-value-smoke.md` (T367 section), `packages/contracts/src/**` (where `rerollCostVnd` is validated: `grep -rn "rerollCostVnd" packages/contracts/src packages/sim-core/src packages/content/src`), `packages/content/src/beta-tech.ts` (registered rules and the opt-in `t367` catalogue). Ponytail full. Model: gpt-6.1-sol.
Owner paths: `packages/contracts/src/**` + its tests + `packages/contracts/package.json` (0.12.12 → 0.12.13), `packages/content/src/beta-tech.ts` (the `t367` candidate only), `packages/content/test/**`, `docs/content-beta/decisions.md` (append T370).

## Coordinator ruling (CTO, 2026-12-08; contract change approved)
Measured: one reroll per week costs 260M a year, max rerolls 780M, and never produced a 3★. A reroll should cost about one week of a 1★ fee or less. Relax the contract so content may set `rerollCostVnd` anywhere in a sane positive range (keep integer VND, keep `maxRerollsPerWeek` rules). **The registered `an-phu-beta` value stays 5M** (no golden change); only the opt-in `t367` catalogue uses the new value, so the cloud A/B compares current vs candidate.

## Do
1. Contracts: widen the bound (state the old and new bounds), version bump, test both edges.
2. `t367` catalogue: reroll cost from the median 1★ weekly fee (show the number), documented in decisions.md (old → new, why, target).
3. Content tests: registered content unchanged byte-for-byte (checksum as T369 did); `t367` validates.

## Run
Only `npm test -w @tc/contracts`, `npm test -w @tc/content`, `npm run typecheck`. Do **not** run `npm run experiment|sweep|plan|tune-npc`.
