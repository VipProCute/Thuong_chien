# Beta industries and goods draft

| Convention | Meaning |
|---|---|
| Primary source | [GDD v1.3](../Thuong_Chien_Online_GDD_TDD_v1.3_Final.md), sections and line ranges below |
| Status | Documentation input to the Beta contract freeze; not executable content or approved calibration |
| Missing value | `to measure`; qualitative descriptions do not establish numeric rates |
| Units | Integer VND per sale pack; integer packs; β is dimensionless, not an observed elasticity |
| Field names | Existing `Category.id`, `Category.standardUnit`, `Category.storage`, `Sku.id`, `categoryId`, `pack.label`, `pack.standardUnits`, `pack.capacityUnits`, `wholesalePriceVnd`, `shelfPriceVnd`, `expiryDays`; see `packages/contracts/src/content.ts:29–50` |
| Standard units | Beta `Category.standardUnit` and per-use comparison-unit choices: to measure for every industry; heterogeneous uses must not inherit one interchangeable unit merely because they share an industry |
| Season field mapping | Exact Beta `seasons[].fromWeek`, `toWeek`, `scope` and numeric `effects` by industry: to measure; qualitative seasonality below is not a populated season record |
| IDs | C01–C20 are GDD IDs. Eleven matching M1 goods IDs are reused as references; other goods IDs below are draft slugs, not new canonical IDs |
| SKU counts | §4.6: 20 industries × 3 illustrative goods = **60 goods SKUs**. §15: **76 technology SKUs** generated from vendor × family; those are not 76 goods. M1's extra noodle carton is a separate comparator below. C21 is LATER, excluded (§4.12:413) |
| Per-SKU inheritance | Join every goods row to its `categoryId` profile below for GT margin, consumer β, purchase frequency, seasonality and buyer cohorts. No SKU-specific numeric override is supplied by the GDD |
| Price authority | All 60 goods' Beta prices and shelf lives remain `to measure`: the requested GDD sections do not supply these SKU-level numbers. M1 values below are comparison data only |

## Industry profiles — 20 rows

Numeric GT margins and β below come only from §4.13:419–430; their application to each SKU is a category seed, not a measured SKU estimate. `handling`, `network` and `occasion` follow §15 `market.category_profiles` (1278–1298). Buyer descriptions follow §4.6, not a quantified cohort assignment.

