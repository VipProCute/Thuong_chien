# Beta map draft

| Item | Value / status | Source |
|---|---|---|
| Map identity | `map.id=an_phu`, name An Phú, `map.version=1`, fixed geometry | GDD §15 `map`:1235–1241; name from `packages/content/src/an-phu-m1.ts:5–10` |
| Beta region budget | 3–5; this draft lists 5 existing candidates, not 5 approved populated regions | GDD §15 `map.beta_region_count_range`:1240 |
| GDD-named region IDs | `industrial`, `residential`; three additional regions' canonical selection: to measure | GDD §15 `map.slice_regions`:1239 |
| Existing field names | Region `id`, `name`, `open`, `households`, `outletCount`, `weeklyRentVnd`; Cohort `regionId`, `clusterId`, `count`, `weeklyEnvelopeVnd`, `weeklyDemandUnits`; Role `baseWeeklyWageVnd`; root `logisticsPerPackVnd` | `packages/contracts/src/content.ts:10–23,46–55,123` |
| Geometry | Beta `width`, `height`, clusters, outlet positions and route distances: to measure; current M1 grid 1000 × 700 is not a GDD Beta specification | GDD §15:1238; `an-phu-m1.ts:9–10` |
| Missing data | `to measure`; locked M1 zero populations/outlets are placeholders, never Beta estimates | `docs/seed-rationale.md:589–606` |

## Region rows — 5 candidates

All Beta numeric columns remain open: the GDD supplies a region-count range and two slice IDs, not Beta household/outlet/rent/wage/route schedules. Three existing locked-region names/archetypes are explicitly carried as candidates only.

| `id` | `name` | Cohort archetypes | Beta `households` / cohort counts | Beta `outletCount` | Beta `weeklyRentVnd` | Beta wages VND/week | Beta logistics | Source / authority |
|---|---|---|---|---|---|---|---|---|
| industrial | Khu Công Nghiệp (Industrial Park) | Factory-gate and worker-dormitory households | to measure | to measure | to measure | to measure | to measure | GDD §15:1239,1316; M1 names/groups `an-phu-m1.ts:14–29,107–117,446–466` |
| residential | Khu Dân Cư (Residential Area) | Market-square and central-avenue households | to measure | to measure | to measure | to measure | to measure | GDD §15:1239,1316; M1 names/groups `an-phu-m1.ts:32–47,118–127,467–486` |
| central_market | Chợ Trung Tâm (Central Market), candidate | Market shoppers, central households, small traders; only display archetypes today | to measure | to measure | to measure | to measure | to measure | Not named in requested GDD sections; existing locked M1 row `an-phu-m1.ts:49–66` |
| new_urban | Đô Thị Mới (New Urban Area), candidate | Young families, apartment residents, service shops; only display archetypes today | to measure | to measure | to measure | to measure | to measure | Not named in requested GDD sections; existing locked M1 row `an-phu-m1.ts:68–85` |
| suburban | Ven Đô (Suburban Area), candidate | Suburban households, farming households, roadside shops; only display archetypes today | to measure | to measure | to measure | to measure | to measure | Not named in requested GDD sections; existing locked M1 row `an-phu-m1.ts:87–104` |

## Current M1 comparison — not Beta calibration

Source: `packages/content/src/an-phu-m1.ts:12–105`; current values supersede historical rationale rows. Rationale T57 (`docs/seed-rationale.md:119–128`) explains the quarter-size active catchments and reduced rents; T38b (`589–606`) labels locked-region groups as display-only assumptions.

| `id` | M1 `open` | M1 `households` | M1 `outletCount` | M1 `weeklyRentVnd` | M1 customer-group shares | Status |
|---|---|---|---|---|---|---|
| industrial | true | 4,600 | 6 | 1,050,000 | Factory gate 54.35%; dormitory 45.65% | Active M1 catchment, not whole district |
| residential | true | 5,000 | 6 | 875,000 | Market square 50%; central avenue 50% | Active M1 catchment, not whole district |
| central_market | false | 0 | 0 | 6,000,000 | Market shoppers 60%; central households 25%; traders 15% | Population/outlets are placeholders; groups and rent are assumptions |
| new_urban | false | 0 | 0 | 5,500,000 | Young families 60%; apartment residents 30%; service shops 10% | Population/outlets are placeholders; groups and rent are assumptions |
| suburban | false | 0 | 0 | 2,500,000 | Suburban households 70%; farming households 20%; roadside shops 10% | Population/outlets are placeholders; groups and rent are assumptions |

