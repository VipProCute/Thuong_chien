# M1 Economy Diagnosis (`an-phu-m1` / `sim-core`)

Script: `node packages/test-harness/src/experiments/economy.ts` (read-only diagnosis; no `sim-core`/`content`/`contracts` edits).

## 1. Cost Breakdown of the ~17M VND/Week Loss
- **Fixed payroll dominates:** `startingWorkforce` (`sales:2×4.0M + warehouse:2×3.2M + admin:1×3.6M` in `packages/content/src/an-phu-m1.ts:415-439`) charges **`18,000,000đ/week`** every week (`packages/sim-core/src/round.ts:159-163`).
- **Missing operating postings:** `rent` and `logistics` are **0đ** every week (`round.ts:174` sums them, `an-phu-m1.ts:19` sets `weeklyRentVnd: 4_200_000`, but `packages/sim-core/src/ledger/index.ts:33-38` defines no `rent`/`logistics` posting and `round.ts` never posts them). `spoilage`/`hiring`/`severance` are also `0đ`.
- **Gross profit is capped below payroll by two separate ceilings:**
  1. **Structural content ceiling (credit limit × 14d terms):** All 6 `industrial` outlets total `67,000,000đ` credit (`an-phu-m1.ts:78-132`) with `receivableDays: 14` (`round.ts:115-116,128,144`). Across *all* suppliers combined, max credit turnover is **`33,500,000đ/week`**. At 28–30% C07 wholesale margin (`an-phu-m1.ts:247-271,341-356`), **max possible gross profit for the entire region is `~10.0Mđ/week < 18.0Mđ` wages** (and `residential` `92M / 2wk = 46M/wk` at 20–25% margin yields `~9.2–11.5Mđ/week < 18Mđ`).
  2. **Actual throughput collapse (100–800 packs/week = `0.03–2.40Mđ` GP):** Demand in `industrial` is `118,800` C07 units/week (`an-phu-m1.ts:378-395`), yet W01–W12 revenue averages only `~2.3Mđ/week`. Even when the player holds `1,407` cups in warehouse (W05–W06), only `9` cups deliver in W06 (`90,000đ` rev, `27,000đ` GP, `-17,973,000đ` profit).

## 2. Why Alerts Are Always Empty (`alerts = 0`)
Out of 7 enum values in `AlertKindSchema` (`packages/contracts/src/report.ts:7`), **6 have no rule at all** in `packages/sim-core/src/round.ts:176`:
- `CASH_SHORTFALL` (`round.ts:163,176`): Only fires when `wageShortfall > 0` (`cash < 18,000,000đ` on Day 7). Player starts with `500,000,000đ` (`an-phu-m1.ts:432`) and ends W12 at `288,380,000đ`, so it never fires.
- `STOCKOUT` (`round.ts:66,134,171`): `totals` initializes `stockout: 0` and reads `t.stockout` at line 171, but **never increments it**; `sellOutDay(...).unmet` (`round.ts:134`) is discarded. Seed 1 had `7/7` zero-shelf days and `179k–273k` unmet `industrial` units every week, yet `stockoutDays = 0` and 0 alerts.
- `RECEIVABLE_DUE`, `LOW_STOCK`, `DELIVERY_LIMIT`, `CAPACITY`, `EXPIRY`: **No generator logic exists** in `round.ts:176` (despite `receivablesOpen` reaching `12,000,000đ` in W04 and warehouse hitting `0` in W01–W05).

## 3. Share Swings (390 → 7831 bps): Real Stock-outs + Stale Order Choking, Not Just Noise
- **Not RNG allocation noise:** Rivals (`cost_leader=1,908,000đ`, `coverage_builder=276,000đ`, `digital_optimizer=230,000đ`) are flat from W02–W12. The swing comes from `player` shelf sales jumping `1.09M → 8.72M → 2.10M → 0.098M → 3.40Mđ`:
  - **W01–W04 warehouse stock-outs (`playerCommands` lag):** `match.ts:37-43` skips POs when `stock >= weeklyUse` (`100 >= 100` in W01 → 0 PO), ignores `pack`/`box` (`opening=0`), and doubles `prevDelivered` (`200 → 400 → 800 → 1600`) with a 3-day lead time (`an-phu-m1.ts:344`), emptying warehouse mid-week (`actualZeroWhDays` = 3,7,6,5 in W01–W04).
  - **W05–W12 weekly `salesByDay` wipe + stale `gtOrders` choking:** `round.ts:84-85` resets `salesByDay = []` each week, forcing `outletReorderDay` (`packages/sim-core/src/market/reorder.ts:59-61`) back to `TRIAL_PACKS = 1` every Day 1. Meanwhile `round.ts:143` emits offers for `0`-stock SKUs; `cost_leader` (`packages/sim-core/src/npc/index.ts:78,102-121`) undercuts at `95–97%` on all SKUs, caps deliveries via `SET_GT_DELIVERY_LIMIT`, and leaves hundreds of unfulfilled `gtOrders` in `state.gtOrders` (`round.ts:133` only drops `remainingQty === 0`). Because `reorder.ts:52,63` counts `onOrder` across all suppliers, stale `cost_leader` orders block `ind_dorm` (and W06 `ind_gate`) from ordering from `player` (`9` cups in W06 = `390 bps`), while global denominator `totalShelfValue` (`round.ts:140,167`) mixes `C01` and `C07`.

