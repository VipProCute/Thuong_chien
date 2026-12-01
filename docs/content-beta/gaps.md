# Beta content gaps

| Convention | Meaning |
|---|---|
| Scope | Missing numeric values and decisions in the requested GDD sections, plus seams against current content/contracts; no invented replacement values |
| Value of every open numeric field | `to measure`; a GDD seed/range is retained in companion files until its owner calibrates it |
| Count unit | One numbered decision bundle per row, not one gap per missing cell or per scalar in a matrix |
| Data research | Establish observed product, household, price and operating inputs with dated sources |
| Balance experiment | Choose/test gameplay coefficients, distributions, timing and accounting rules; no claim of completed experiments |
| User | Approve scope, canonical content selections and contradictory design defaults; coordinator implements contract decisions |
| Companion drafts | [Industries](industries.md), [map](map.md), [technology](tech-catalog.md), [risk](risk.md) |

## Data research

| ID | Missing numbers / scope | Known anchor; required evidence | Source |
|---|---|---|---|
| D01 | Wholesale and reference shelf VND per pack for all 60 illustrated goods | M1's 12 price pairs are game assumptions, not GDD Beta prices; collect dated price/pack/channel records | §4.6:253,278; `industries.md` M1 comparator |
| D02 | Unspecified physical pack sizes, multipack counts, weights, volumes, usable servings/washes/sheets and handling footprints for all goods | GDD supplies water 500 ml/1.5 L, rice 5/2/1 kg and oil 400 ml/1/2 L, not the full registry | §4.6:257–278 |
| D03 | Shelf life in days, fresh-quality decay, chilled/frozen temperature tolerance and hourly spoilage curves | M1 30/35/180/365/730-day values do not establish Beta measurements | §4.6:262,270–271,278; §8.4:751 |
| D04 | GT margins for other 16 industries and by SKU/pack/channel | C01/C07/C06/C16 have 15%/8–10%/15%/18% category seeds only | §4.13:429 |
| D05 | Consumer price response for other 16 industries, within-category pack/brand differences and cohort differences | Four β seeds exist; β is not itself an observed quantity elasticity; source scope must match product-level utility | §4.13:419–427 |
| D06 | Purchase frequency, consumption quantities, persons/household and modeled-channel share per industry/cohort | C07 ≈81 packs/person/year does not define household demand or all noodle SKU shares | §4.6:257–276; §4.13:430 |
| D07 | Eligibility counts/shares: young children and diaper sizes, freezer ownership, flavor/use groups and storage access | Qualitative restrictions exist, but no quantified buyer cohorts | §4.6:264–275,278 |
| D08 | Household and cohort counts per chosen Beta region/cluster | Industrial/residential M1 4,600/5,000 are tuned active catchments; locked-region zeroes are placeholders | §15 `map`:1235–1241; `map.md` |
| D09 | Cohort budgets by industry and purchasing-power distribution across every region | M1 four-category envelopes are assumptions; extend only with dated evidence and explicit game scaling | §15 `map.seeded_market_fields`:1241; `map.md` cohort table |
| D10 | Active outlet counts, density, coordinates, shelf capacities and chilled/frozen/fresh-capable shares by region | Only M1 has 12 fixed outlets across two active regions | §4.6:278; §15:1241; `map.md` |
| D11 | Region/depot rents, cold-storage rent and retail-premise operating costs | Locked-region rents and reduced active M1 rents are assumptions; no GDD regional rent schedule | §4.7:291; §15:1241 |
| D12 | Region/role wages, staff throughput, training/hiring lead times, churn and severance costs where Beta staffing needs them | Existing global M1 weekly wage/capacity values are comparison data only | §15 `player.roles`:1261–1264; `map.md` |
| D13 | Supplier × SKU costs, MOQ, lead times, credit/reliability, temperature capabilities and daily finite capacities | Three supplier profiles/industry are specified qualitatively; no full offers matrix | §4.6:278 |
| D14 | Logistics by route, distance, pack volume/weight, refrigeration; warehouse capacity/rental scaling | M1 flat 100 VND/pack is an assumption, not a route schedule | §4.6:257,264,270,276,278; `map.md` |
| D15 | Seasonal timing/intensity by region/industry/use occasion, Tết gifting shares and heat response | GDD describes direction, not dates/multipliers; M1 T61 calendar is not GDD Beta calibration | §4.6:257–268; §15:1241 |
| D16 | Online share by region/cohort/industry/occasion and order basket quantities | Only residential 12% / industrial 6% seeds and 0 immediate-use reach exist | §4.12:399–411 |
| D17 | Packing cost, seller shipping share, full D2C shipping, return costs/delay/eligibility, COD refusal and settlement delay | Worked example's 12,000/16,000 VND costs are not per-industry schedules | §4.12:392–405 |
| D18 | New-customer marketing/acquisition costs and repeat-purchase traffic by category/cohort | Worked example's 12,000 VND marketing is illustrative; no traffic function | §4.12:391,405 |
| D19 | Cold-chain resilience asset prices/capacity: generator capex/fuel, raised-storage cost and warehouse diversification costs | Non-tech hazard responses exist without price schedules | §8.4:749–751 |
| D20 | WMS process-loss baseline, Camera AI theft-loss baseline, warehouse pick capacity and units | Reduction percentages do not establish baseline losses; coordinate D12 throughput | §5.2:451,454; §6.3:576; tech DR-T01 |
| D21 | Forecast residual-error distribution/metric/horizon and data granularity; DWH starting history and missing-history treatment | Preserve Forecast 4-week prerequisite and DWH 4/12/52-week windows | §5.2:456,458–469; §6.3:573; tech DR-T03 |
| D22 | Retention baseline, repeat-customer eligibility, marketing prospects/VND and saturation/demand reference | Coordinate D18 acquisition costs and B13 traffic model; 95% retention cap is not a baseline | §5.2:453; §6.3:578; tech DR-T04 |
| D23 | Admin workload units/baseline, variable admin-cost amounts and bucket exclusions | Separate fixed wages and recurring IT fees; RPA does not directly reduce wages | §5.2:459; §6.3:571,573,575; tech DR-T05 |
| D24 | Eligible IT-service/digital-infrastructure ledger buckets/amounts, sync latency and ordinary recovery-duration distribution | Keep CMC cost effect conditional until buckets separated; coordinate B26 for DC recovery coefficient | §5.2:460–461; §6.3:571,574; tech DR-T06 |
| D25 | Controllable administrative receivable-delay component, contractual minima and fractional timing/carry units | MISA cannot shorten contractual minimum or customer debt | §6.3:575; tech DR-T07 |
| D26 | Eligible warehouse/outlet expansion investment amounts and assets affecting pick capacity | Separate facility expansion from IT capacity and inventory purchases | §6.3:576; tech DR-T08 |
| D27 | Operational exposure, contribution-per-day and ordinary data-incident baselines supporting risk impact/recovery | Obtain references from risk owner; B17/B18/B26 decide game rates, counter scope and mitigation, not real attack procedures | §5.2:462–467; §6.3:574,577; tech DR-T09 |