| `id` | Industry | `handling` / `network` / `occasion` | GT outlet margin seed | Consumer β seed | Purchase frequency | Seasonality | Cohorts that buy it | Sources |
|---|---|---|---|---|---|---|---|---|
| C01 | Bottled drinking water | ambient / everyday_gt / thirst | 15% | 3.0 | On-the-go singles and household multipacks; numeric frequency: to measure | Local heat increases demand; dates/multipliers: to measure | Travelers/on-the-go buyers; home-use households; numeric membership: to measure | §4.6:257; §4.13:421,429; §15:1279 |
| C02 | Ready-to-drink refreshments | ambient / everyday_gt / refreshment | to measure | to measure | Refreshment occasions; numeric frequency: to measure | Pre-holiday stocking mentioned; dates/multipliers: to measure | Immediate-consumption buyers who value chilled stock; numeric membership: to measure | §4.6:258; §15:1280 |
| C03 | At-home coffee | ambient / coffee_tea / home_coffee | to measure | to measure | Habitual repeat use; numeric frequency: to measure | to measure | Regular coffee households and trial-pack buyers; numeric membership: to measure | §4.6:259; §15:1281 |
| C04 | Dry and bagged tea | ambient / coffee_tea / tea_or_gift | to measure | to measure | Everyday and gift occasions differ; numeric frequency: to measure | Gift packs before Tết; dates/multipliers: to measure | Everyday tea households and gift buyers; numeric membership: to measure | §4.6:260; §15:1282 |
| C05 | UHT milk and boxed nutritional drinks | ambient / family_grocery / family_nutrition | to measure | to measure | Recurring household purchases by pack size; numeric frequency: to measure | to measure | Families and stock-up buyers; numeric membership: to measure | §4.6:261; §15:1283 |
| C06 | Chilled yogurt and fermented milk | chilled / family_grocery / chilled_snack | 15% | 1.5 | Relatively fast repeat; numeric frequency: to measure | to measure | Repeat buyers at outlets with adequate refrigeration; numeric membership: to measure | §4.6:262; §4.13:423,429; §15:1284 |
| C07 | Instant noodles, phở and rice noodles | ambient / everyday_gt / quick_meal | 8–10% | 2.5 | About 81 packs/person/year ≈1.6/person/week; industrial ×1.4, residential ×0.9; household conversion: to measure | Stock-up spikes and later slowdown; dates/multipliers: to measure | Stock-up households and quick-meal/shift workers; numeric membership: to measure | §4.6:263; §4.13:422,429–430; §15:1285 |
| C08 | Packaged rice | ambient / family_grocery / staple_meal | to measure | to measure | Household meals; numeric frequency: to measure | to measure | Family households; smaller premium specialty-rice segment; numeric membership: to measure | §4.6:264; §15:1286 |
| C09 | Sauces and seasonings | ambient / family_grocery / seasoning | to measure | to measure | A bottle lasts many days; numeric frequency: to measure | to measure | Cooking households with regional flavor preferences; numeric membership: to measure | §4.6:265; §15:1287 |
| C10 | Cooking oil | ambient / family_grocery / cooking_oil | to measure | to measure | Cooking use, constrained upfront spending; numeric frequency: to measure | to measure | Cooking households comparing price/liter and cash outlay; numeric membership: to measure | §4.6:266; §15:1288 |
| C11 | Canned and ambient preserved food | ambient / everyday_gt / pantry_protein | to measure | to measure | Stock-up or quick meals; numeric frequency: to measure | Post-stock-up demand drop mentioned; dates/multipliers: to measure | Pantry and quick-meal households; numeric membership: to measure | §4.6:267; §15:1289 |
| C12 | Biscuits, confectionery and gifts | ambient / snack_gift / snack_or_gift | to measure | to measure | Everyday snack vs gift occasions; numeric frequency: to measure | Tết gifts, post-gift markdown risk; dates/multipliers: to measure | Everyday snack households and gift buyers; numeric membership: to measure | §4.6:268; §15:1290 |
| C13 | Packaged snacks | ambient / snack_gift / impulse_snack | to measure | to measure | Impulse purchases; numeric frequency: to measure | to measure | Impulse shoppers at outlets; numeric membership: to measure | §4.6:269; §15:1291 |
| C14 | Frozen food | frozen / family_grocery / frozen_meal | to measure | to measure | Meal occasions; numeric frequency: to measure | to measure | Households with freezer access; numeric membership: to measure | §4.6:270; §15:1292 |
| C15 | Packaged fresh produce | fresh / family_grocery / fresh_meal | to measure | to measure | Frequent; numeric frequency: to measure | to measure | Fresh-food buyers; numeric membership: to measure | §4.6:271; §15:1293 |
| C16 | Laundry care | ambient / household / laundry | 18% | 2.0 | Large packs stockpiled across weeks; numeric frequency: to measure | Promotion pulls future demand forward; seasonal dates/multipliers: to measure | Households with habitual scent preferences; numeric membership: to measure | §4.6:272; §4.13:424,429; §15:1294 |
| C17 | Dishwashing and household cleaning | ambient / household / cleaning | to measure | to measure | Replenish when empty by use case; numeric frequency: to measure | to measure | Households doing the corresponding cleaning task; numeric membership: to measure | §4.6:273; §15:1295 |
| C18 | Hair and body care | ambient / personal_care / personal_care | to measure | to measure | Sachet trial then experiential repeat; numeric frequency: to measure | to measure | Trial buyers and specialized-care buyers; numeric membership: to measure | §4.6:274; §15:1296 |
| C19 | Baby diapers and wet wipes | ambient / baby_care / baby_care | to measure | to measure | Repeat and urgent purchases, correct size required; numeric frequency: to measure | to measure | Only households with eligible young children; numeric membership: to measure | §4.6:275; §15:1297 |
| C20 | Household paper | ambient / household / paper_use | to measure | to measure | Stock-up constrained by home storage; numeric frequency: to measure | to measure | Households with appropriate storage space; numeric membership: to measure | §4.6:276; §15:1298 |

## Goods SKU rows — 60 illustrative entries

Each row inherits its category's GT margin, β, frequency, seasonality and buyers from the preceding table. The source column supports the name/pack only; it does not assert that missing price or expiry values are in that source. Only the physical sizes expressly given in §4.6 are retained. Existing M1 gram/ml sizes and multipack counts are not silently promoted to Beta.

