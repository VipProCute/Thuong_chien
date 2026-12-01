# R11 — Beta market, pantry, scoring and content review

Reviewed: 2026-12-01. Read-only audit; this report is the only file changed by this task. Existing unrelated working-tree changes were left alone. No R11 row exists in `docs/PLAN-BETA.md`; scope comes from `docs/tasks/R11.md`, PLAN-BETA §1 and BETA-COMMON. Beta decisions take precedence over the older M1 scope.

## Scope and evidence

Read the relevant contracts before reviewing their consumers: content/market/pantry, `MarketMemory`, scoring state and final-result shapes. Reviewed `market/models/{logit-v3,choice,pantry}.ts`, `scoring.ts`, the scoring/report rows in `round.ts`, and the Beta content assembly/fragments against values documents and rationale. Consulted GDD §§4.2–4.4, 8.3 and M04/M09/M11, decisions.md and ENGINE-INTEGRATION.

Caller/export/test map (no changes requested to callers merely for this documentation task):

- Registry `market/models/index.ts` → `round.ts` → `logitV3.sellOutDay` → `choiceNeeds` → `advancePantryDay` → `chooseDay` → extra pantry purchases through `stockpilePantry`/`splitSellers`. `ChoiceResult.stock` feeds those extra purchases; `round.ts:368–369` enforces actual seller stock.
- `round.ts:476–498` builds scoring history and calls `scoreFinalMatch`; `round.ts:518–521` publishes scoring/report results. `src/index.ts:9` exports the scorer. Server and harness consume the shared engine; their implementation and private projections were outside this review.
- Fixtures/evidence: contracts `fixtureContentMini`/`fixtureInventoryCase`; market `test/market/fixtures.ts`; `test/market/{logit-v3,pantry}.test.ts`; `test/scoring.test.ts`; Beta assembly, industry and region content tests listed below. Legacy golden arrays were not modified or regenerated.

Findings below are source-verified execution traces, not newly executed regression tests. Existing passing tests do not establish that these additional scenarios pass. Activation limits are called out explicitly. Pantry is already enabled in `an-phu-beta.ts:143–153` for C01/C07/C16 (1/2/3 weeks, residential capacity 8/8/84 standard units, zero decay); findings 1–3 are reachable when this content runs with `logit-v3` and discounts trigger stockpiling, not solely hypothetical missing-content cases. The oversell trace uses a minimal fixture to isolate the attribution error.

## Findings

**11 findings: 3 High, 7 Medium, 1 Low.** Grouped by subsystem: engine/scoring 1–5, content 6–11. Prioritize the stock-conservation failure (1), incompatible use-group demand (6), and unequal opening assets (7).

### 1. High — Returned shelf stock is inconsistent with final supplier attribution, so pantry purchases can oversell a supplier

**Location:** `packages/sim-core/src/market/models/choice.ts:195`, `choice.ts:271–289`; consumer `packages/sim-core/src/market/models/logit-v3.ts:48–69`.

**Concrete failure scenario:** Enable pantry for a one-unit SKU, no no-buy, daily need 10, sufficient wallet/capacity, and the same discounted offer from sellers A and B with 10 packs each. Ordinary checkout removes A's 10 packs sequentially at line 195. Final attribution then fairly records A=5/B=5, but the returned `stock` still says A=0/B=10. The pantry pass reserves the remaining 10 packs entirely from B and combines them with ordinary sales, returning A=5/B=15. B had only 10. When B is a ranked distributor, `round.ts:369` throws `Market sold more than shelf stock`; when B is local supply, its explicit stock bound is still violated. The small-stock boundary is absent from the existing generous-stock pantry-clone test.

**Smallest fix:** After supplier attribution, reconcile each returned stock row with its *attributed* sold quantity, rather than leaving the provisional sequential deductions in place. Ordinary sales and residual stock must be complementary snapshots before the pantry pass runs. Add the two-seller/10-packs-each regression above and assert per-seller conservation through ordinary plus pantry purchases.

**Violated rule:** GDD §4.2(4–5), M04/M09; ENGINE-INTEGRATION rules 2–3 and the documented `ChoiceResult.stock` contract. Equal attribution must not permit selling stock twice.

### 2. Medium — Stockpiling borrows consumption beyond the end of the match

**Location:** `packages/sim-core/src/market/models/logit-v3.ts:26–28`, `logit-v3.ts:50–51`.

