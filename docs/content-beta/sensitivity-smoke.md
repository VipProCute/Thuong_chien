# T355 — B-5 sensitivity smoke

## Implementation and measurement

`beta-sensitivity` runs nine paired content arms: `base`, then `beta`, `lambda`, `price` and `demand` at −20% (`-down`) and +20% (`-up`). No engine flags, production content changes or balance tuning.

- Beta `logit-v3`, standard seven NPC profiles with `utility-v2` (`BETA_PRESET.npc`), service2 player at p100/c14. Seasons, events and risks are off using the shared `experimentContent` baseline. Match configuration remains 52 weeks even when `--weeks` stops observation early.
- **β:** scale every cohort's effective category `priceSensitivityByCategoryBps` (fallback from `priceSensitivityBps`) and every explicit SKU `priceSensitivityBps` override. Keep the fallback scalar and supplier-split `supplierBetaBps` unchanged; all consumer categories have explicit scaled overrides.
- **λ:** the actual field is **`market.regions[].storeChoiceLambdaBps`**, not a category field. Scale every region; the choice model uses that regional value for every category. Do not invent category-level λ or confuse it with supplier β/no-buy weight.
- **Price:** scale each SKU's `wholesalePriceVnd` and `shelfPriceVnd` references. Supplier offer costs, opening stock costs, wallets, markups, local-supply price multipliers and policy price indices stay unchanged. This is reference-price sensitivity, not a joint procurement-cost/income perturbation.
- **Demand:** scale `cohorts[].weeklyDemandUnits` and the authoritative v3 `weeklyDemandByGroupMilliUnits`. Keep population, wallets, envelopes, local supply and pantry limits unchanged. No M1 household rebasing.
- **Rounding:** multiply by 4/5 or 6/5 using integer arithmetic and round to the nearest integer, half up. VND rounds to **1 dong**, bps to integer bps, and demand to whole encoded units/milli-units. Rounding can make low-valued category compatibility demand differ slightly from exact ±20%; v3 uses the higher-resolution group demand. Reject overflow/schema violations rather than clamping a treatment.
- Fix setup picks from the **baseline** in every arm, so content-sensitive NPC setup cannot change the company/category/region being compared. Weekly policies still react normally to the perturbed content and their own reports.
- At W13/W26/W52 record each company's canonical **weekly value market share**, floored to integer bps, for its category × region. The engine denominator includes local supply, not just the eight companies. This is not cumulative share or the whole-map final-score share.
- Join by sample seat × seed × checkpoint × company and verify identical industry/region/profile. Export `ratio = arm share / base share`; summarize `fold = max(ratio, 1/ratio)`. Zero treatment share with eligible baseline gives Infinity. Exclude baseline shares **strictly below 100 bps**, including zero, and count exclusions per company-checkpoint pair **per treatment**. Missing eligible shares are unavailable and cannot pass.
- Report max and nearest-rank p95 per perturbation, both pooled and by observed industry (pooling regions/checkpoints). A group passes only with at least one eligible comparison, no unavailable observations and **max ≤2**; p95 cannot conceal an outlier. Raw checkpoint shares/ratios remain available for drill-down.

## Local smoke — 2026-12-05

Command actually run (small run allowed by T355):

```sh
npm run experiment -w packages/test-harness -- beta-sensitivity --seeds 1 --seats 1 --weeks 13
```

Exit **0**, **9/9 jobs completed**, **156,939 ms** (2.62 minutes), default **2 worker threads**. No timeout/40-minute stop was needed. Only W13 was observed; **W26/W52 were not run**.

- Source checkout: `9c4a01f5a7df9384db70d3503d935d3c627e4ba4` plus T355 working-tree implementation, captured by source hashes in the manifest.
- Node `v25.0.0`; contracts `0.12.11`; content `an-phu-beta`.
- Baseline content SHA-256: `d4f205d04ff01e5ac5ab90f3c4bce32c9e2ddd71a31d8f6c338a3bd23c58634c`.
- Experiment source SHA-256: `76213177646e61d7f1c254bfde6a35c931d9f6f6cf3b1b6ced1622067cb60dff`.
- Scheduled player seat: `industrial-C01`. The seven baseline NPCs picked `central_market-C19`. Thus this smoke observes **two industries/two markets**, not all 20 industries or five regions. Each treatment has 8 company-checkpoint comparisons: C01=1, C19=7.
- **Skipped = 0, unavailable = 0** in every treatment/industry below. There are 72 raw share rows and 64 paired ratio rows.