| `categoryId` | `id` (existing or draft) | Name | `pack.label` from GDD | `pack.standardUnits` | `pack.capacityUnits` | `wholesalePriceVnd` | `shelfPriceVnd` | `expiryDays` | Category profile / source |
|---|---|---|---|---|---|---|---|---|---|
| C01 | c01_water_500ml | Small bottled water | 500 ml bottle | to measure | to measure | to measure | to measure | to measure | C01; §4.6:257 |
| C01 | c01_water_1500ml | Large bottled water | 1.5 liter bottle | to measure | to measure | to measure | to measure | to measure | C01; §4.6:257 |
| C01 | c01_water_pack6 | Small-bottle multipack | Small-bottle pack; count: to measure (M1 ID implies 6 only) | to measure | to measure | to measure | to measure | to measure | C01; §4.6:257 |
| C02 | c02_bottled_tea | Bottled tea | Bottle; size: to measure | to measure | to measure | to measure | to measure | to measure | C02; §4.6:258 |
| C02 | c02_carbonated_drink | Carbonated drink | to measure | to measure | to measure | to measure | to measure | to measure | C02; §4.6:258 |
| C02 | c02_boxed_juice | Boxed fruit juice | Box; size: to measure | to measure | to measure | to measure | to measure | to measure | C02; §4.6:258 |
| C03 | c03_instant_coffee | Instant coffee sachet | Sachet; size: to measure | to measure | to measure | to measure | to measure | to measure | C03; §4.6:259 |
| C03 | c03_ground_coffee | Ground coffee for phin brewing | to measure | to measure | to measure | to measure | to measure | to measure | C03; §4.6:259 |
| C03 | c03_filter_coffee | Filter-bag coffee | Filter bag; size: to measure | to measure | to measure | to measure | to measure | to measure | C03; §4.6:259 |
| C04 | c04_loose_tea | Loose-leaf tea | to measure | to measure | to measure | to measure | to measure | to measure | C04; §4.6:260 |
| C04 | c04_tea_bags | Tea bags | Tea bag; count/size: to measure | to measure | to measure | to measure | to measure | to measure | C04; §4.6:260 |
| C04 | c04_tea_gift_box | Tea gift box | Gift box; size: to measure | to measure | to measure | to measure | to measure | to measure | C04; §4.6:260 |
| C05 | c05_small_unsweetened_milk | Small unsweetened milk carton | Small carton; size: to measure | to measure | to measure | to measure | to measure | to measure | C05; §4.6:261 |
| C05 | c05_large_milk | Large milk carton | Large carton; size: to measure | to measure | to measure | to measure | to measure | to measure | C05; §4.6:261 |
| C05 | c05_nut_milk_pack | Nut-milk multipack | Multipack; count/size: to measure | to measure | to measure | to measure | to measure | to measure | C05; §4.6:261 |
| C06 | c06_yogurt_single | Single yogurt pot | Single pot; size: to measure | to measure | to measure | to measure | to measure | to measure | C06; §4.6:262 |
| C06 | c06_yogurt_pack4 | Yogurt-pot multipack | Multipack; count: to measure (M1 ID implies 4 only) | to measure | to measure | to measure | to measure | to measure | C06; §4.6:262 |
| C06 | c06_probiotic_drink | Chilled live-culture drink | Bottle; size: to measure | to measure | to measure | to measure | to measure | to measure | C06; §4.6:262 |
| C07 | c07_noodle_pack | Instant noodle packet | Packet; size: to measure | to measure | to measure | to measure | to measure | to measure | C07; §4.6:263 |
| C07 | c07_noodle_cup | Instant noodle cup | Cup; size: to measure | to measure | to measure | to measure | to measure | to measure | C07; §4.6:263 |
| C07 | c07_pho_pack | Instant phở packet | Packet; size: to measure | to measure | to measure | to measure | to measure | to measure | C07; §4.6:263 |
| C08 | c08_rice_5kg | Standard rice | 5 kg bag | to measure | to measure | to measure | to measure | to measure | C08; §4.6:264 |
| C08 | c08_fragrant_rice_2kg | Fragrant rice | 2 kg bag | to measure | to measure | to measure | to measure | to measure | C08; §4.6:264 |
| C08 | c08_brown_rice_1kg | Brown rice | 1 kg bag | to measure | to measure | to measure | to measure | to measure | C08; §4.6:264 |
| C09 | c09_fish_sauce | Fish sauce | Bottle; size: to measure | to measure | to measure | to measure | to measure | to measure | C09; §4.6:265 |
| C09 | c09_soy_sauce | Soy sauce | Bottle; size: to measure | to measure | to measure | to measure | to measure | to measure | C09; §4.6:265 |
| C09 | c09_seasoning_granules | Seasoning granules | to measure | to measure | to measure | to measure | to measure | to measure | C09; §4.6:265 |
| C10 | c10_oil_400ml | Small cooking oil | 400 ml bottle | to measure | to measure | to measure | to measure | to measure | C10; §4.6:266 |
| C10 | c10_oil_1l | Standard cooking oil | 1 liter bottle | to measure | to measure | to measure | to measure | to measure | C10; §4.6:266 |
| C10 | c10_oil_2l | Large cooking oil | 2 liter container | to measure | to measure | to measure | to measure | to measure | C10; §4.6:266 |
| C11 | c11_canned_fish | Canned fish | Can; size: to measure | to measure | to measure | to measure | to measure | to measure | C11; §4.6:267 |
| C11 | c11_canned_meat | Canned meat | Can; size: to measure | to measure | to measure | to measure | to measure | to measure | C11; §4.6:267 |
| C11 | c11_canned_beans | Canned beans | Can; size: to measure | to measure | to measure | to measure | to measure | to measure | C11; §4.6:267 |
| C12 | c12_biscuit_packet | Biscuit packet | Packet; size: to measure | to measure | to measure | to measure | to measure | to measure | C12; §4.6:268 |
| C12 | c12_candy_bag | Candy bag | Bag; size: to measure | to measure | to measure | to measure | to measure | to measure | C12; §4.6:268 |
| C12 | c12_biscuit_gift_box | Biscuit gift box | Gift box; size: to measure | to measure | to measure | to measure | to measure | to measure | C12; §4.6:268 |
| C13 | c13_potato_snack | Potato snack | to measure | to measure | to measure | to measure | to measure | to measure | C13; §4.6:269 |
| C13 | c13_savory_rice_cracker | Savory rice cracker | to measure | to measure | to measure | to measure | to measure | to measure | C13; §4.6:269 |
| C13 | c13_small_nut_bag | Small nut bag | Small bag; size: to measure | to measure | to measure | to measure | to measure | to measure | C13; §4.6:269 |
| C14 | c14_frozen_dumplings | Frozen dumplings (há cảo) | to measure | to measure | to measure | to measure | to measure | to measure | C14; §4.6:270 |
| C14 | c14_frozen_spring_rolls | Frozen spring rolls | to measure | to measure | to measure | to measure | to measure | to measure | C14; §4.6:270 |
| C14 | c14_frozen_fish_balls | Frozen fish balls | to measure | to measure | to measure | to measure | to measure | to measure | C14; §4.6:270 |
| C15 | c15_leafy_vegetable_bag | Bagged leafy vegetables | Bag; size: to measure | to measure | to measure | to measure | to measure | to measure | C15; §4.6:271 |
| C15 | c15_tomato_tray | Tomato tray | Tray; size: to measure | to measure | to measure | to measure | to measure | to measure | C15; §4.6:271 |
| C15 | c15_fruit_bag | Bagged fruit | Bag; size: to measure | to measure | to measure | to measure | to measure | to measure | C15; §4.6:271 |
| C16 | c16_detergent_powder | Laundry powder | Packet; size: to measure | to measure | to measure | to measure | to measure | to measure | C16; §4.6:272 |
| C16 | c16_liquid_pouch | Liquid laundry detergent | Pouch; size: to measure | to measure | to measure | to measure | to measure | to measure | C16; §4.6:272 |
| C16 | c16_softener_bottle | Fabric softener | Bottle; size: to measure | to measure | to measure | to measure | to measure | to measure | C16; §4.6:272 |
| C17 | c17_dishwashing_liquid | Dishwashing liquid | to measure | to measure | to measure | to measure | to measure | to measure | C17; §4.6:273 |
| C17 | c17_floor_cleaner | Floor cleaner | to measure | to measure | to measure | to measure | to measure | to measure | C17; §4.6:273 |
| C17 | c17_kitchen_cleaner | Kitchen cleaner | to measure | to measure | to measure | to measure | to measure | to measure | C17; §4.6:273 |
| C18 | c18_shampoo_sachet | Shampoo sachet | Sachet; size: to measure | to measure | to measure | to measure | to measure | to measure | C18; §4.6:274 |
| C18 | c18_shampoo_bottle | Shampoo bottle | Bottle; size: to measure | to measure | to measure | to measure | to measure | to measure | C18; §4.6:274 |
| C18 | c18_body_wash | Body wash | to measure | to measure | to measure | to measure | to measure | to measure | C18; §4.6:274 |
| C19 | c19_small_taped_diapers | Small-size taped diapers | Size/count per pack: to measure | to measure | to measure | to measure | to measure | to measure | C19; §4.6:275 |
| C19 | c19_large_pants_diapers | Large-size pants diapers | Size/count per pack: to measure | to measure | to measure | to measure | to measure | to measure | C19; §4.6:275 |
| C19 | c19_baby_wipes | Baby wet wipes | to measure | to measure | to measure | to measure | to measure | to measure | C19; §4.6:275 |
| C20 | c20_toilet_paper_pack | Toilet-paper multipack | Roll pack; count: to measure | to measure | to measure | to measure | to measure | to measure | C20; §4.6:276 |
| C20 | c20_tissue_box | Boxed tissues | Box; sheet count: to measure | to measure | to measure | to measure | to measure | to measure | C20; §4.6:276 |
| C20 | c20_kitchen_paper_roll | Kitchen-paper roll | Roll; sheet count: to measure | to measure | to measure | to measure | to measure | to measure | C20; §4.6:276 |

