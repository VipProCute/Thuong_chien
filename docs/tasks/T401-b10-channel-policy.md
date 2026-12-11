# T401 — B-10 channel player: per-SKU economic admission, close/zero-mix when it stops paying (R30 §4A)

Read `AGENTS.md`, `docs/reviews/r30-b10-hop.md` (§1 and §4A are the spec), `docs/tasks/T398-b10-arms.md`, `packages/test-harness/src/channel-player.ts`, `packages/test-harness/src/experiments/beta-channels.ts` and their tests, `packages/sim-core/src/channels/online.ts` (fees, new/repeat customer cost). Ponytail full. Model: gpt-6.1-sol. Branch `task/T401-b10-channel-policy` (this worktree).
Owned: `packages/test-harness/src/channel-player.ts`, `packages/test-harness/src/experiments/beta-channels.ts` (telemetry only), their tests. No engine, contracts or content changes.

## Do (only the isolated-online `--b10` arms; the old four arms and non-experiment callers keep their behaviour byte-identical)
1. **Per-SKU admission.** An online offer/mix includes a SKU only when its own forecast contribution per order is positive (after packing/freight, payment/marketplace fee, new-vs-repeat customer cost, returns, and the applicable admin). Negative SKUs are excluded instead of summed against positive ones. Marketplace gets the same per-SKU check (today it bypasses payback).
2. **Use own order history once it exists.** After the channel has finalized orders, forecast with observed packs/order, observed new-vs-repeat share and actual lot COGS; before that keep the conservative one-pack/new-customer forecast. No invented basket sizes.
3. **Fix the forecast haircut** R30 §1 found (`weeklyPacks` uses `surplus × bps × 7 / 10 000` where `bps` already divides by surplus → ≈ surplus²/upper): forecast on the stock the engine would actually offer.
4. **Reassess active channels weekly.** Set a SKU's online mix to 0 bps when its marginal forecast turns negative; close the channel (existing close command) when prospective contribution over the remaining weeks no longer covers continuing fixed fees (setup is sunk, do not count it again). Open D2C only if forecast covers 20M setup + 2M/week over the remaining weeks; marketplace only if it covers 200k/week.
5. **Telemetry** (rows/weekly CSV + summary): per arm and week, opening-rejection reason (`no-tech | no-surplus | cash | forecast`), admitted SKUs, online orders by channel kind (marketplace vs D2C), online revenue/COGS/fees split by kind. Keep old columns.

## Acceptance
- `npx vitest run test/beta-channels.test.ts test/channel-player.test.ts` (in `packages/test-harness`, add the second file if it does not exist) and `npm run typecheck` green; paste `Test Files` and `Tests` lines.
- New small tests: a negative SKU is excluded while a positive SKU in the same category is offered; the forecast-haircut fix on a fixture; an active channel goes to 0 bps then closes when its forecast turns negative; opening rejection reasons recorded; old (non-b10) arms unchanged on an existing fixture.
- Keep small-order loss economics in the engine untouched. No experiments (cloud only).

## Report
AGENTS.md final report shape.