Values below are **max / p95 symmetric fold**. With n=8 overall, n=1 C01 and n=7 C19, nearest-rank p95 equals max; this tiny sample does not measure a stable tail distribution.

| Perturbation | ALL max / p95 | C01 max / p95 | C19 max / p95 | Observed ≤2× check |
|---|---:|---:|---:|---|
| β −20% | 1.3738 / 1.3738 | 1.0551 / 1.0551 | 1.3738 / 1.3738 | PASS |
| β +20% | 2.2508 / 2.2508 | 1.0370 / 1.0370 | 2.2508 / 2.2508 | **FAIL (C19)** |
| λ −20% | 1.5230 / 1.5230 | 1.0363 / 1.0363 | 1.5230 / 1.5230 | PASS |
| λ +20% | 2.7778 / 2.7778 | 1.0199 / 1.0199 | 2.7778 / 2.7778 | **FAIL (C19)** |
| Price −20% | 1.7761 / 1.7761 | 1.0209 / 1.0209 | 1.7761 / 1.7761 | PASS |
| Price +20% | 1.3699 / 1.3699 | 1.0171 / 1.0171 | 1.3699 / 1.3699 | PASS |
| Demand −20% | 2.1055 / 2.1055 | 1.0097 / 1.0097 | 2.1055 / 2.1055 | **FAIL (C19)** |
| Demand +20% | 1.4838 / 1.4838 | 1.0834 / 1.0834 | 1.4838 / 1.4838 | PASS |

Worst violations at seed 1/W13, central_market/C19:

- β +20%: `lean_operator`, **700 → 311 bps**; ratio 0.444286, fold 2.250804.
- λ +20%: `lean_operator`, **700 → 252 bps**; ratio 0.36, fold 2.777778. `coverage_builder` also exceeds the limit (527 → 244 bps, 2.159836×).
- Demand −20%: `service_champion`, **579 → 275 bps**; ratio 0.474957, fold 2.105455.

**B-5 is not passed:** the partial smoke already has counterexamples to the ≤2× bound. A zero process exit indicates successful measurement/artifact generation, not a passing balance gate. No diagnosis of the economic cause or content retuning is claimed.

Artifacts are generated under git-ignored `packages/test-harness/results/beta-sensitivity/`: `rows.csv`, `ratios.csv` (raw signed-direction ratios plus symmetric folds/status), `summary.csv`, `summary.txt`, and `manifest.json` (paired seeds/seats, all arm content hashes, source hashes, versions/config, executed checkpoints and elapsed time). Infinity is preserved as `Infinity` in CSV/text, never silently serialized to JSON null.

## 20-seed cloud command — NOT RUN locally

```sh
npm run experiment -w packages/test-harness -- beta-sensitivity --seeds 20 --seed-from 1 --seats 20 --weeks 52 --threads 32 --output-dir results/beta-sensitivity-20seeds
```

Set `--threads` to the cloud allocation's worker budget; no local all-core default. The default seed count is 1, thread count is 2 unless `TC_THREADS`/`--threads` overrides it. `--seats`/`--seat-from` use the shared industry-major eligible-seat ordering; default 20 seats samples one offered seat per industry, rotating regions. This command schedules **3,600 matches**, all three checkpoints, and each industry as the player's seat. It does **not** exhaust every industry × region seat; enumerate additional seat ranges for broader evidence. `--weeks 13` or `26` permits partial smoke while retaining production horizon semantics. Unobserved industries and unrun checkpoints never get implicit PASS rows.

## Verification

```text
npm test -w @tc/test-harness -- test/beta-sensitivity.test.ts
 Test Files  1 passed (1)
      Tests  8 passed (8)

npm run typecheck
exit 0 (all seven workspace typechecks)
```

Focused tests cover exact permitted field changes/scaled values, unchanged fixtures and immutability, SKU/fallback β, integral VND/demand rounding, overflow/schema rejection, paired multi-seed/seat/company ratios, the 1% and 2× boundaries, zero treatment share, nearest-rank p95 versus max, unavailable/all-skipped data, incomplete/duplicate/moved checkpoints, CLI selection/validation/default concurrency/dispatch, and a mocked 52-week orchestration reaching all eight companies at all three checkpoints. Actual engine execution is evidenced only by the W13 smoke above; the full suite/heavy cloud gate was not run.