## Current M1 comparator — not GDD Beta prices

Source: `packages/content/src/an-phu-m1.ts:285–398`; rationale: `docs/seed-rationale.md:34–57,119–160`. Values are existing game assumptions, not missing GDD numbers filled in. Pack tuple is `(standardUnits, capacityUnits)`; prices are VND. Eleven IDs overlap the illustrative list; `c07_noodle_box` replaces phở in M1, not in §4.6.

| `categoryId` | `id` | M1 `pack.label` | Pack tuple | M1 `wholesalePriceVnd` | M1 `shelfPriceVnd` | M1 `expiryDays` |
|---|---|---|---|---|---|---|
| C01 | c01_water_500ml | 500 ml bottle | (1, 1) | 4,000 | 5,000 | 365 |
| C01 | c01_water_1500ml | 1.5 L bottle | (3, 2) | 8,000 | 10,000 | 365 |
| C01 | c01_water_pack6 | 6 × 500 ml | (6, 4) | 22,000 | 28,000 | 365 |
| C06 | c06_yogurt_single | 100 g pot | (1, 1) | 6,000 | 7,500 | 30 |
| C06 | c06_yogurt_pack4 | 4 pots | (4, 3) | 22,000 | 28,000 | 30 |
| C06 | c06_probiotic_drink | 65 ml bottle | (1, 1) | 7,000 | 9,000 | 35 |
| C07 | c07_noodle_pack | 75 g packet | (1, 1) | 3,600 | 4,500 | 180 |
| C07 | c07_noodle_cup | 65 g cup | (1, 1) | 10,000 | 12,000 | 180 |
| C07 | c07_noodle_box | 30-packet carton (M1-only comparator) | (30, 20) | 98,000 | 120,000 | 180 |
| C16 | c16_detergent_powder | 800 g packet | (16, 2) | 25,000 | 31,000 | 730 |
| C16 | c16_liquid_pouch | 2 kg pouch | (40, 4) | 65,000 | 80,000 | 730 |
| C16 | c16_softener_bottle | 1 L bottle | (25, 2) | 38,000 | 48,000 | 730 |