## 4. Measured Output (`node packages/test-harness/src/experiments/economy.ts`)
Seed 1 player breakdown (selected weeks showing full cycle; all 12 weeks have `log=0 rent=0 other=0 alerts=0 reportStockout=0 actualZeroShelf=7/7`):
```text
W01 | deliv=100 sold=100 | rev=1000000 cogs=700000 gp=300000 wages=18000000 | profit=-17700000 cash=482000000 | share=3615bps | zeroWh=3/7 unmet=198636
W04 | deliv=800 sold=800 | rev=8000000 cogs=5600000 gp=2400000 wages=18000000 | profit=-15600000 cash=421200000 | share=7831bps | zeroWh=5/7 unmet=179061
W05 | deliv=193 sold=193 | rev=1930000 cogs=1351000 gp=579000 wages=18000000 | profit=-17421000 cash=396000000 | share=4656bps | zeroWh=3/7 whEnd=1407
W06 | deliv=9   sold=9   | rev=90000   cogs=63000   gp=27000  wages=18000000 | profit=-17973000 cash=386000000 | share=390bps  | zeroWh=0/7 whEnd=1398
W08 | deliv=312 sold=312 | rev=3120000 cogs=2184000 gp=936000 wages=18000000 | profit=-17064000 cash=352020000 | share=5848bps | zeroWh=0/7 whEnd=892
W12 | deliv=312 sold=312 | rev=3120000 cogs=2184000 gp=936000 wages=18000000 | profit=-17064000 cash=288380000 | share=5848bps | zeroWh=0/7 whEnd=146
```
50-seed benchmark (seeds `1..50`, `12` weeks = `600` player-weeks per policy):
```text
current script:                         median_weekly_profit=-17428500 mean=-17285075 median_rev=1905000 median_share=4153bps median_W12_cash=287303500
price index 100% + PO to 7 days cover:  median_weekly_profit=-17670000 mean=-17310750 median_rev=1100000 median_share=3032bps median_W12_cash=273391500
price index 95% + PO to 14 days cover:  median_weekly_profit=-17515000 mean=-16950257 median_rev=1857250 median_share=4237bps median_W12_cash=253377000
```
*(95% + 14d matches `cost_leader` floor and lifts max-week profit to `-12.81M`, but `cost_leader`'s permanent 1-pack `box`/`pack` `gtOrders` still block those SKUs at 100% and drain cash into stranded warehouse stock.)*

## 5. Ranked Concrete Fixes
| Rank | Kind | Change (where) | Expected Effect (bounded by measured data) | GDD Ref | Risk |
|---:|---|---|---|---|---|
| 1 | **Balance** (`an-phu-m1.ts:78-188,415-439`) | Raise outlet `creditLimitVnd` 3–4× (e.g. 30–60M/outlet) or shorten `receivableDays` (`7–10d`), and scale `startingWorkforce` wages/headcount so `33.5M/wk` credit cap rises above `~100–134M/wk` (`>28M/wk` GP capacity vs `18M` wages + `4.2M` rent). | Removes the hard `33.5M/wk` wholesale turnover cap so a stocked player can exceed `18M/wk` payroll and turn profitable. | §4.1, §4.4 (234), §4.10 | Too-high credit removes working-capital tension; check `validate` & UI cash flow. |
| 2 | **Code bug** (`round.ts:84-85,133,143`) | Persist rolling 7-day `salesByDay` in `MatchState`, expire unfulfilled `gtOrders` after `1–2` days, and stop emitting `offers` (`round.ts:143`) for SKUs with 0 stock & 0 incoming POs. | Stops W06-style demand resets (`TRIAL_PACKS=1`), unblocks `box`/`pack` and `ind_dorm` from phantom NPC `gtOrders`, eliminates artificial share collapses. | §4.3 (225,228), §4.10 | Persisting `recentSales` in `MatchState` requires a `contracts` schema bump. |
| 3 | **Code bug** (`round.ts:66,134,171,176`) | Increment `t.stockout` from `sellOutDay(...).unmet`, and implement top-3 ranked alerts in `round.ts:176` for `STOCKOUT`, `LOW_STOCK` (cover < leadTime), `RECEIVABLE_DUE`, `CAPACITY`, `EXPIRY`, `DELIVERY_LIMIT`, `CASH_SHORTFALL`. | Replaces empty `alerts=0` and zeroed `stockoutDays` with actionable weekly alerts matching DMS/Report UI. | §2.1 (114), §2.2 (125), §11.2 | Needs deterministic tie-break order in `round.ts:176` to preserve replay hash stability. |
| 4 | **Code bug** (`round.ts:140,167`) | Compute DMS `marketShareBps` per `(categoryId, regionId)` (keeping global value share only if needed at match end), and check `wholesalePrice` vs `SET_PRICE` (`round.ts:14` currently ignores `company.policies.prices`!). | Prevents `C01` rivals in `residential` from distorting `C07` `industrial` market share; makes SKU-level price edits effective. | §4.2 (217), §3.1 (143) | Breaks `acceptance.test.ts` exact bps expectations if existing tests assert cross-category denominator. |
| 5 | **Code bug** (`round.ts:159-165`, `ledger/index.ts`) | Post `weeklyRentVnd` (`an-phu-m1.ts:19`) to `'rent'` and delivery cost to `'logistics'` (once defined in content). | Aligns P&L with GDD §2.2/§4.4 so profit isn't overstated once revenue scales up. | §2.2 (125), §4.4 (233) | Increases weekly fixed burn by `4.2Mđ` (`industrial`), requiring Rank #1 balance adjustment first. |
| 6 | **Balance** (`an-phu-m1.ts:440-445`, `match.ts:37-43`) | Seed W01 `startingInventory` across all 3 category SKUs (`>1` day cover, e.g. 300–500 packs) and seed `playerCommands` to order in W01 (`stock < target` across all SKUs). | Eliminates W01–W04 warehouse starvation and lets `c07_noodle_pack`/`box` enter shelf mix in Week 1. | §4.1 (191), §12.3 | Modifies fixture expectations in `acceptance.test.ts:59,76` if `startingInventory` changes. |
