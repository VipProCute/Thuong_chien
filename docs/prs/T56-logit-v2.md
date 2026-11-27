T56 Market model logit-v2: anchored weights, no-buy, supplier beta from content
Scope: packages/sim-core/src/market/{allocation,sellOut,reorder}.ts, models/{index,logit-v2}.ts, README.md, test/market/logit-v2.test.ts; packages/content/src/an-phu-m1.ts (market block); docs/seed-rationale.md; docs/model/logit-v2.md; docs/tasks/T56-logit-v2.md
What: one implementation with options (makeSellOutDay, makeOutletReorderDay); v1 = options off, all v1 market tests unchanged. v2: weights exp(-beta ln(p/ref)) anchored to the reference (no max normalisation), no-buy choice w0 = noBuyWeightBps x offers (20 % at reference), supplier split beta from content (C01 3.0, C07 2.0, C06/C16 2.5). Provisional local supply per cluster x category at reference price (~1/3 of reference-price sales). Registered; not the default.
Tests: sim-core 413 passed; content 9 passed; conformance suite runs on logit-v2 (priceMonotone claim checked); coordinator run on the combined T55+T56 tree.
Limits: every number is an assumption (seed-rationale rows), calibrated in T57; no pantry/distance/brand.
Worker: gpt-6.1-sol · Reviewer: Claude Opus