| Seam requiring a decision | GDD versus M1 |
|---|---|
| GT margin definition | §4.13 says margin 15%/8–10%/15%/18% for C01/C07/C06/C16; does not define gross margin versus markup. Do not convert to `market.categories[].outletMarkupBps` without a decision |
| Reference shelf prices | M1 reference wholesale/shelf pairs do not consistently imply those margins; they are not proof of compliance with §4.13 |
| Consumer β | GDD: C01 3.0, C07 2.5, C06 1.5, C16 2.0. M1: general `priceSensitivityBps=100000` (β10); industrial C06 override 90000 (β9), residential C01 override 80000 (β8), from `an-phu-m1.ts:446–486` and rationale T57/T78. Do not replace either source silently |
| Supplier β | `market.categories[].supplierBetaBps` controls outlet supplier split, not product-level consumer β |
| Storage | Existing `StorageSchema` permits only ambient/chilled; GDD also names frozen/fresh. Their representation belongs to the coordinator, not this draft |
| Comparison groups | §4.6:278 prohibits comparing unlike uses: C17 floor cleaner is not dish soap; C19 wipes are not diapers. Industry totals use value share where units differ |

## Additional calibration seeds

| Parameter | GDD seed | Source |
|---|---|---|
| Home pantry | C01 medium; C07 high; C06 off; C16 very high; numeric capacities/decay: to measure | §4.13:419–424 |
| Stock-out branches: same outlet / another outlet / defer / abandon | C01 55/30/5/10%; C07 45/31/15/9%; C06 40/30/10/20%; C16 40/35/20/5%; other industries: to measure | §4.13:419–426 |
| Store-choice λ | Residential 0.6, industrial 0.8; sensitivity experiment 0.4–1.0; other regions: to measure | §4.13:428 |
| Player-company margin | 15–25%, game design target, not a SKU purchase-cost schedule | §4.13:429 |
| Supply structure | Three finite supplier profiles per industry: cheap/slow, balanced, fast/expensive. Costs, capacities, credit, MOQ and lead times by SKU: to measure | §4.6:278 |

