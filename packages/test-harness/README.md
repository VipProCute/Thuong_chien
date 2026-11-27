# M1 headless acceptance harness

```sh
npm test -w packages/test-harness
npm run typecheck -w packages/test-harness
node packages/test-harness/src/cli.ts --seed 1 --weeks 12
node packages/test-harness/src/cli.ts --seed 1 --weeks 12 --seeds 1000
npm run sweep -w packages/test-harness
npm run sim -w packages/test-harness -- --seed 1 --weeks 1
```

The default invariant test uses 20 seeds × 12 weeks. Set `TC_SEEDS` to increase
that count; use `npm run sweep -w packages/test-harness` for the 1000-seed CLI gate.

The CLI requires Node with native TypeScript stripping and `module.registerHooks`
(Node 22.15+ with stripping enabled, or Node 23.6+). It resolves the workspace
source packages' relative `.js` imports to `.ts`; it does not build or alter them.
`--seeds N` runs consecutive uint32 seeds starting at `--seed`, checks each match,
and exits nonzero on errors. A null share is printed as `share=nullbps`, not zero.

## Public exports

- `runMatch({ seed, weeks, content })` runs 1–12 weeks of a fixed 12-week match.
  The player chooses industrial/C07; all three NPC profiles use `pickNpcSetup`,
  isolated seeded RNG streams, `decideNpcCommands`, and `validateCommands`.
  Only accepted commands reach `resolveWeek` (unsupported NPC expansion is rejected).
- The player's default prices, workforce and delivery policy remain unchanged.
  Seven-day warehouse cover is estimated from last week's deliveries, with opening
  SKU stock as a floor/bootstrap. Below that cover, a PO targets two weeks of stock,
  respecting existing orders, MOQ, cash and warehouse capacity.
- `MatchResult` contains `reports`, `states` (initial PREPARE + weekly completed
  snapshots), flat all-company `ledger`, and the seed/content/accepted commands/
  weekly hashes needed to audit and replay it. Completed snapshots are not mutated
  when the next PREPARE phase is constructed. Deadlines are fixed simulation inputs.
- `checkInvariants(result)` returns diagnostics formatted
  `ERROR <name> seed=<n> week=<w> ...`; an empty list means all implemented checks passed.

## Invariant coverage and visibility limit

The checker balances every journal with exact integer arithmetic, checks every
company's snapshot cash and cash after each journal (reconciling the closing cash),
checks category-grouped public shares, and independently replays all weeks to
compare their engine hashes and snapshots.

Inventory is grouped by company/SKU across company warehouses **and outlet-owned
shelf lots attributed to that supplier company**. Delivery is a transfer, not an
external loss. Receipts are reconciled from opening POs + accepted PO commands −
unreceived closing POs; newly created end-of-week automatic POs are excluded.
NPC sales are read by resolving the same week with only the reporting PLAYER seat
reassigned. Each such run must produce an identical economic snapshot after
restoring profile labels, or the checker reports `reporting-projection`.

**Exact conservation is checked when no goods can expire during the week.**
Opening goods already expired at the first day must disappear. When stock can
expire midweek, the remaining loss must lie between known pre-week expirations
and the total potentially expiring quantity. This is a bound, not a full expiry
reconciliation: it can miss a stock-loss bug within that allowance.

The frozen public `RoundResult` has no quantity movement observations, and its
ledger has neither SKU nor quantity; shelf expirations have no company posting.
The harness therefore cannot independently verify exact general conservation
using the current public API. Do not interpret an empty error list as proof of
that unavailable check. Contracts/sim-core owners must expose independently
recorded received/sold/expired quantities (including shelf expiry) before the
midweek bound can be replaced with the full required equality. No engine or
contract changes are made here.

The headless duplicate-resolution test proves deterministic resolution from the
same snapshot and commands, not server Ready/idempotency or concurrency behavior.

## Plan simulator (`runPlan`, `npm run plan`)

`runPlan(request, content)` runs a `PlanRequest` over `firstSeed … firstSeed+seeds−1` (player region/category,
price index, `coverDays` ordering rule from `playerCommands`, optional delivery limit and week-1 hires) and
returns a `PlanResult` (p10/median/p90 per week, NPC median shares, cash-crisis seeds, best/worst seed).

```sh
npm run plan -w packages/test-harness -- --region industrial --category C07 --price 95 --cover 14 --seeds 50
```

Flags: `--region --category --price <percent> --cover <days> --limit <packs/day> --hire-sales --hire-warehouse --hire-admin --seeds --weeks --first-seed --json`.
Bad flags or values print `Lỗi: …` and exit 1.

Limits: one match is ~0.5 s (mostly `resolveWeek`), so 50 seeds × 12 weeks take 25–35 s, not seconds.
`checkInvariants` costs ~4× a match, so only the first 3 seeds are checked (`invariantViolations` counts those).
`runMatch` now accepts `player: { regionId, categoryId, policy }` and `MatchResult.rerun` so the replay
invariant reruns the same plan.
