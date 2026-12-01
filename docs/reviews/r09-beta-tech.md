# R09 — Beta technology and lifecycle review

Task · R09 read-only review of `packages/sim-core/src/tech/**`, the tech-related validator/round paths, `packages/contracts/src/tech.ts`, and `packages/content/src/beta-tech.ts`.

Files changed · `docs/reviews/r09-beta-tech.md` only. No implementation, schemas, tests, shared exports, dependencies or other owners' files changed.

Tests run and result · Not run; documentation-only review. No test summary is available and no test or typecheck pass is claimed. Findings are based on static control-flow tracing, not executed reproductions. BETA-COMMON limits worker test runs to changed implementation files; none were changed.

Known limits · This reviews the current subsystem, not just the latest commit. Findings 3, 5 and 6 are documented, pending T240 integration gaps, not unexpected T220 regressions. Findings 4 and 7–10 concern standalone helpers or their future integration; their live-round reachability is stated individually. The ROI module appeared concurrently and received only a supplementary static read; it is not covered by executed verification. Other owners' concurrent changes were not audited beyond necessary call-boundary tracing. No external findings were posted.

Method · Read `BETA-COMMON.md`, PLAN-BETA §1 (no R09 row exists), `decisions.md`, `ENGINE-INTEGRATION.md`, and the relevant GDD sections. Traced contracts/content → shop/inventory/equipment/maintenance → lifecycle → validator/round, plus DMS/ERP/HRMS and research prerequisites. Related callers and evidence include setup/run-round, owner projection, seeded RNG, and the tech round/family tests. Checks covered deterministic RNG and input mutation, safe-integer/overflow guards, balanced purchase/refund/upkeep postings, cash reservation/double spending, refund loops, owner information boundaries, and decision-rule consistency. Static inspection is not a proof that unreported invariants hold for all inputs.

## Findings

Number and severity are in each summary. Each failure scenario includes the smallest fix and the governing design/decision rule.

