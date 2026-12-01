# R10 — Beta channels, risk and sector review

Task · Read-only R10 review of channel/risk/sector/finance contracts, channel/risk/sector engine modules and Beta channel/risk content.

Files changed · This report only. No implementation, contracts, tests, exports, dependencies or golden arrays changed.

Tests run and result · Existing focused tests were run without adding or changing test files:

- `npm test -w packages/sim-core -- test/channels-retail.test.ts test/channels-online.test.ts test/channels-sites.test.ts test/risk-cards.test.ts test/risk-defenses.test.ts test/risk-cyber.test.ts test/risk-intelligence.test.ts test/risk-hazards.test.ts test/risk-insurance.test.ts test/sector.test.ts`
  - `Test Files  10 passed (10)`
  - `Tests  167 passed (167)`
- `npm test -w packages/contracts -- test/channels.test.ts test/risk.test.ts test/sector.test.ts test/beta-ledger-accounts.test.ts`
  - `Tests 121 passed, 0 failed, 0 skipped; 4 files; 0 errors`
- `npm test -w packages/content -- test/beta-channels.test.ts test/beta-risk.test.ts`
  - `Test Files  2 passed (2)`
  - `Tests  22 passed (22)`
- `npm run typecheck -w packages/sim-core` — exit code 0.

Summary · 10 findings: 5 High, 5 Medium. Each includes a source location, concrete failure scenario, smallest fix and governing rule.

Known limits · Reviewed the current working-tree implementations, not just committed changes. Required references: BETA-COMMON, PLAN-BETA §1 (there is no R10 table row), decisions.md and ENGINE-INTEGRATION; applicable GDD sections were read rather than the whole GDD. Findings below were checked against source and contracts; their counterexamples were not added as executable regression tests because R10 permits writing only this report. Passing existing tests does not disprove the uncovered edge cases. T240/T241 integration is pending: these findings concern the primitives and their ability to satisfy that integration, not a claim that every failure is already reachable through a playable round. Other owners are editing this worktree concurrently, so this is a point-in-time review. No full harness, slow suite, experiment, sweep, balance run or legacy golden refresh was run.

Review coverage · Channel/risk/sector/finance schemas; `channels/{retail,online,sites}.ts`, `risk/{cards,cyber,defenses,hazards,insurance,intelligence}.ts`, `sector.ts`; and `content/src/beta-{channels,risk}.ts`. Traced dispatch → transit → delivery → settlement/return, lot splitting and expiry, site opening/closing, counter windows → card/cyber effects, hazard write-offs → claims → payout, and sector validation → lock → completion/PO gating. Checked seeded streams and input copies, safe-integer/BigInt accounting, balanced postings, duplicate/refund paths, persisted state and public/owner information boundaries. No additional actionable finding was established in sector.ts or finance.ts. Content nulls that deliberately block unmeasured online economics are not treated as invented zero-cost values. The stale deductible/ceiling “to measure” labels in beta-risk.ts and insurance.ts must not override decisions.md's explicit no-deductible/no-ceiling Beta rule; current payout arithmetic already follows that rule.