**Concrete failure scenario:** On day 364 of a 52-week match, use daily need 10, a discounted one-unit SKU, a one-week pantry window, long expiry, at least 80 available packs and sufficient remaining wallet. The wrapper generates days 365–371 and passes `endDay = 371`, so it may sell 80 packs: today's 10 plus 70 reserved against days that the match will never process. Those 70 packs increase terminal sell-out/share without any subsequent demand debit. This is an endgame promotion exploit when pantry is enabled. The helper's own final-day test passes because it supplies a real end day; the registered wrapper does not. ENGINE-INTEGRATION already acknowledges this shortcut, but T271 has not closed it.

**Smallest fix:** Have the coordinator pass the stored match end day (`config.weeks * 7`) through the market seam; clamp both projected needs and `stockpilePantry.endDay` to it. Add a wrapper/round test on the last day, not only a helper test.

**Violated rule:** GDD §4.2(5), M04; PLAN-BETA §1's future-demand conservation requirement and T270's explicit final-day/match-horizon contract. Borrowed consumption must be debited within the simulated consumption window.

### 3. Medium — Pantry purchases reset old shelf goods to a fresh SKU lifetime

**Location:** `packages/sim-core/src/market/models/logit-v3.ts:50–51`.

**Concrete failure scenario:** A discounted shelf lot bought on day 1 has actual `expiryDay = 2`, while its catalogue SKU has `expiryDays = 30`. Today's ordinary need is met and there is discounted stock left. The wrapper tells `stockpilePantry` that the remaining goods expire on day 31 and can reserve them for day 2 or later; on day 2 the pantry consumes them and suppresses new demand even though their original expiry is exclusive and has already passed. `ShelfStock` contains no expiry provenance (`market/types.ts:5–9`), and the runner aggregates lots before calling the model (`round.ts:173–180`), so the helper's otherwise-correct expiry checks cannot recover the real date. The fresh-expiry wrapper test changes catalogue lifetime, not the age of the stock sold.

**Smallest fix:** Coordinator-approved seam change to preserve expiry quantities/provenance for extra pantry purchases, with those purchases taking actual residual lots in FEFO order. Bound each pantry reservation by the selected source lot's expiry; do not replace it with `day + sku.expiryDays`. Add an almost-expired shelf-lot case alongside the existing fresh-SKU test.

**Violated rule:** GDD §§4.2(5), 4.4 and M04: a fresh-good stockpiling window is bounded by the goods' actual expiry, not a renewed catalogue lifetime.

### 4. Medium — Optional tech spending and disposal losses count as mandatory operating expenses

**Location:** `packages/sim-core/src/round.ts:24`, `round.ts:483`.

**Concrete failure scenario:** Sell technology purchased for 100M during the final four weeks. The valid sale journal is Dr cash 40M + Dr `tech_fees` 60M / Cr `tech_asset` 100M (`tech/lifecycle.ts:34–39`). The scoring collector adds that 60M noncash disposal loss to `mandatoryOpexVnd`. Rerolls and IT-capacity upgrades enter the same bucket. For final cash 100M and actual four-week mandatory wages/rent/upkeep of 20M, a 60M disposal loss changes cash coverage from the correct capped 2.0 to 1.25; with no debt, weighted resilience falls from 15 to 11.25 points. Recognizing the disposal loss in net profit is correct; treating it as a recurring mandatory obligation is not.

**Smallest fix:** Accumulate mandatory tech upkeep from its known posting provenance when upkeep is billed, alongside wages/rent, rather than taking every debit to the shared `tech_fees` expense account. Retain disposal/reroll/upgrade expenses in net profit. Test a sale/reroll versus actual upkeep in round scoring.

**Violated rule:** GDD §8.3 defines coverage as cash divided by four-week **mandatory opex**. decisions.md's tech-accounting decision deliberately puts both upkeep and optional/noncash expenses in `tech_fees`; sharing an account does not make all of them mandatory operating obligations.

### 5. Low — Stored operating cash flow includes investment purchases and asset-sale proceeds

**Location:** `packages/sim-core/src/round.ts:481–484`.

**Concrete failure scenario:** A week with 30M operating cash receipts, 20M operating cash payments and a 25M technology purchase records `operatingCashFlowVnd = -15M` instead of +10M: the collector excludes loan/interest entries, but not Dr `tech_asset` / Cr cash. Selling a license likewise counts its 40% liquidation receipt as operating cash flow. The current collector hardcodes debt service to zero, so this does **not yet** change the debt-service score; it already persists and reports incorrectly classified metrics and would directly distort resilience after finance wiring. This is not a claim that current loans are active.