## Sector-switch seeds

| Parameter | Value | Source |
|---|---|---|
| Near switch | 12,000,000 VND; 7 days; recognition transfer cap 50% × regional fit | §4.7:291; §15 `market.pivot.near`:1300 |
| Far switch | 24,000,000 VND; 14 days; recognition transfer cap 15% × regional fit | §4.7:291; §15 `market.pivot.far`:1301 |
| Near/far classification | Same handling equipment AND main outlet/buyer network → near; changed network or new handling capability → far. C01→C02 near; C07→C06 far | §4.7:291 |
| Parallel projects / cooldown | 1 in flight; 14 days after completion before next switch | §4.7:289–291; §15:1302–1303 |
| Additional cash required | Cold rent/equipment, opening stock and liquidation loss charged separately; amounts: to measure | §4.7:291 |
| Reputation reuse | Separate history by industry; returning uses decayed prior recognition, not cumulative transfer. Decay and numeric regional fit: to measure | §4.7:291 |

## Online channel seeds

| Parameter | Marketplace | D2C | Source |
|---|---|---|---|
| Opening | Week 1; 0 VND setup; warehouse stock and packing staff required | Equipped DMS ≥1★ + CRM ≥1★; 20,000,000 VND; 7 days | §4.12:388–390; §15:1314–1315 |
| Weekly fixed cost | to measure (zero setup does not establish zero recurring cost) | 2,000,000 VND | §4.12:390 |
| Variable fee | 18% of sale + packing + seller's shipping share | 2% payment + packing + full shipping + marketing/new order | §4.12:392 |
| Settlement | 7 days | Prepaid 2 days; COD after delivery, delay/refusal rate: to measure | §4.12:393 |
| Reach | Residential 12%, industrial 6% seed, by industry/cohort detail: to measure | Same reach assumptions; acquisition/returning-customer traffic parameters: to measure | §4.12:399; §15:1316 |
| Delivery wait | 1–3 days replaces distance term; utility penalty: to measure | Same | §4.12:399 |
| Immediate-use occasions | 0 online reach | 0 online reach | §4.12:399 |
| Suitable categories | C03, C05 carton packs, C16–C20 | Same | §4.12:409 |
| Large packs only | C01, C02, C07, C08, C09–C13 | Same | §4.12:410 |
| C04 classification | to measure (missing from fit table) | to measure | §4.12:407–411 |
| Disabled | C06, C14, C15 | Same | §4.12:400,411; §15:1317 |
| Capacity and accounting | Shared warehouse picking; one successful delivery = one consumer sale; returns deduct handling fee | Same; D2C creates digital/DC exposure, marketplace does not | §4.12:395–403; §15:1314–1315 |

§4.12:405's 120,000 VND order, 72,000 VND cost, 12,000/16,000 VND packing+shipping and 12,000 VND marketing are worked-example assumptions, not per-industry rates; actual order sizes, packing, shipping, returns and acquisition costs are `to measure`.

Open decisions are indexed in [gaps.md](gaps.md).
