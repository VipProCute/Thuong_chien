T359b risk arms buy defense/DR as soon as legally obtainable (weeks 1-13, one reroll/week); summaries use the actual purchase week
Why: on Colab (main 2743275) defense-1 bought 0/16 seeds and DR arms had 0 compliant seeds, because the shop never offered the product at week 1; B-8/B-9 were UNMEASURED by construction.

What:
- Treatment arms pursue the exact named star level from week 1 to week 13 with at most one paid reroll per week; DR repurchases the same product, 3-star waits until week 10. Purchase week recorded per seed.
- B-8 break-even and B-9 insured-vs-DR gap compare paired seeds from the actual completion week; search costs count; misses stay excluded and counted.
- New `evidenceAvailableToday` line (bought/paired, hazard count, max single-hazard loss %, coincident insolvencies).
- Old recovery rows still load; week-1 UNAVAILABLE is never reclassified.

Tests: `npx vitest run test/beta-risk.test.ts test/beta-risk-arms.test.ts --maxWorkers=1` -> Test Files 2 passed, Tests 36 passed (coordinator rerun). Typecheck by worker.
Next: fresh risk-arm shards on Colab/Kaggle.