| M1 cohort `id` | `regionId` / `clusterId` | M1 `count` | M1 `weeklyEnvelopeVnd` by category | M1 `weeklyDemandUnits` by category | Source |
|---|---|---|---|---|---|
| cohort_ind_gate | industrial / ind_factory_gate | 2,500 | C01 50,000; C07 80,000; C06 35,000; C16 35,000 | C01 8; C07 6; C06 4; C16 14 | `an-phu-m1.ts:447–456` |
| cohort_ind_dorm | industrial / ind_worker_dorm | 2,100 | C01 50,000; C07 85,000; C06 30,000; C16 30,000 | C01 8; C07 7; C06 3; C16 12 | `an-phu-m1.ts:457–466` |
| cohort_res_market | residential / res_market_square | 2,500 | C01 60,000; C07 60,000; C06 50,000; C16 50,000 | C01 8; C07 4; C06 5; C16 18 | `an-phu-m1.ts:467–476` |
| cohort_res_avenue | residential / res_central_avenue | 2,500 | C01 60,000; C07 60,000; C06 55,000; C16 50,000 | C01 8; C07 4; C06 6; C16 18 | `an-phu-m1.ts:477–486` |

M1 demand units are category standard units, not purchase frequency or packs. No actual cohorts or clusters exist for the other three candidates; display groups are not quantified purchasing cohorts.

## Wages, logistics and channel seeds

| Parameter | GDD Beta source value | Current M1 comparison | Source / reason |
|---|---|---|---|
| Sales `baseWeeklyWageVnd` | to measure | 1,000,000 globally, not region-specific | `an-phu-m1.ts:637–642`; rationale T57:124 (game assumption) |
| Warehouse `baseWeeklyWageVnd` | to measure | 800,000 globally | `an-phu-m1.ts:643–647`; rationale T57:124 |
| Admin `baseWeeklyWageVnd` | to measure | 900,000 globally | `an-phu-m1.ts:648–652`; rationale T57:124 |
| Daily sales / warehouse / admin capacity | to measure | 8 outlets / 1,250 packs / 120 orders per staff member | `an-phu-m1.ts:637–652`; not measured Beta staff productivity |
| `logisticsPerPackVnd` | to measure by route, pack and handling | 100 globally | `an-phu-m1.ts:654`; rationale T57:126 (consolidated local-route assumption) |
| GT receivable term | Typical 7–14 days | 7 days | GDD §15 `market.channels.gt`:1305; `an-phu-m1.ts:129–242` |
| Residential / industrial online reach | 12% / 6% seed; other regions and category/cohort splits: to measure | No online channel seed in current content | GDD §4.12:399; §15 `online_reach_bps_seed`:1316 |
| Residential / industrial store-choice λ | 0.6 / 0.8; experiment 0.4–1.0; other regions: to measure | Not asserted as current runtime parameters | GDD §4.13:428 |
| Industrial / residential noodle-demand multiplier | 1.4 / 0.9; other regions: to measure | M1 explicit cohort demand shown above, not a general multiplier | GDD §4.13:430 |
| Online delivery waiting time | 1–3 days; penalty and route prices: to measure | No Beta inference from M1 logistics | GDD §4.12:399 |
| Owned store | DMS/ERP/TMS ≥2★; 7-day build; 60,000,000 VND capex; 6,000,000 VND weekly fixed cash cost, seed not region-specific rent | No owned-store population implied by M1 outlet rows | GDD §15 `market.channels.owned_store`:1306–1311 |

## Opening and map consistency

| Field / constraint | Value / unresolved item | Source |
|---|---|---|
| `startingCashVnd` | 500,000,000 VND | GDD §15 `player.cash_vnd`:1254 |
| `startingWarehouseCapacityUnits` | 12,000; SKU-volume conversion: to measure | GDD §15 `player.warehouse_capacity_units`:1255 |
| `startingWorkforce` | sales 2, warehouse 2, admin 1 | GDD §15 `player.roles`:1261–1264 |
| `startingOutletCount` | GDD 12 per starting company versus M1 6; Beta choice: to measure | GDD §15 `player.starting_outlets`:1256; `an-phu-m1.ts:657` |
| Opening industry | 1; duplicate industries allowed | GDD §15 `market`:1266–1267 |
| Region choice | Player chooses; shared regions allowed; map visible before industry; simultaneous reveal | GDD §15 `market.opening`:1268 |
| Opening inventory | Normalized by asset value across industries, SKU-specific quantities/costs/expiry: to measure | GDD §4.6:278; §15:1230 says scenario goods data still needed |
| Cohort totals | Per-region cohort `count` must sum to `households` | Existing `ContentSchema` `content.ts:162–163` |
| Outlet totals | Count fixed outlets through clusters; it must equal region `outletCount`; open region must have enough starting outlets | Existing `ContentSchema` `content.ts:159–165` |
| Beta region activation / cohort matrix | Each region's Beta `open` flag, counts, category budgets/demand, child/freezer eligibility, online access, category-specific price sensitivity for all active region × cohort × industry combinations: to measure | GDD §4.6:270,275,278; §4.12:399; existing `content.ts:46–52,180–183` |
| Supply / route matrix | Finite background supply, credit, shelf capacity, storage, supplier offers/capacity/lead time and volume-weighted logistics by region: to measure | GDD §4.6:278; §15:1272; existing `content.ts:24–28,39–45,66–70` |

Owner decisions and measurement requests: [gaps.md](gaps.md).
