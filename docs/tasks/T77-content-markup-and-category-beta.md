# T77 — content may set the outlet markup and a per-category consumer β (contracts 0.5.0)

Owner paths (touch nothing else): `packages/contracts/src/content.ts`, `packages/contracts/package.json` (version), `docs/contracts.md`, `packages/sim-core/src/market/**`, `packages/sim-core/test/**`, `packages/contracts/test/**`.
Do not touch `packages/content` (no content file gets the new fields in this task), test-harness, server or web. No dependencies.

Read first: `AGENTS.md` (Ponytail **full**), `docs/ENGINE-INTEGRATION.md`, `packages/sim-core/src/market/README.md`, `market/reorder.ts` (`OUTLET_MARKUP_BPS`, `shelfPrice`), `market/sellOut.ts` (`const beta = cohort.priceSensitivityBps / BPS`), `packages/contracts/src/content.ts` (`CohortSchema`, `MarketParamsSchema` and its `superRefine` checks), `docs/seed-rationale.md` section "T57 calibration limits and requested owner experiments" (why).

## Why
T57 balanced An Phú to 5 of 6 G2 checks. The sixth (profit-maximising price strictly inside 95–110 %) fails in yogurt (both regions peak at 110 %) and residential water (peaks at 95 %). The two levers it needs are not in content: the outlet markup is a category table in engine code (`OUTLET_MARKUP_BPS`, which also breaks the rule "no category names in engine code"), and the consumer β is one number per cohort for every category (and T57 already sits at the schema maximum 100 000). GDD §4.13 gives β seeds per category, so content should be able to say them.

## Do exactly this
1. **Outlet markup in content.** `MarketParamsSchema.categories[]` gets `outletMarkupBps: z.number().int().min(0).max(10_000).optional()`. `shelfPrice` uses the content value when present, else the current table/default (so content without the field resolves bit-identically: every existing golden hash must stay unchanged). Both logit-v1 and logit-v2 read it (it is content, not a model option); keep the bigint rounding.
2. **Per-category consumer β.** `CohortSchema` gets `priceSensitivityByCategoryBps: z.record(CategoryIdSchema, z.number().int().min(1).max(200_000)).optional()`; a present entry replaces `priceSensitivityBps` for that category in `sellOut` (both models). Missing = today's behaviour. Validate in `superRefine`: keys must be known category ids. Raise nothing else.
3. Contracts version 0.4.0 → 0.5.0; one changes line in `docs/contracts.md`; README in `market/` updated (markup and β paragraph).
4. Remove the category-keyed table only if it can be done without changing hashes; otherwise keep it as the documented fallback with `// shortcut: fallback for content without outletMarkupBps, remove when every content file sets it`.

## Tests
- contracts: the two fields parse; unknown category key in `priceSensitivityByCategoryBps` rejected; out-of-range values rejected.
- sim-core: (a) content with `outletMarkupBps` equal to the table values gives the same `stateHash` as without it; a higher yogurt markup raises the outlet shelf price of a yogurt SKU by the expected rounded amount. (b) an override β equal to `priceSensitivityBps` gives the same hash; a lower override for one category changes only that category's sales split (another category's sales identical on the same seed). Existing golden/perf hashes unchanged.

## Acceptance (run these, paste the summary lines)
- `npm test -w packages/contracts`
- `npm test -w packages/sim-core`
- `npm test -w packages/test-harness` (must stay green with unchanged hashes)
- `npm run typecheck -w packages/sim-core`

Do not commit. Final report in the AGENTS.md shape.
