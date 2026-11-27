T02 Market engine: GT sell-out, four stock-out branches, outlet reorder
Scope: packages/sim-core/src/market/, packages/sim-core/test/market/
What: sellOutDay splits cohort demand across shelves in the cluster by shelf-price share, caps by stock and budget, applies substitute / other outlet / defer / lost (GDD 4.13) with deterministic integer allocation. outletReorderDay tops shelves to a target cover within capacity and credit, splits suppliers by wholesale price; shelf price = wholesale x (1 + category markup) rounded to 100d.
Tests: npx vitest run packages/sim-core/test/market -> 38 passed (coordinator run)
Limits: open GDD values picked and listed in src/market/README.md (C07 markup 9%, trial 1 pack, lambda/beta = 1); carry resets weekly; round runner must pass zero-qty offers, real shelf prices, credit net of receivables, 7-day sales (T03d)
Worker: gpt-6.1-sol - Reviewer: coordinator
