# T361 — real chain builds for M10: one site per cluster + GT-retained arms

Read `AGENTS.md`, `docs/tasks/BETA-COMMON.md`, `docs/content-beta/channels-smoke.md` (T358 section: decision (a) and the three requests), `docs/content-beta/decisions.md` (T347, T358 records), `packages/content/src/beta-channels.ts`, `packages/test-harness/src/channel-player.ts`, `packages/test-harness/src/experiments/beta-channels.ts` and their tests. Ponytail full. Model: gpt-6.1-sol.
Owner paths: `packages/content/src/beta-channels.ts`, `packages/content/test/**`, `packages/test-harness/src/channel-player.ts`, `packages/test-harness/src/experiments/beta-channels.ts`, `packages/test-harness/test/beta-channels.test.ts`, `packages/test-harness/test/channel-player.test.ts`, `docs/content-beta/channels-smoke.md` (append T361), `docs/content-beta/decisions.md` (append T361).

## Coordinator ruling (CTO, 2026-12-08)
M10 "chain build" means **owned stores added to a GT business**, one store per cluster it wants to serve, not one store replacing GT. The old `chain` arm stays as the negative control, renamed `replace-one` in output (keep accepting `chain` as an alias so old commands still run).

## Do
1. **Content:** one retail site per cluster (today: one per region, first cluster only). Keep the existing id `site_<regionId>` and values for the first cluster so old saves/commands still resolve; other clusters get `site_<clusterId>`, same region rent/capex/shelf/service, positioned at the cluster position but **not on top of an existing GT point** (offset if equal). Record in decisions.md (game assumption, to measure). Content tests: every cluster has exactly one site, ids unique, positions distinct from GT points.
2. **Harness arms** (`beta-channels`, paired with `gt-only` on the same seeds):
   - `gt-owned`: one cheapest unoccupied home-region site, GT retained, no online, channel mix 50/50 GT/owned after activation, no zero-GT caps; hire the extra staff the store needs (`staffRequired`) instead of taking route staff, and record wages.
   - `chain`: one site per cluster of the home region; GT retained until **all** chosen sites are OPEN and staffed, then 100 % owned and zero GT; hire staff for every site.
   - `hybrid`: as today but on top of `gt-owned` (GT kept), plus online where eligible.
3. **Rows:** per site and SKU per week: shelf stock, service-admitted packs, owned sales, store fixed cost, store wages; plus company profit, min cash, payback week, insolvency (most exist; add what is missing).
4. **Write each finished run's rows to disk as soon as it ends** + `--summarize <dir>...` to merge shards (Kaggle cuts at 12 h; data must survive). If T359/T360 already added a shared helper, reuse it; otherwise keep it local to this file.
5. Tests: arms command what they claim on a short fixture (4–8 weeks), staff hired not stolen, GT kept until all sites open, alias `chain`→`replace-one`, partial-write + merge.

## Hard limit from the user
Do **not** run `npm run experiment|sweep|plan|tune-npc`: the user's PC must stay free. Only `npm test -w @tc/content`, focused `npx vitest run <file>` and `npm run typecheck`. Write the Kaggle commands in channels-smoke.md (shard by seat: `--seats <id>`; one seat × 4 arms × 52 weeks should fit in < 6 h on 4 cores). Beta golden hashes may change because content changed: say so; the coordinator regenerates them.