**Smallest fix:** Classify cash flows by posting type: omit technology/fixed-asset acquisition and disposal transactions from operating cash flow, as well as the explicitly excluded financing flows. Include a capex/disposal case in round scoring tests before debt-service wiring reuses these stored rows. Apply the same classification to future channel fixed-asset postings.

**Violated rule:** GDD §§4.4 and 8.3 distinguish asset investment/disposal and financing from **operating** cash flow; decisions.md confirms that technology purchases are assets, not operating expenses. ENGINE-INTEGRATION documents today's broader shortcut but is not a replacement for the canonical scoring metric.

### 6. High — Category demand pools unlike use-group quantities and loses the intended demand mix

**Location:** `packages/content/src/an-phu-beta.ts:71–73`, `an-phu-beta.ts:102`; consumer `packages/sim-core/src/market/models/choice.ts` (equal allocation across comparison groups).

**Concrete failure scenario:** Residential C20 specifies weekly expectations of `0.25 × 6 = 1.5` toilet rolls, `0.2 × 180 = 36` facial-tissue sheets and `0.1 × 100 = 10` kitchen-paper sheets per household. The assembly adds them and rounds to a single category demand of 48. `logit-v3` divides that total equally among three comparison groups, producing approximately 16 units per group rather than the intended 1.5/36/10. Group labels prevent direct substitution, but cannot recover quantities already erased by the content encoding. C03/C04/C09 and other multi-use industries have the same structural problem. `seed-rationale.md:1808` acknowledges the flat mix and says opportunity weights are needed before v3 becomes the default; this remains a blocker for the Beta+v3 combination, not a claim that historical v1/v2 obeyed the v3 contract.

**Smallest fix:** Coordinator/content/model owners must approve a demand representation that preserves each use group's expected opportunities and eligibility, then have v3 consume it. Until then, explicitly block the unsupported combination rather than present the category sum as faithful V01/V02 demand. Do not silently change existing contract fields or historical model semantics. Add a C20 fixture asserting the three distinct quantities.

**Violated rule:** GDD §4.6 implementation notes (`docs/Thuong_Chien_Online_GDD_TDD_v1.3_Final.md:278`) require standard quantities at use-group level; only category **value** shares may aggregate unlike uses. `values-C11-C20.md:35` expressly forbids pooling their units. Rationale's disclosure identifies the gap, not a resolution of that requirement.

### 7. High — Equal opening capacity grants very different starting inventory assets

**Location:** `packages/content/src/an-phu-beta.ts:197–203`, `an-phu-beta.ts:218`.

**Concrete failure scenario:** The assembly gives each category approximately 6,000 capacity units and the same 500M cash, not equal inventory value. C01 starts with 2,842/947/316 packs at costs 2,688/5,376/14,784 VND, totaling **17,402,112 VND**. C04 starts with 2,778/2,778/111 packs at 23,040/21,600/86,400 VND, totaling **133,600,320 VND**. Selecting C04 therefore grants **116,198,208 VND** more opening inventory assets than selecting C01 before any business decision. Common equity/profit targets do not compensate for this starting advantage. `seed-rationale.md:1797` and `betaToMeasure.openingInventoryNormalization` acknowledge, but do not remove, the disparity.

**Smallest fix:** Have the content/balance owner choose one approved opening inventory cost-value target and size each category's weighted SKU quantities to that target within warehouse capacity, with an explicitly bounded whole-pack remainder. Keep the common cash grant unless the coordinator approves an alternative normalization. Test cross-category opening asset values rather than only capacity/positive stock.

**Violated rule:** GDD §4.6 implementation notes (`docs/Thuong_Chien_Online_GDD_TDD_v1.3_Final.md:278`) require starting goods to be normalized by asset value to avoid an inherent high-value-industry advantage. The older half-warehouse M1 heuristic is not that normalization.

### 8. Medium — Household-level rounding systematically changes aggregate weekly demand

**Location:** `packages/content/src/an-phu-beta.ts:71–73`, `an-phu-beta.ts:102`.