```json
[
  {
    "file": "packages/sim-core/src/tech/shop.ts",
    "line": 141,
    "summary": "1. [High] Public offer IDs expose the internal seed-hash state needed to predict every RNG stream.",
    "failure_scenario": "An owner receives an offer ID such as shop_<hash>_<week>_<refresh>_<slot>. The hash is seedFor(matchSeed, `tech-shop-id:${companyId}`, week), and companyId/week are known. seedFor is FNV-1a with an odd, invertible 32-bit multiplier: reverse the known suffix `:tech-shop-id:${companyId}:${week}` to obtain the hash state immediately after the secret matchSeed text, then append any other stream/week suffix. This reconstructs stream seeds without recovering the seed itself, allowing prediction of future shops, hidden events and other seeded outcomes. Smallest fix: remove the seed-derived hash from exposed identifiers; company/week/refresh/slot already provide deterministic offer identity, with owner authorization supplying isolation. Rule: GDD §5.8 permits only public/own information and forbids an exact future preview; R09 explicitly requires information-leak checks, and PLAN-BETA T221 requires no seed leak. Related implementation: packages/sim-core/src/rng/index.ts:24–28 and server/src/tech.ts:21–24."
  },
  {
    "file": "packages/sim-core/src/validate.ts",
    "line": 43,
    "summary": "2. [High] Clamping negative available cash before releasing an arrears reservation validates unaffordable payments.",
    "failure_scenario": "A company has 100,000 VND cash and a due 400,000 VND tech arrear. availableCash is -300,000, but PAY_TECH_ARREARS sets start to max(availableCash, 0) + 400,000 = 400,000. The simulated payment succeeds and is accepted. round.ts:103 subsequently applies the same command to the real 100,000 VND cash, so payTechArrears throws Insufficient cash for tech arrears and resolution fails. Smallest fix: release the linked reservation in signed BigInt arithmetic before clamping, i.e. start = max(cash + reserved, 0), and keep the existing signed reservation counter update. Rule: GDD §§2.1/5.8 requires valid reserved budgets and atomic lock; ENGINE-INTEGRATION's tech lifecycle requires validator/round acceptance parity."
  },
  {
    "file": "packages/sim-core/src/round.ts",
    "line": 118,
    "summary": "3. [High] The live round charges for technology but never applies its purchased operational effects or entitlements.",
    "failure_scenario": "Buy and equip DMS in week 1, then submit SET_PRICE in week 2: validate.ts:57 still tests only the constant FREE_FEATURES and rejects it. The same permanent lock remains for HRMS wages and ERP replenishment. Buying and equipping TMS likewise incurs its purchase price and upkeep, but round.ts:330–336 charges unmodified freight; WMS's advertised pick-capacity bonus never reaches the daily warehouse-staff bottleneck. techEffects and the family helpers have no live-round consumer. Thus paid cards/stars are available while their advertised operations remain unavailable or economically inert. Smallest fix: complete the existing T240 integration using the pre-command effective portfolio for daily effects and the approved final-draft entitlement rule for commands; until then, do not enable products/features that have no operational implementation. Rule: GDD §§3.4/5.3 requires a command, validator, domain effect, report and test per enabled feature, not merely a card; PLAN-BETA §1 requires real effects rather than labels. This is an outstanding integration gap, not a claim that T220 alone was assigned all of T240."
  },
  {
    "file": "packages/sim-core/src/tech/hrms.ts",
    "line": 750,
    "summary": "4. [High] The proposed weekly HRMS payroll replacement cannot resolve a cash shortfall into an outstanding obligation.",
    "failure_scenario": "An existing workforce owes 7,400,000 VND payroll, but business losses leave 7,399,999 VND at settlement. settleHrmsWeek throws instead of returning paid cash plus the unpaid wage obligation; the function has no payable result at all. Using this documented payroll replacement in a round therefore makes a legitimate distress state unresolvable, whereas the current round's expense path pays available cash and records the balance as a payable. The focused HRMS test currently enshrines the throw, but that does not implement the game rule. Smallest fix: reuse the cash-first/unpaid-payable mechanism for mandatory payroll, return its obligation/postings atomically, and separately gate discretionary policy costs; do not discard the weekly settlement on insolvency. Rule: GDD §4.4 requires unpaid operating obligations to remain debt and insolvency to be evaluated over subsequent rounds, rather than aborting the first shortfall. This affects the standalone replacement when integrated; current round.ts still uses legacy payroll."
  },
  {
    "file": "packages/sim-core/src/tech/lifecycle.ts",
    "line": 109,
    "summary": "5. [Medium] Upkeep billing ignores earned recurring-IT vendor discounts and can wrongly suspend affordable equipment.",
    "failure_scenario": "Equip Viettel DMS, ERP and HRMS at 1 star. The three-family threshold grants a 5% it_fee reduction, so their combined weekly fee is 1,330,000 VND rather than 1,400,000. lockTechCompany calls billTechUpkeep without its feesVnd override, charging full catalogue prices. With 1,350,000 VND available, the company incorrectly incurs an arrear and suspension despite affording the discounted portfolio. techEquipmentCosts already computes the relevant discount, but is only a quote and never participates in billing. Smallest fix: resolve the applicable portfolio/vendor fee reductions at lock and pass deterministic, integer per-product fees into billTechUpkeep, conserving the discounted total. Rule: GDD §§5.3/6.3 and the seeded Viettel threshold require recurring-IT reductions in their own cost bucket; decisions.md's tech accounting requires actual upkeep to be booked as tech_fees. ENGINE-INTEGRATION explicitly lists this as pending T240 work."
  },
  {
    "file": "packages/sim-core/src/tech/lifecycle.ts",
    "line": 20,
    "summary": "6. [Medium] Catalogue-derived applicability keys make every business exposure test unconditionally true.",
    "failure_scenario": "A GT-only company with no online/web exposure receives the union of every family applicability key and every vendor-effect scope. shopInput and techEffects both pass that union as authoritative business facts, so Anti-DDoS/WAF are offered as applicable and count toward vendor thresholds even without a relevant business channel. The same issue affects every conditional passive family: adding a scope to content automatically authorizes it for every company. Smallest fix: derive the existing applicabilityKeys input from the owner's actual business/exposure state and pass it through the shared context; keep genuinely absent scopes absent. Rule: GDD §§5.3/6.2 excludes licenses without suitable business/exposure from effects and stacks; R09 requires exploit and applicability checks. The source marks this shortcut for T240, so it must remain an explicit release-blocking integration limit rather than an accepted exposure rule."
  },
  {
    "file": "packages/sim-core/src/tech/hrms.ts",
    "line": 572,
    "summary": "7. [Medium] HRMS downgrade preserves executable automation policies and silently restarts them on re-equipping.",
    "failure_scenario": "Configure an auto-hire or auto-allocation policy at HRMS 3 stars, downgrade for a round, then re-equip 3-star HRMS without issuing any policy command. The downgrade branch returns the policies unchanged; on the restored round the old non-null policies are used immediately and staff are hired or transferred. Unlike reconcileDmsEntitlements and suspendErpAutomation, HRMS has no persisted disabled state or policy reconciliation on entitlement loss. Smallest fix: persist disabled/null automation policies when rights are lost while preserving history, executives and signed staff commitments; require an explicit policy command to enable them again. Rule: GDD §3.4 states that re-equipping high stars must not automatically re-enable a suspended policy. The existing downgrade test checks only the disabled round, not a later restoration."
  },
  {
    "file": "packages/sim-core/src/tech/lifecycle.ts",
    "line": 29,
    "summary": "8. [Medium] Forecast shop eligibility mistakes elapsed match weeks for four weeks of observed DWH history.",
    "failure_scenario": "Acquire DWH late, for example lock it in week 12 so it first operates in week 13. The shop context supplies historyWeeks = shop.week - 1 regardless of researchState or how many reports DWH actually captured. The week-13 shop can therefore offer and sell AI Forecast as if twelve weeks of history existed, even though the observed DWH window has fewer than four rows; checkForecastPrerequisites later rejects the actual forecast. The owner can spend 60M plus upkeep on a product incorrectly treated as eligible. Smallest fix: supply the count of real completed, owner-visible history rows from the authoritative DWH window to shop/equipment prerequisites, and use that same fact for purchase eligibility and forecast output. Rule: GDD §5.2 requires active DWH plus four weeks of data, and decisions.md pins 4/12/52-week DWH windows."
  },
  {
    "file": "packages/sim-core/src/tech/erp.ts",
    "line": 522,
    "summary": "9. [Medium] A valid auto-PO policy throws whenever its replenishment shortage falls below the supplier MOQ.",
    "failure_scenario": "Use an enabled ERP 3-star policy with minQty 100, targetQty 110, stockQty 95, inboundQty 0 and a supplier MOQ of 50. The policy passes its schema and the min check triggers, but planErpAutoPurchase asks planErpPurchases for only 15 packs. That helper throws ERP purchase is below supplier MOQ, so ordinary inventory movement turns a previously valid automation policy into a resolution error instead of a bounded no-op or valid order. Smallest fix: check the authoritative offer/MOQ before invoking the strict purchase planner; either skip an undersized order or apply an explicitly chosen MOQ-aware quantity that still satisfies cash, credit, capacity and max-spend limits. Rule: GDD §§3.2/3.4 requires auto-PO to operate only when its money/capacity constraints are legal, and invalid/blocked automation must not make the weekly loop unresolvable. This is a standalone helper failure pending live-round integration."
  },
  {
    "file": "packages/sim-core/src/tech/dms.ts",
    "line": 494,
    "summary": "10. [Medium] Persisted DMS sales assignments become a hard error after otherwise legal layoffs or attrition.",
    "failure_scenario": "Assign two active sales staff across regions, then legally lay off one through HRMS or lose one to settleHrmsWeek attrition. Neither workforce path reconciles DMS assignments, and checkContext accepts the retained assignment scopes. getDmsSalesCapacity subsequently throws because assigned headcount remains two while activeSales is one, rather than returning the available capacity. A normal headcount decrease can therefore break capacity resolution until the owner manually repairs every assignment. Smallest fix: reconcile assignments against the authoritative active workforce on headcount changes or before capacity resolution, deterministically reducing allocations and preserving the explicit handling of committed expansion work. Rule: GDD §§3.1/3.3 requires real staffing bottlenecks and simulated layoffs/churn; §§2.1/3.4 retains policies across weeks but does not permit them to manufacture staff or abort resolution. This affects the family helper when integrated, not the current legacy capacity path."
  }
]
```

## Requests to other owners

- Coordinator / engine integration owner: route findings 2–3, 5–6 and 8 through the validator/round/T240 integration; keep existing replay/version opt-in behavior. Treat finding 1 as a cross-layer privacy requirement even though the smallest change is in the owned shop generator.
- Technology family owners: address findings 4 and 7 in HRMS, 9 in ERP and 10 at the DMS/workforce boundary; add focused regression cases without changing legacy golden arrays.
- Contracts owner: coordinate any new HRMS payable-result or persisted automation-disabled shapes; this review did not modify schemas.
- No new exports or dependencies are requested by this report.
