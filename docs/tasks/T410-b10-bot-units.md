# T410 — B-10 bot: pack-unit demand floor, partial online stock, stock-fit operands (R34 priorities 1–2)

Read:
- `AGENTS.md`: run only the test files named below, never full suites or experiments on this machine.
- `docs/reviews/r34-b10-forced.md`, §1 and §5 in full.
- `packages/test-harness/src/channel-player.ts`: about `:240–300` (demand floor `:250`, stock fit `:272–291`).
- `packages/test-harness/src/experiments/beta-channels.ts`: telemetry, summary, CSV.

Ponytail full. Model: gpt-6.1-sol. Branch `task/T410-b10-bot-units`, in this worktree.

Owned:
- `packages/test-harness/src/channel-player.ts`
- `packages/test-harness/src/experiments/beta-channels.ts`
- `packages/test-harness/test/channel-player.test.ts`
- `packages/test-harness/test/beta-channels.test.ts`

**Not owned:** `service-player.ts`. Its identical floor (`:72`) feeds every gate's player; the coordinator changes it separately, with its own A/B.

## What
1. **Units.**
   - The floor at `channel-player.ts:250` compares sale-pack demand with `sku.pack.standardUnits`, which counts consumption units per pack. Replace it with a floor in packs: one pack (`1n`), with a one-line why that cites R34 §1.
   - Keep the measured demand and the GT, cash and capacity protections unchanged.
2. **Partial feasible stock.**
   - Today `:284–291` deletes a SKU unless `surplus + inbound + qty` covers the whole requested online week.
   - Instead, credit `min(packs, max(0, surplus + inbound + qty))`. Contribution and payback use that allocation, and `extraStock` keeps the reduced number. Zero still deletes.
   - Do not change capacity, MOQ or cash rules. Do not buy warehouses.
3. **Operands telemetry.** For each B-10 decision, record per admitted or rejected SKU:
   - `durable`, `committed`, `reserveDemand`, `surplus`, `inbound`, `poQty`, `target`, `credited`.
   - Store them as one compact string column, `stockFit`, in the form `sku:durable/committed/reserve/inbound/po/target/credited;…`, last week only, so the CSV stays small.
   - The summary does not need to parse it.
4. Keep `--force-open` and the trial rules unchanged.

## Acceptance
In `packages/test-harness`, run:
- `npx vitest run test/channel-player.test.ts test/beta-channels.test.ts`
- `npx tsc -p . --noEmit`

Paste the `Test Files` and `Tests` lines.

New tests:
- The floor is one pack. A fixture with `standardUnits` 108 and measured demand 3 reserves 3, not 108.
- A partial allocation is credited, and payback uses it.
- Zero feasible stock is rejected as `no-stock-fit`.
- The MOQ-blocked case is still rejected.
- The `stockFit` string is formatted correctly.

## Report
Use the AGENTS.md final report shape.