**Concrete failure scenario:** Industrial C14's expectation is `(0.3 × 5 + 0.2 × 4 + 0.2 × 5) × 0.25 × 0.9 = 0.7425` standard units per average household/week. The assembly rounds this to 1 before multiplying by cohort size, so 10,000 households generate 10,000 units rather than 7,425. Industrial C07 similarly rounds 6.4 to 6, losing 4,000 units per 10,000 households/week. This error persists even for a single comparison group; it is distinct from finding 6's mixing error. `seed-rationale.md:1765` confirms the implementation intentionally rounds because today's field is integer.

**Smallest fix:** Agree a backward-compatible exact/fixed-point expected-demand representation with the coordinator, aggregate across eligible households first, and use deterministic fractional carry when allocating whole packs over days. If the existing schema cannot represent the approved expectation, block the incompatible encoding rather than round each household. Add fractional-demand fixtures with a cohort-wide expected total.

**Violated rule:** GDD §4.6's purchase-opportunity model; `values-C01-C10.md:14,225` and `values-C11-C20.md:229` explicitly require aggregating expected opportunities before rounding and preserving eligibility/fit. Integer packs do not authorize changing the aggregate expectation.

### 9. Medium — Largest-pack inference makes every C07 SKU online eligible

**Location:** `packages/content/src/beta-channels.ts:51–56`; actual catalogue `packages/content/src/beta-industries-01-10.ts:37–39`.

**Concrete failure scenario:** C07-01 (75 g noodles), C07-02 (65 g cup) and C07-03 (90 g phở) all contain **one meal**, so all have `pack.standardUnits = 1`. Comparing that field labels all three `LARGE` and sets all three `onlineAllowed = true`. The approved eligibility table allows only the unique largest physical catalogue pack, C07-03. A channel consumer therefore accepts the two explicitly ineligible smaller packs. This is a catalogue classification defect regardless of whether online demand resolution is already integrated.

**Smallest fix:** Encode the approved physical-pack eligibility explicitly in content, or use a coordinator-approved physical-pack ranking; do not infer net mass from meal-equivalent comparison units. Add assertions against the actual Beta C07 catalogue, not just synthetic 1/4/12-unit pack fixtures.

**Violated rule:** decisions.md U05's largest-catalogue-pack interpretation of GDD §4.12; `values-C01-C10.md:173,195–197` explicitly identifies the C07 eligibility rows. A consumption comparison quantum is not a physical-size ranking.

### 10. Medium — C12 gift markup and price sensitivity are replaced by everyday-snack values

**Location:** `packages/content/src/an-phu-beta.ts:94–95,104`, `an-phu-beta.ts:142,150`.

**Concrete failure scenario:** C12-03's specified markup is **2,500 bps** and consumer beta is **80,000**, but the assembled category parameters apply **2,000** and **100,000** to the gift as well as biscuits/candy. Its 224,000 VND reference wholesale therefore produces 268,800 VND under the category markup instead of the specified 280,000 VND, while its buyer response uses the wrong sensitivity. The SKU's correct stored reference shelf price does not fix the generated-markup path. `seed-rationale.md:1771,1778` explicitly discloses this limitation under `skuScopedSeasonsAndMarkupForGiftSkus`; disclosure does not implement the distinct gift economics.

**Smallest fix:** Coordinator-approved SKU/use-group overrides for markup and sensitivity, with absent overrides retaining historical category behavior; alternatively block the unsupported gift encoding until representable. Test the assembled C12-03 wholesale-to-shelf calculation and beta, not only its literal reference price.

**Violated rule:** GDD §4.6's distinct everyday-versus-gift C12 model; `values-C11-C20.md:9,81,201` specifies separate gift parameters. Do not silently flatten distinct use economics into a category field.

### 11. Medium — Category-only seasons omit tea demand changes and flatten the gift-box season

**Location:** `packages/content/src/beta-industries-01-10.ts:94–106`; `packages/content/src/an-phu-beta.ts:175–183`.

**Concrete failure scenario:** In run-up weeks 47–3 and post-Tết weeks 4–6, C04 demand remains at neutral 10,000 bps instead of everyday tea's 11,000/9,000 and gift tea's 13,000/7,000. C12-03 instead inherits the everyday category's 11,500/8,500 rather than its specified gift profile 15,000/5,000. Thus a match crossing week 4 retains substantially too much gift demand. The year-end **budget** row is a separate effect and does not supply these missing demand multipliers. This is an acknowledged representation/completeness gap, not a claim that a SKU-scoped contract already exists: `seed-rationale.md:1789` documents the omission/flattening and the fragment comment explicitly awaits approval.

