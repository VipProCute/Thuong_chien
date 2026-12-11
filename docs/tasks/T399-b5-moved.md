# T399 — B-5: a pivoting NPC no longer aborts beta-sensitivity

Actions `b5-7ed90eb` died after 180/180 jobs on every shard: `ERROR beta-sensitivity-missing-or-moved-lambda-up seed=1 week=13`. Since T386 NPCs pivot; a pivot in one arm puts the company in another market, so `compareShares` threw and the whole run was lost.
Owned: `packages/test-harness/src/experiments/beta-sensitivity.ts`, its test. Coordinator task (Opus).
Do: keep throwing on a missing pair; a pair whose region/category/profile differs from its base row gets status `moved`, is counted (`moved` column) and not compared; the gate still needs every compared fold ≤ 2× and no unavailable share.