## Balance experiment

| ID | Missing numbers / scope | Retained seed / decision required | Source |
|---|---|---|---|
| B01 | GT margin vs markup definition, exact C07 value within 8–10%, mapping to SKU reference shelf price and `outletMarkupBps` | Define denominator; M1 price pairs are not consistent proof of GDD margins | §4.13:429; `industries.md` seams |
| B02 | Consumer β scaling, category/cohort overrides and supplier-split β | Preserve GDD four β seeds separately from M1 β8/9/10 tuning; calibrate response, do not conflate supplier β | §4.13:419–427; `industries.md` seams |
| B03 | Store-choice λ for new regions and its sensitivity acceptance | Retain residential 0.6 / industrial 0.8; sweep 0.4–1.0 | §4.13:428 |
| B04 | Household pantry numeric capacities, look-ahead windows, consumption/decay and future-demand subtraction by category | Only medium/high/off/very-high labels for four categories | §4.13:419–424; §4.6:272 |
| B05 | Stock-out four-branch shares for remaining industries; deferred-purchase delay and reallocation eligibility | Retain four provided rows; single reallocation pass; do not substitute sales capacity for measured shares | §4.13:419–426; §15:1273 |
| B06 | Category/use-case `standardUnit`, integer pack/capacity-unit conversion, use-occasion weights, pack-choice utility, substitution groups, flavor/size loyalty and repeat-purchase memory | C17 uses and C19 wipes/diapers must not substitute; precise numeric utilities remain open | §4.6:278 |
| B07 | Finite background supply prices/capacities/replenishment and outlet-credit/reorder/shelf-share parameters | GDD says finite supply; M1 capacity assumptions cannot simply be copied across 20 industries | §15:1272; §4.6:278; `map.md` |
| B08 | Opening quantities/costs/expiry and cold-asset allowance per starting industry; asset-value normalization and operating-cost game scale | Cash 500M, warehouse 12,000 units and workforce 2/2/1 retained; compare all starting seats | §4.6:278; §15:1254–1264 |
| B09 | Regional fit coefficient, pivot recognition decay and returning-industry recognition | Near/far transfer caps 50%/15% are not the numeric fit/decay functions | §4.7:291 |
| B10 | Pivot liquidation pricing, buyers' budgets, extra refit/cold costs and supplier-delay distribution | Keep 12M/7-day near, 24M/14-day far, 14-day cooldown; worked ROI example is not expected profit | §4.7:287–293 |
| B11 | Numeric season windows/multipliers, occasion shares and cross-week stockpiling demand after research | M1 season/event effects are game assumptions; test conservation and multi-season 52-week balance | §4.6:257–278; §15:1241; `industries.md` |
| B12 | Online wait disutility over 1–3 days; stronger marketplace β and virtual-outlet reach utility | No distance term online; "higher β" does not specify a coefficient | §4.12:391,399 |
| B13 | Online basket size, packing throughput, returns/restocking timing and D2C traffic/retention function | Warehouse capacity is shared; COD/returns/acquisition rates need calibration, no duplicate consumer sale | §4.12:391–403 |
| B14 | Marketplace recurring fixed fee, evolving platform-fee event amount/probability and category-specific online economics | 0 setup and 18% variable fee do not define recurring fee or fee-increase event | §4.12:390,392,395 |
| B15 | Public Thin/Medium/Thick count/star thresholds and NPC perceived-defense multipliers | Bands are approved, numeric thresholds are missing | §7.5:698,702; §15:1540 |
| B16 | NPC aggression thresholds, cash-buffer threshold, overlap/rank-distance functions and targeting tie-breaks | Profiles described qualitatively; no human-seat preference allowed | §7.5:702 |
| B17 | Background PvE exposure scaling function/cap, eligible-threat weights, per-type fees/impact and fixed-tier cap values | Total 15 bps/week; exposure 0.5–2×; 1–2-day ordinary incidents; choose <5%-equity / 30%-cash / fixed-cap design, including nonpositive equity | §7.3:655–661; §15:1527–1529 |
| B18 | Typed card counter mapping, secondary defense coefficients and recovery-fee versus duration behavior | Base success 70%; prevention ≠ mitigation. No multiplying every defense into success and damage | §7.5:683–688; §7.4:675 |
| B19 | Trace trigger on failed cards, trust penalty magnitude, fine handling and cash-protection priority | Retain 10% / SOC 30/50/70%, fine 3× cost, 2-week trust penalty | §7.5:695,699 |
| B20 | Card shield/cooldown boundary inclusivity, excess-card ordering/refund and same-round resolution timing | Retain 2-round shield, 3-round attacker cooldown, 1 target impact/round, 10% spend cap; publish precedence before lock | §7.5:693–697; §15:1534–1538 |
| B21 | Volume-cap metric, recovery-fee caps, mandatory-obligation calculation and combined card/hazard/PvE financial-cap ordering | Card 25% affected output; hazards 10% equity; do not charge lost revenue twice | §7.5:695; §7.4:675; §8.4:758–760 |
| B22 | Hazard weekly/event/region weights, exact 6-week calendar placement, correlated subevents and DC seasonality | Retain 1–1.5 expected events/26 weeks, 2–3/52; expected totals do not specify a Bernoulli hazard | §8.4:756–757; §15:1548–1559 |
| B23 | Warning false-negative rate, regional probability bands and false-warning scheduling | 70% warnings become true and 1-week lead do not fully specify a forecast process | §8.4:756; §15:1550–1551 |
| B24 | Flood damage distribution/duration, outlet closures, stock-up magnitude, post-storm budget reduction and affected cohorts | Retain route −50%/2–4 days, warehouse ≤15% loss, post-storm wallet impact 1–2 weeks | §8.4:749–750 |
| B25 | Power-outage spoilage/hour and owned-store trading-hour losses; generator/elevation effectiveness | Retain 1–2-day outage; physical costs await D19 | §8.4:750–751 |
| B26 | DC incident probability/fees, Cloud recovery coefficient and Backup/DR typed duration/loss mapping | Retain manual mode 1–3 days, capacity −40%, Backup/DR 30/60/90%; Cloud cost reduction is not a recovery coefficient | §8.4:752,760; §15:1559,1856–1868,1927–1940 |
| B27 | Insurance inventory-valuation averaging, integer rounding, deductible/ceiling, enrollment/lapse/cancellation and covered-loss cap ordering | Retain 0.3% weekly premium, 80% lost-goods cost, 14-day payout; do not assume zero deductible or retroactivity | §8.4:758–760; §15:1560 |
| B28 | Hazard/PvE major-event classification, cross-system cooldown priority and nonpositive-equity safe cap | Retain 4-round major-event spacing and first-3-round protection; separate RNG streams | §7.3:660–661; §8.4:757–758 |
| B29 | Focused 3★ upgrade pacing by duration and whether fallback is warranted | Preserve minimum round 6 for 12 weeks, 10 for 26/52; fallback is no gate +15% focus, not a second default | §5.5:494; tech BAL-T01 |
| B30 | Focus probability and miss-counter cadence | Preserve slot-5 25% chance and guarantee after 3 misses until experiment approves otherwise | §5.7:512; §15:1602–1604; tech BAL-T02 |
| B31 | Reroll advantage, affordability and tuned fee/cap | Preserve 5,000,000 VND, at most 3/round; measure paired outcomes | §5.7:509; §15:1599–1600; tech BAL-T03 |
| B32 | IT-capacity affordability and vendor-milestone reachability by duration | Preserve 4/6/8/10/12/15 slots, 50/90/150/230/350M upgrades and rounds 5/10/17/26/36 | §5.6:505; §15:1572–1592; tech BAL-T04 |
| B33 | Bench pressure, vendor-switch friction and final storage size | Preserve proposed 8 unequipped products, not an experimentally validated capacity | §5.5:499; §15:1569; tech BAL-T05 |
| B34 | Technology ROI/usefulness by duration and revised pricing/odds if required | Ordinary 12-week shop never reaches tier 4; Forecast needs 4 weeks of data; 52-week DWH window needs short-match testing. No replacement values invented | §5.2:456–458; §5.7:511; tech BAL-T06 |
| B35 | Numeric policies behind active-app permissions and BI bottleneck/diagnostic criteria at levels 1/2/3 | Feature names and diagnosis levels do not establish policy thresholds; coordinate operational baselines with data owner | §5.2:448–450,457; §15:1642–1719,1818–1822; tech DR-T10 |