**Smallest fix:** Coordinator must approve use-group/SKU-scoped seasonal content/model support, then encode the distinct profiles without stacking the existing category demand row on the same gift SKU. Until then, keep this limitation an explicit Beta readiness blocker, rather than claim the complete value-sheet seasons are implemented. Add boundary tests for both everyday and gift SKUs at weeks 3/4 and 46/47.

**Violated rule:** GDD §4.6's separate everyday/gifting season behavior; `values-C01-C10.md:218–225` and `values-C11-C20.md:288,302,328`. The latter explicitly says not to flatten C12 gift/everyday differences silently; schema approval is a prerequisite, not permission to overwrite them.

## Twenty-number content spot-check

Exactly 20 sampled numeric fields below: **19 match, 1 mismatch**. A matching scalar is not a category-level balance or semantic PASS; the demand/eligibility/season findings above can coexist with correct source literals.

Abbreviations: **V01** = `docs/content-beta/values-C01-C10.md`; **V02** = `docs/content-beta/values-C11-C20.md`; **A** = `packages/content/src/an-phu-beta.ts`; **B** = `packages/content/src/beta-industries-01-10.ts`; **C** = `packages/content/src/beta-industries-11-20.ts`.

| # | Sampled field | Values-document requirement | Implementation | Result |
|---|---|---|---|---|
| 1 | C01-01 reference shelf, VND | V01:88 — 4,600 | B:19 — 4,600 | Match |
| 2 | C02-01 standard units/pack | V01:52 — 25 | B:22 — 25 | Match |
| 3 | C03-02 balanced supplier cost, VND | V01:95 — 45,000 | B:26,63 — 45,000 | Match |
| 4 | C04-03 weekly pack frequency | V01:188 — 0.01 | A:36 — 1/100 | Match |
| 5 | C05-01 reference shelf, VND | V01:100 — 5,800 | B:31 — 5,800 | Match |
| 6 | C06 industrial consumer beta, bps | V01:35 — 90,000 | B:89 → A:104 — 90,000 | Match |
| 7 | C07-03 standard units/pack | V01:69 — 1 | B:39 — 1 | Match |
| 8 | C08-01 capacity units/pack | V01:70 — 10 | B:40 — 10 | Match |
| 9 | C09-03 standard units/pack | V01:75 — 90 | B:45 — 90 | Match |
| 10 | C10-03 economy supplier cost, VND | V01:129 — 68,400 | B:48,63 — 71,250 × 96/100 = 68,400 | Match |
| 11 | C11-01 catalogue expiry, days | V02:39 — 730 | C:19 — 730 | Match |
| 12 | C12-03 outlet markup, bps | V02:81 — 2,500 | A:142,150 — category value 2,000 | **Mismatch; finding 10** |
| 13 | C13-03 weekly pack frequency | V02:204 — 0.15 | A:45 — 0.15 | Match |
| 14 | C14 industrial freezer eligibility, bps | V02:166 — 2,500 | A:25,46 — 2,500 | Match |
| 15 | C15-01 catalogue expiry, days | V02:51 — 3 | C:43 — 3 | Match |
| 16 | C16 residential category envelope, VND | V02:235 — 67,000 = 43,000 + 24,000 | A:48,83–91 with C:48–53 — 67,000 | Match |
| 17 | C17-01 balanced supplier cost, VND | V02:142 — 35,720 | C:176 — 35,720 | Match |
| 18 | C18 consumer beta, bps | V02:217–219 — 80,000 | A:95,104 — 80,000 | Match |
| 19 | C19-02 capacity units/pack | V02:64 — 18 | C:69 — 18 | Match |
| 20 | C20-03 reference shelf, VND | V02:105 — 18,880 | C:76 — 18,880 | Match |

**Rationale cross-check:** The fragments' Beta rationale sections and T253's assembly rationale (`docs/seed-rationale.md:1765–1778`) give the same frequency/eligibility/envelope/beta/markup derivations used above; supplier costs retain the documented profile formulas. In particular, rationale:1778 confirms the sampled C12 mismatch rather than supplying a different 2,500-bps implementation. Rationale:1765 acknowledges early rounding, :1797 acknowledges non-normalized opening assets, :1789 acknowledges the gift-season gap, and :1808 acknowledges flat group mix. These are explicit known limits, not numerical calibration evidence or approval to disregard the value sheets. The approved 500M starting cash and 1B/500M/1,250-bps placeholder scoring targets are not additional defects merely because they remain uncalibrated.

