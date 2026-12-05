# T341 — channel-build smoke (M10 / B-10)

## Configuration and interpretation

- One paired seed (`1`), 52 weeks, Beta content, seven `utility-v3` NPCs, `logit-v3`, integer prices, neutral capacity, v2 state/scoring. Events/seasons/risks off to isolate channels.
- Default seats: the first offered region for each of **C10, C11, C15, C07**, taken from `eligibleSeats`. **C07** is the suitable ambient/large-pack online comparison. The brief's C06/C14 suggestion conflicts with the contract and O03: both categories are explicitly online-excluded. No eligibility override is used.
- All arms use the shared `servicePlayer` algorithm at **p100-c14**, with the existing `channelPlayer` prerequisite-tech buyer. The GT control also buys those prerequisites (DMS/ERP/TMS2 and CRM1 where online-eligible), so this isolates channel decisions rather than comparing channel+tech against no-tech. Actual available cash changes later PO amounts and purchases.
- **GT-only:** never opens an extra channel. **Chain:** cheapest compatible staffed regional site, then 100% owned allocation and explicit zero GT delivery limits after activation (GT before activation; existing third-party shelf stock may still sell out). **Hybrid:** same site, marketplace and D2C when allowed; equal GT/owned/eligible-online shares. Publicly occupied sites are excluded before reserving capex. This reuses the existing one-site policy, not an optimized multi-store network.
- Hybrid equal shares are the **commanded mix weights**, not guaranteed realized throughput: the engine serves signed GT commitments before owned/online stock and picking. No market/capacity behavior is changed by this experiment.
- Unlock = actual first OPEN activation week, not signing or theoretical gate week. Unopened = `null`. The CSVs retain weekly profit, cumulative investment/fees/contribution, earliest minimum cash, unlocks, bankruptcy and state hashes.
- Minimum cash includes initial cash (week 0) and daily closing cash reconstructed from the ledger, reconciled to weekly engine cash. It is not an intraday liquidity bound.
- Profit is ledger P&L (including online setup and tech upkeep; fixed/tech purchases remain assets). Channel capex is site capex plus online setup. Fees include site rent/other fixed costs, online fixed and per-order fees, net of refunds; setup is reported under capex, not charged twice in fees.
- Payback = first OPEN week in which cumulative owned+online contribution covers cumulative channel capex. Contribution deducts COGS, channel fees, store fixed costs and owned spoilage; excludes setup (already in capex), shared payroll/logistics and prerequisite tech. Tech spend/fees are separate diagnostics. Earlier recovery remains recorded after a later loss. No opening/no recovery = `null`, not week 53 or zero.
- Viable share uses exactly profit > 0 and no canonical sticky insolvency. **Realized-build counts are separate**: a profitable arm that never opened its intended channels is not M10 build evidence. Hybrid realization requires owned plus at least one online channel where online is eligible (owned suffices for excluded C15); an online opening alone does not prove online sales/profitability.
- Paired wins compare total net profit strictly against GT at the same seed/seat, with ties in the denominator. Wilson 95% intervals are per-seat seed diagnostics; `ALL` pools correlated seats and is descriptive, not independent-seed inference. Payback medians condition on recovery.

## Local run

```sh
npm run experiment -w packages/test-harness -- beta-channels --seeds 1
```

Completed on **2026-12-05**, base revision `29fdf90`, contracts `0.12.8`, Node `v25.0.0`, four workers; **2,357,539 ms (39.29 minutes)**. Summary line: `beta-channels: 1 seeds, 4 seats, 12 runs, 624 weekly traces`. Exit 0 means the experiment completed, **not** that M10/B-10 passed. Earlier interrupted development runs are not used as evidence.

Effective content SHA-256: `4ca00f209395ddd78943137ce5a5394b5d5819c4c43b55c036870aca3dcbc8e7`.

### Seed 1, W52 outcomes

All four seats are in **industrial**. Money is integer VND. `Cash @ W` is the earliest daily-closing minimum and its week. GT unlocks in W1 for every arm; marketplace never opened in any run. `null` means unopened/unrecovered, not zero.