## User / coordinator

| ID | Decision / missing numeric choice | Required approval / boundary | Source |
|---|---|---|---|
| U01 | Exact Beta region count within 3–5 and which additional regions open | Five existing candidates are listed; only industrial/residential named in GDD YAML; do not treat three locked placeholders as populated Beta regions | §15:1239–1241; `map.md` |
| U02 | Final goods SKU assortment/count per industry and stable IDs | 60 illustrative goods are drafted, not 76 goods; 76 in §15 is technology SKU count. Approve whether M1 noodle carton supplements/replaces phở and exact multipack IDs/counts | §4.6:253–276; §15:1230; `industries.md` |
| U03 | Opening outlet count and operating-scale baseline | GDD 12 starting outlets vs M1 6, M1 rents/wages/catchments rescaled; select Beta baseline before calibration | §15:1256; `map.md` |
| U04 | Contract representation of frozen/fresh, comparison groups, occasion/cohort eligibility and region-specific operating costs | Existing `StorageSchema` only ambient/chilled; no schema silently changed by this task | §4.6:278; §15:1292–1293; `packages/contracts/src/content.ts` |
| U05 | Online fit/pack gate for C04 tea, and exact pack threshold defining "large" | C04 missing from §4.12 fit table; C01/C02/C07–C13 only qualify as large packs, threshold not quantified | §4.12:407–411 |
| U06 | PvP Beta enablement and match/scenario defaults for cards, hazards and Peace switches | C01 task asks full Beta; GDD §7.5 puts human PvP at S6 and §15 `pvp.enabled=false`. Confirm 12/26/52-week modes rather than silently enabling | §7.5:692,706; §15:1532,1547,1561–1562 |
| U07 | Strict data vs game-assumption policy and approval of defaults not stated in GDD | Missing inputs remain `to measure`; M1 tuning is labeled separately, not evidence for Beta numbers | §4.13:417; §15:1230 |
| U08 | Canonical source precedence and contracts for risk timing, duration and financial protection | Resolve §7.5 generic success wording vs §7.4 typed defenses, §8.4 DR duration vs YAML data loss, negative-equity caps and any intentional departures | `risk.md` |
| U09 | Canonical family/product IDs, product names, enabled/applicable flags and contract mapping | Preserve source vendor keys and family labels; machine-safe IDs remain to measure | §6.4:580–606; §15 `vendors`, `families`; tech U-T01 |
| U10 | Exact family/vendor draw weights and guaranteed-active slot distribution/tier treatment | Preserve tier→family→vendor hierarchy; do not assume uniform choice | §5.7:511; §15:1605–1631; tech U-T02 |
| U11 | Empty eligible pools, all active products maxed and ineligible focus fallback/offer count | Deterministic redraw does not define empty-set output | §5.5:490,494; §5.7:511–512; tech U-T03 |
| U12 | Focus hits outside slot 5, ineligible-refresh miss counting and focus-change/undo details | Never count reloads or overwrite preserved locked slot 5 | §5.7:510–512; tech U-T04 |
| U13 | Locked/duplicate offers that become 3★ or invalid after another purchase; carried upgrade offers | Preserve duplicate repricing and 3★ exclusion; define invalidation/replacement precedence | §5.5:490,494; §5.7:509–510; tech U-T05 |
| U14 | iPaaS prerequisite: two active vendor apps vs YAML two active apps; free/suspended app and draw eligibility | Resolve wording before assigning prerequisite-based eligibility | §5.2:461; §15:1877–1884; tech U-T06 |
| U15 | SOC/SIEM detection/handling time versus YAML recovery-time metric | Decide whether these refer to a single duration; never apply twice | §5.2:467; §15:1963–1968; tech U-T07 |
| U16 | Slice versus Beta tech enablement, including 12-week Beta slot cap | Do not infer Beta restrictions from `slice_enabled_tiers` or automatically equate 12 weeks with slice max 8 slots | §5.6:505; §15:1592; tech U-T08 |
| U17 | Complete cross-effect composition, caps and integer rounding by target | Preserve stated multiplicative MISA/Bkav cases and caps; reconcile broader effect contract, do not invent missing order | §6.3:575,577–578; §15:1322–1330; tech U-T09 |
| U18 | Per-family applicability versus conditional usefulness and vendor-stack contribution | Non-applicable equipped passives consume slots/no stack; clarify Forecast warm-up and CMC absent-model behavior | §5.6:505; §5.7:511; §6.3:573–574; tech U-T10 |
| U19 | Arrears reactivation timing, partial-payment behavior and extra penalties/interest | Record payable once, suspend following week, resolve arrears before activation; no extra charge assumed | §5.5:501; tech U-T11 |
| U20 | Actual-paid sale-refund basis with direct markup/discounts; ownership history after sale; IT-capacity discount eligibility | Preserve 40% refund of purchases, lifetime direct-purchase restriction and Vin facility-only applicability; clarify edge cases | §5.5:500; §5.7:513; §5.6:505; §6.3:576; tech U-T12 |

## Consolidation and counts

| Owner | Open numbered decision bundles |
|---|---:|
| Data research | 27 (D01–D27) |
| Balance experiment | 35 (B01–B35) |
| User / coordinator | 20 (U01–U20) |
| Total | **82** |

| Catalog-local gap labels | Consolidated register mapping |
|---|---|
| DR-T01 / DR-T02 / DR-T03 | D20 / D13+D14 / D21 |
| DR-T04 / DR-T05 / DR-T06 | D22+D18+B13 / D23 / D24 |
| DR-T07 / DR-T08 / DR-T09 / DR-T10 | D25 / D26 / D27+B17+B18+B26 / B35 |
| BAL-T01–BAL-T06 | B29–B34, in order |
| U-T01–U-T12 | U09–U20, in order |

Counts are decision bundles, not scalar missing-cell counts; repeated references in companion drafts are not extra gaps. DR-T02 reuses existing supplier/logistics bundles rather than being counted twice.