## Validation run

Only focused package tests and typechecks were run, not experiments, slow suites, full-harness conformance, long-run balance or new golden generation.

1. `npm test -w packages/sim-core -- test/market/logit-v3.test.ts test/market/pantry.test.ts test/scoring.test.ts`

   ```text
   Test Files  3 passed (3)
        Tests  113 passed (113)
   ```

2. `npm run typecheck -w packages/sim-core`

   ```text
   > tsc -p . --noEmit
   ```

   Exit 0; no diagnostics.

3. `npm test -w packages/content -- test/an-phu-beta.test.ts test/beta-industries-01-10.test.ts test/beta-industries-11-20.test.ts test/beta-regions.test.ts`

   ```text
   Test Files  4 passed (4)
        Tests  60 passed (60)
   ```

4. `npm run typecheck -w packages/content`

   ```text
   > tsc -p . --noEmit
   ```

   Exit 0; no diagnostics.

## Known limits and requests

- No code, contracts, package versions, progress files, dependencies or golden arrays were changed. No commit, push or install was performed.
- This is a working-tree review while other owners edit unrelated areas. It is not a statement that all Beta integration, privacy projections, ledger invariants or balance gates pass. No new regression test was written because ownership is report-only.
- Scoring's pure-function implementation was checked for 45/30/15/10 weights, 0–200 caps, 40% tech liquidation, exclusion of GT-owned shelf assets, four-week arithmetic-mean map shares including local supply, empty-week handling, neutral zero denominators, insolvency priority, deterministic tie-breaks, BigInt aggregate/ratio arithmetic and input immutability. No separate defect was confirmed there; the scoring findings concern the round's input collection.
- The choice/pantry functions use explicit RNG and cloned/parsed snapshots; no clock/network/random-global use or input mutation was found in the scoped code. No separate free-cash, refund-loop or unbalanced-ledger path was confirmed. Finding 1 concerns physical stock conservation and can abort resolution before a result is committed.
- **Market owners/coordinator:** fix findings 1–3; approve the end-day and expiry seam extensions rather than changing contracts silently. Keep legacy model/save behavior unchanged and add focused boundary regressions.
- **Round/scoring owner:** fix finding 4 and correct finding 5 before wiring loan-dependent scoring. The separate pending channel/risk/finance integrations, including new insurance P&L-account coverage, need their owners' integration tests; they are not presented here as already-wired failures.
- Integer/overflow review covered scoped zod boundaries, safe-integer guards and BigInt value/ratio arithmetic. No additional overflow defect was confirmed. This was source inspection plus the focused suites, not an exhaustive adversarial numeric fuzz run. Household expectation rounding (finding 8) is an economic encoding error, not permission to use fractional packs or unsafe money.
- Scoped functions keep hidden cohorts, pantry memory and complete rival scoring inputs in engine state; no new outward-facing projection was added by them. Server/owner DTO projection enforcement was not audited, so this is not an end-to-end information-leak clearance.
- **Content/coordinator:** resolve findings 6–11. Approve the minimum use-group demand, fractional expectation, gift-parameter and seasonal representations rather than changing schemas silently; normalize opening inventory by an approved common asset-value target. Add regressions using the real Beta catalogue. Known-limit keys should remain visible until these gaps are resolved, not be treated as calibration passes.
- **Online demand owner/coordinator:** before integrating the content into demand resolution, preserve the planned/immediate opportunity fractions in `values-C11-C20.md:278`: C13-03/C18-01 50% planned and C19-01/C19-02 90%. `beta-channels.ts:63–66` supplies conditional category reach but no SKU-level occasion partition. Residential 1,200-bps propensity should yield effective 600-bps nut/sachet reach and 1,080-bps diaper reach; a zero IMMEDIATE_USE row alone does not create that partition. No already-wired over-allocation failure is claimed without tracing that integration.
- Reconcile competing new-region online assumptions: `values-C11-C20.md:243` gives central_market/new_urban/suburban 800/1,800/500 bps, whereas `beta-channels.ts:6–8` and its rationale give 900/1,600/400. Both are documented assumptions; the coordinator must pick the authoritative version rather than this review inventing numbers. Fulfilment/COD inputs in `beta-channels.ts:13–15,41,45` are explicitly **null**, not zero; readiness remains blocked on their approved values, not an established free-shipping exploit.
- **Exports:** none requested by this documentation-only task.