Requests to other owners · Coordinator/contracts owner: approve an authoritative transit-persistence representation (#1) and the match-boundary policy (#2); align defense effective-start semantics across the counter contract and intelligence helper (#9). Channel/site, hazard, and risk/defense owners: address the corresponding findings and add focused regression cases before T240/T241 integration. Coordinator retains ownership of full replay/invariant gates. New exports to wire: none for this report.

## 1. High — Dispatched online stock has no lossless persisted representation

- **Location:** `packages/contracts/src/channels.ts:127`; producer `packages/sim-core/src/channels/online.ts:152–173`.
- **Summary:** Order allocations persist only lot ID, SKU and quantity, while dispatch removes the source stock and returns the indispensable lot snapshots outside channel state.
- **Concrete failure scenario:** Dispatch consumes the final 20 packs of a warehouse lot costing 600 VND/pack. The returned warehouse inventory no longer contains that lot; the persisted order contains only `{ lotId, skuId, qty }`. After saving and reloading the returned channel and inventory slices, neither delivery COGS nor a refusal/return can reconstruct unit cost, cost remainder, original warehouse, receipt day or expiry. Both delivery and return require the missing `transitLots`. Keeping those snapshots as ordinary warehouse inventory instead would make them eligible for another dispatch; `InventoryLocationSchema` has no transit location or reservation marker.
- **Smallest fix:** Persist order-scoped transit lot snapshots, or add an authoritative reserved/transit inventory representation, and have dispatch/delivery/return consume that same persisted representation. Do not reconstruct historical costs from current catalogue prices.
- **Rule violated:** GDD §4.12/O04–O05 requires conserved stock, original-lot returns and delivery-time COGS; PLAN-BETA §1 requires all new subsystem state to survive atomic save/resume.

## 2. High — End-of-match online orders cannot finish their lifecycle

- **Location:** `packages/sim-core/src/channels/online.ts:184`, also `:242` and ledger dating at `:14–29`.
- **Summary:** Dispatch accepts day 364 but delivery and return reject all later days, with no finalization policy for outstanding orders.
- **Concrete failure scenario:** An eligible order dispatched on day 364 with one-day delivery is accepted, consumes stock and picking, and pays upfront fees. Its earliest delivery is day 365, which `deliverOnlineOrder` rejects. An order delivered on day 363 with a three-day return delay is likewise impossible to return. Merely widening the day guard is insufficient: `post` converts day 365 to ledger week 53, which the ledger rejects. These commitments become stranded in the release's 52-week format.
- **Smallest fix:** Define and implement a duration-aware finalization/runoff policy before consuming stock: either reject dispatches that cannot complete under that policy or explicitly finish/value outstanding deliveries, settlements and returns at the match boundary, using valid ledger dating.
- **Rule violated:** GDD §4.12/O04–O05 requires complete delivery/settlement/return handling; PLAN-BETA §1 requires 52-week boundary correctness and preservation of existing orders/obligations.

## 3. High — Spending cash makes physical inventory immune to hazards

- **Location:** `packages/sim-core/src/risk/hazards.ts:263–269`.
- **Summary:** Inventory destruction is incorrectly limited by spendable cash, even though writing off owned stock does not consume cash.
- **Concrete failure scenario:** A company has positive equity of 1 billion VND, 100 million VND of stock in a flooded warehouse, and zero cash after buying inventory. At 15% severity, the equity cap permits a 15 million VND loss, but `budgetVnd` becomes zero and `stockLosses` destroys nothing. The same inventory with cash available suffers the loss. A player can therefore evade flood/power spoilage by spending or reserving all cash just before the event, rather than buying insurance or protecting stock.
- **Smallest fix:** Budget stock write-offs against exposed stock and the event's equity-based direct-loss cap. Separately limit the cash recovery fee to mandatory-obligation headroom and the unused direct-loss cap.
- **Rule violated:** GDD §8.4/N02 caps direct loss at 10% of equity and flood loss at 15% of exposed inventory; it does not make physical stock loss conditional on cash. The cash-obligation guard must not create free physical protection.

## 4. High — Splitting inventory into small lots eliminates hazard damage

- **Location:** `packages/sim-core/src/risk/hazards.ts:144–154`.
- **Summary:** Severity is floored independently for each lot, allowing economically identical stock to avoid destruction through lot fragmentation.
- **Concrete failure scenario:** With sufficient equity and cash, one 100-pack lot at 1500 bps flood severity loses 15 packs. The same 100 packs held as 100 one-pack lots lose zero, because every `floor(1 × 1500 / 10000)` is zero. Repeated small purchase orders or internal stock splits provide a way to create these lots without changing the quantity, value or exposure of stock.
- **Smallest fix:** Determine the aggregate exposed loss before rounding and allocate whole-pack losses across lots with conserved remainders, using the existing largest-remainder allocation approach and then applying the financial cap.
- **Rule violated:** GDD §8.4/N02 defines damage on exposed inventory value; administrative lot fragmentation must not change effective physical protection. AGENTS.md requires integer packs without sacrificing economy invariants.

## 5. High — Online delivery recognizes sales of expired stock

- **Location:** `packages/sim-core/src/channels/online.ts:185–199`.
- **Summary:** The transit-lot check validates identity and quantity but never checks whether the goods remain sellable on delivery day.
- **Concrete failure scenario:** A warehouse lot expires on day 10 and is dispatched on day 10 with a two-day delivery time. Dispatch accepts it because it is not yet expired. On day 12, delivery accepts the unchanged lot snapshot, recognizes revenue, creates a receivable and books COGS as if the expired goods were delivered successfully. Transit stock bypasses the normal warehouse expiry loop because dispatch has removed it.
- **Smallest fix:** Reject stock that cannot remain sellable until its promised delivery, or explicitly process expiry in transit with the correct spoilage/cancellation/refund postings. Re-check expiry when a delivery is processed late.
- **Rule violated:** GDD §§4.6/4.12 requires shelf-life constraints and revenue only on successful consumer delivery; the existing inventory/retail sellability rule excludes lots whose expiry precedes the sale day.

## 6. Medium — Site opening reuses the same available staff for every winning site

- **Location:** `packages/sim-core/src/channels/sites.ts:81–86`.
- **Summary:** Cash is reserved cumulatively across site bids but staff is checked independently without any cumulative reservation.
- **Concrete failure scenario:** A company has five available staff, requires three per new site, and can afford two uncontested sites. Both bids compare `5 >= 3` and pass; both sites are signed even though they jointly require six staff. A company can multiply its new sites while reusing one site's worth of available workers.
- **Smallest fix:** Track staff committed to winning openings, or reserve staff alongside capex during bid admission and release losing reservations, so the total signed requirement cannot exceed availability.
- **Rule violated:** GDD §4.8 requires sufficient staff for each new site and a fresh opening-gate check for every new project; T233 explicitly owns opening capacity/economics.

## 7. Medium — A company cannot reopen its own closed retail site

- **Location:** `packages/sim-core/src/channels/sites.ts:119–121`.
- **Summary:** Reopening passes the free-site check but appends a second row with the same company/site key and fails state validation.
- **Concrete failure scenario:** Company A opens site S, removes all shelf stock, and closes S. A later opening bid for S passes because `taken` ignores CLOSED rows. The resolver appends the new BUILDING row to A's retained CLOSED row, after which `OwnerChannelStateSchema` rejects duplicate `retailSites.siteId`. Other companies can rent the released site, but its former owner cannot.
- **Smallest fix:** Replace the former owner's CLOSED row when signing the same site again, matching the already implemented closed-row replacement in `openOnlineChannel`, rather than appending a duplicate key.
- **Rule violated:** GDD §4.8 specifies an operating/closing/opening site lifecycle; the channel contract requires one site row per company/site key.

## 8. Medium — Four-round cyber spacing does not prevent active-threat overlap

- **Location:** `packages/sim-core/src/risk/cyber.ts:102–105`, also the duration assumption at `:16`.
- **Summary:** Cyber resolution checks only the major-event cooldown, not whether the selected threat's previous incident is still active.
- **Concrete failure scenario:** A permitted 28-day malware incident starts on the last day of round 4 (`startedDay = 27`, `endsDayExclusive = 55`). Round 8 is allowed by the four-round cooldown, but a new malware hit can start on day 49 through 54, overlapping the existing incident. Each returned incident is individually valid, but appending it to `RiskCompanyState` fails the one-active-incident-per-threat refinement. A harmless zero-loss incident can bypass the major cooldown even sooner.
- **Smallest fix:** Check the selected threat against existing active incident intervals at the proposed start day before emitting the directive; do not assume a maximum duration equal to the cooldown guarantees non-overlap when start-day offsets vary.
- **Rule violated:** GDD §7.3 requires at most one active incident per company/threat; `RiskCompanyStateSchema` enforces that invariant at persistence.

## 9. Medium — Newly effective defenses are delayed by an extra round

- **Location:** `packages/sim-core/src/risk/intelligence.ts:30`.
- **Summary:** Comparing `activeFromRound` with `round - 1` excludes defenses that legitimately take effect at the start of the attacked round.
- **Concrete failure scenario:** An EDR purchase is locked in week 7 and becomes effective in week 8 under the approved next-week activation rule. Passing its effective activation as `activeFromRound: 8` to `counterWindowFor(8, ...)` discards it. The defense only starts countering attacks in week 9, despite being active before week 8's commands/resolve. A week-8 purchase is already distinguished by activation in week 9 and does not need this second delay.
- **Smallest fix:** Build the window from authoritative equipment active at the start of the attacked round, including activation in that round; continue excluding the current draft. Keep the previous-lock snapshot boundary separate from an item's effective-start date.
- **Rule violated:** Coordinator decisions says effects start the week after purchase lock; GDD §7.5 says defense is evaluated at the start of resolve and only purchases in the attacked week are too late.

## 10. Medium — Card mitigation can exceed the global 97% reduction cap

- **Location:** `packages/sim-core/src/risk/cards.ts:155–160`, combined with `:229–235`.
- **Summary:** Card impact and duration are capped separately without the final combined no-defense-loss floor already used by random cyber incidents.
- **Concrete failure scenario:** For a successful channel-jam card, equip Anti-DDoS 3★ (9500 bps impact reduction) and a valid explicit Cloud recovery coefficient of 5000 bps. The two-day duration becomes one day and the 6000-bps throughput cut becomes 300 bps. At 7000 affected packs/week, unprotected loss is 1200 packs but the emitted defended directives lose only 30: a 97.5% reduction, below the required 36-pack residual floor. Both individual stage caps pass, so neither `remainingBps` nor the card's maximum weekly loss catches the combined violation.
- **Smallest fix:** Apply the shared `capCyberMitigatedLoss` final guard to the combined realized card damage after duration/impact calculation, through the same defense-cap path used by random cyber. Retain the separate 25%-of-affected-week upper cap.
- **Rule violated:** GDD §§5.3/6.6 and S17 require a global maximum 97% impact reduction relative to no defense; separate stage caps do not establish that combined invariant.
