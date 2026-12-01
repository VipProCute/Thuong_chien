T114b Memoise integer price weights (bounded module caches)
Scope: packages/sim-core/src/market/allocation.ts, packages/sim-core/test/market/integer-price-weights.test.ts, docs/tasks/T114b-memoise-integer-weights.md
What: lnRatio and expWeight results cached in module-level Maps that clear past 50,000 entries; pure functions, so outputs are bit-identical (sweep 0/146,772 mismatches cold and warm).
Tests: with T115 on Modal (b63ffa3): sim-core 754 passed; the worker's pin mismatch came from T115's concurrent default change and is resolved.