| Category | Arm | Net profit VND | Minimum cash VND @ W | Owned / D2C unlock W | Channel capex VND | Channel fees VND | Payback W | Bankrupt | V2 score / rank |
|---|---|---:|---:|---|---:|---:|---|---|---|
| C10 | GT-only | -384,877,166 | 0 @ 18 | null / null | 0 | 0 | null | yes | 1,416 / 8 |
| C10 | Chain | -631,281,726 | 0 @ 31 | 13 / null | 60,000,000 | 240,000,000 | null | yes | 1,252 / 8 |
| C10 | Hybrid | -527,953,392 | 0 @ 34 | null / 4 | 20,000,000 | 98,000,000 | null | yes | 1,284 / 8 |
| C11 | GT-only | 321,939,516 | 43,556,220 @ 2 | null / null | 0 | 0 | null | no | 7,361 / 8 |
| C11 | Chain | -511,859,444 | 0 @ 13 | 11 / null | 60,000,000 | 252,000,000 | null | yes | 1,369 / 8 |
| C11 | Hybrid | -651,159,924 | 0 @ 13 | 11 / 4 | 80,000,000 | 350,000,000 | null | yes | 1,347 / 8 |
| C15 | GT-only | 1,350,573,236 | 25,030,836 @ 6 | null / null | 0 | 0 | null | no | 18,230 / 1 |
| C15 | Chain | -737,164,604 | 0 @ 25 | 11 / null | 60,000,000 | 252,000,000 | null | yes | 2,594 / 8 |
| C15 | Hybrid | -848,073,764 | 0 @ 19 | 11 / null | 60,000,000 | 252,000,000 | null | yes | 1,903 / 8 |
| C07 | GT-only | 336,820,392 | 294,064,612 @ 9 | null / null | 0 | 0 | null | no | 7,349 / 8 |
| C07 | Chain | -615,094,648 | 0 @ 27 | 11 / null | 60,000,000 | 252,000,000 | null | yes | 1,337 / 8 |
| C07 | Hybrid | -735,279,860 | 0 @ 23 | 11 / 4 | 80,000,000 | 350,000,000 | null | yes | 1,311 / 8 |

### Per-arm smoke summary (four correlated seat observations, one seed)

| Arm | Median profit VND | P10 profit VND | P90 profit VND | Viable | Intended build realized | Median payback | Paired wins vs GT | Wilson 95% (descriptive pooled seats) |
|---|---:|---:|---:|---|---|---|---|---|
| GT-only | 329,379,954 | -384,877,166 | 1,350,573,236 | 3/4 (75%) | 4/4 | null | control | n/a |
| Chain | -623,188,187 | -737,164,604 | -511,859,444 | 0/4 (0%) | 4/4 | null | 0/4 (0%) | [0%, 48.99%] |
| Hybrid | -693,219,892 | -848,073,764 | -527,953,392 | 0/4 (0%) | 3/4 | null | 0/4 (0%) | [0%, 48.99%] |

For **each seat**, chain and hybrid have 0/1 paired wins; their seed-based Wilson 95% interval is **[0%, 79.35%]**. Per-seat median/P10/P90 all equal that arm's single profit shown above. Neither these very wide intervals nor the pooled seat interval establish a release balance result.

### Why the builds fail in this smoke (not a tuning change)

- **Store gates were reachable:** all chain arms signed one site, with no unsigned/lost bids. Owned activation was W11, except C10 W13. All terminal equipped portfolios retained DMS2/ERP2/TMS2, plus CRM1 in C10/C11/C07. These are equipped-star diagnostics, not a claim that effects remained unsuspended after insolvency.
- **Fixed store cost exceeds measured contribution:** each site costs **60M** to open and **6M/week** thereafter. Chain fees were **240M–252M**; chain channel contribution after those costs was **−120,341,004 (C10), −89,762,240 (C11), −134,853,920 (C15), −157,006,240 VND (C07)**. Even before recovering capex, the store contribution is negative. All four chain arms exhausted cash and became canonically insolvent. Hybrid channel contribution was also negative: **−98M, −210,464,880, −264,294,920, −268,460,670 VND** respectively. No payback crossing occurred in the weekly traces.
- **Online is blocked, not economically calibrated:** C10/C11/C07 hybrid activated D2C in W4, but all marketplace opening attempts were rejected for `Unresolved online content: weeklyFixedVnd`, and online mixes were rejected for `Online fulfilment content is unresolved`. Each paid **20M setup + 49 × 2M weekly fees = 118M VND**, with **zero completed online orders and −118M online contribution**. C10 hybrid never opened its store and is not a realized hybrid build. C15 correctly made no online opening attempt. **No suitable-category online profitability or small-order freight-loss evidence was produced.** Zero small-order loss counts with zero orders do not satisfy B-10.
- **Prerequisite cost is visible in the control:** every eligible-category arm bought **195M** of tech assets; C15 bought **180M**. GT-only tech fees were **147.8M (C10), 161M (C11), 146M (C15), 161M VND (C07)**. C10 GT-only itself lost money and became insolvent; this is not a no-tech GT viability benchmark. No grants or cross-arm cash compensation were used.
- **Scope of the conclusion:** this policy/seed/seat sample provides **no viable chain or hybrid observation** and leaves M10 unproven. It does not prove that no other seed, region, multi-site strategy or operating policy can work. B-10 remains blocked by production null costs; no engine, contracts, content or gate status was changed to rescue the result.

Artifacts (generated, not committed): `packages/test-harness/results/beta-channels/{rows.csv,weekly.csv,summary.json,manifest.json}`. The manifest retains effective config, exact seeds/seats, content hash, harness source hashes, git revision and contracts version.

## Online content blockers

Production marketplace `weeklyFixedVnd` is `null`; both online channels' packing, seller shipping, returns, marketing and delivery fields remain `null`; D2C COD fields are also unresolved. These are **unknown**, never zero. The experiment records authoritative command rejection reasons and never replaces them with unit-test terms.

Small-order measurement uses completed one-pack online orders, snapshot COGS including lot remainder, and actual fulfilment fees; returned orders exclude refunded platform/payment fees. An absent order/loss example is `null`, not evidence that freight is free or that online is profitable. The focused test has synthetic, explicitly test-only terms to prove loss arithmetic; that is not production B-10 economic evidence.

## Local verification

- `npm test -w @tc/test-harness -- test/beta-channels.test.ts`: `Test Files 1 passed (1)`; `Tests 10 passed (10)` (108.59 s). Covers 1 seed × 4 weeks for all arms, shared service/pricing, gated channel mixes, real CRM offers, payback censoring, one-pack freight/COGS arithmetic, summary counts/percentiles/Wilson bounds and missing-pair rejection. Additional resolver proof checks zero GT shipment with positive owned stock after chain activation; occupied-site regression checks no phantom operating-cash reservation.
- `npm test -w @tc/test-harness -- test/channel-player.test.ts`: `Test Files 1 passed (1)`; `Tests 12 passed (12)` (10.47 s). Existing default callers retain their behavior.
- Root `npm run typecheck`: **exit 0**, all seven workspaces completed without diagnostics. An earlier attempt hit its 10-minute limit under concurrent smoke load; the longer rerun completed.

## Coordinator / Kaggle follow-up (not run locally)

From the repository root in the prepared Kaggle environment with dependencies already installed:

```sh
npm run experiment -w packages/test-harness -- beta-channels --seeds 20 --seed-from 1 --seats default --output-dir /kaggle/working/beta-channels-20
```

For an explicit offered-seat list, use comma-separated IDs, e.g. `--seats industrial-C10,industrial-C11,industrial-C15,industrial-C07` if those IDs remain offered in that content version. The CLI uses up to four worker threads by default; `TC_THREADS` overrides the worker count. Shard disjoint seed ranges/output directories across Kaggle jobs if needed, preserving each seed's complete three-arm pairing. Run the 20+ seed confirmation **after online content is resolved**; repeating null-blocked dispatch cannot establish B-10. No engine/content tuning or gate-status edits belong to T341.
