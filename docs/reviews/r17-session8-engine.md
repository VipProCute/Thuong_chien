# R17 — Session 8 engine/server review

## Scope and method

Reviewed the second-parent changes of these merges, without checking out another revision:

| Merge | Task | Reviewed implementation |
| --- | --- | --- |
| `982edde` | T301 ERP commands | `d9b5b4b` |
| `1996e22` | T303 warehouse hazard scope | `5a3d2fe` |
| `085a434` | T304 owner sector/risk projections | `3dbb32a` |
| `da99913` | T302 opening GT batch | `7c59836` |
| `675f20f` | T305 owner telemetry | `1f4af95` |

Read the merge diffs, contracts, engine-integration guidance, and surrounding validation, lock dispatch, ERP helpers, inventory movement, ledger postings, hazard resolution, market-sale consumption, authenticated owner projection, and preview callers. Line references below refer to the named reviewed implementation, not necessarily the older worktree HEAD (`7576a98`).

This is a static review. The scenarios below are code-path derivations, not executed reproductions. No source, tests, contracts, content, or existing harness work was changed; no experiments or checkouts were performed.

## Findings

### 1. P1 — Untraced incoming attacks disclose the attacker through incident identifiers

**Location:** `server/src/tech.ts:110` (`3dbb32a`, T304), `riskOwnerProjection` spreading `own` into the response.

**Inputs → failure:** In a disruption-enabled match at round 8 or later, company A successfully attacks company B and the resolution has `traced: false`. The engine constructs the play ID as `card_${companyId}_r${state.round}` (`packages/sim-core/src/round.ts:467`) and copies that ID into both the victim's incident `id` and `source.playId` (`round.ts:396`). T304 now serializes those incident fields unchanged in B's authenticated owner response. B can therefore identify A from, for example, `card_company_a_r8`, despite there being no public trace notice. Filtering `traceNotices` and omitting rival `cardResolutions` does not conceal these identifiers. This violates the public-identity-only-after-trace rule in `docs/contracts-beta/risk.md:259`.

**Smallest fix / owner:** In `server/src/tech.ts`, project CARD incident identifiers to deterministic owner-local opaque IDs, replacing **both** `incident.id` and `source.playId`; retain original IDs only inside authoritative engine state. Do not remove the victim's observable incident effects. Owner: `server/src/tech.ts`, with a regression in `server/test/**` proving that an untraced successful attack reveals neither the attacker's ID nor attacker-encoded IDs. A separate owner DTO schema is necessary only if the existing identifier shape cannot express the redaction; any schema change must go through the contracts owner.

### 2. P1 — The cash-floor command does not protect against paid tech commands

**Location:** `packages/sim-core/src/validate.ts:364–367` (`d9b5b4b`, T301), together with the tech branch at `validate.ts:541–555`.

**Inputs → failure:** Give a company active ERP 3★, sufficient IT capacity, no lifetime DMS ownership, and 100,000,000 VND of cash after mandatory reservations. Submit `SET_ERP_CASH_FLOOR { enabled: true, minimumVnd: 90_000_000 }`, followed by an otherwise eligible `BUY_DIRECT_ACTIVE { productId: 'viettel_dms', equip: true }`. The floor is stored, but the tech branch passes the entire remaining 100,000,000 VND to `applyTechCommand`, without consulting that floor. Beta DMS base price is 15,000,000 VND and direct-first-active pricing is 12,500 bps, so the accepted discretionary purchase costs 18,750,000 VND and leaves only 81,250,000 VND before subsequent operating charges. Lock applies that accepted purchase against company cash too. The floor is enforced for the new ERP purchases and `PLACE_PO`, but can be bypassed through another discretionary spending branch.

**Smallest fix / owner:** Apply the active ERP floor to paid discretionary command validation, including tech purchases/rerolls/capacity upgrades, using the same cumulative draft cash counter. Preserve the existing release of reserved arrears when paying a mandatory obligation; do not subtract the floor repeatedly from that counter. Owner: `packages/sim-core/src/validate.ts`, with regression tests under `packages/sim-core/test/**` for same-draft and previously stored floors. Audit the other discretionary command branches against the same rule rather than fixing only this example.

### 3. P1 — Disabling auto-budget creates a restrictive empty purchasing budget

**Location:** `packages/sim-core/src/validate.ts:370–377` (`d9b5b4b`, T301).

**Inputs → failure:** Start with active ERP 3★ and an ERP slice with no `budget`. Submit `SET_ERP_AUTO_BUDGET { enabled: false, shares: [{ departmentId: 'purchasing', shareBps: 10000 }] }`. The handler creates the fallback `{ companyId, departments: [] }`. The allocator returns it unchanged because the policy is disabled, and the handler persists it as a real budget. A subsequent otherwise affordable `PLACE_PO`, `PLACE_CREDIT_PO`, or ERP source mix now attempts `reserveErpBudget` because `budget` is present, and fails with `Unknown ERP budget department` (`tech/erp.ts:355–356`). The post-lock allocator also returns the empty budget unchanged while disabled. Thus turning an optional automation policy off unexpectedly blocks purchasing until the player explicitly creates a manual budget.

**Smallest fix / owner:** Preserve the absence of `erp.budget` when disabling auto-budget on an unbudgeted company; do not persist the synthetic empty fallback in that case. Keep existing real budgets/reservations intact. Owner: `packages/sim-core/src/validate.ts`; regression in `packages/sim-core/test/erp-round-commands.test.ts` should disable the policy, then place a purchase both in the same draft and after a round boundary.

### 4. P1 — Manual budget revisions count the same pending purchase against funding twice

**Location:** `packages/sim-core/src/validate.ts:355` (`d9b5b4b`, T301).

**Inputs → failure:** With active ERP 2★, no other obligations, and 100,000 VND of available funding, submit a purchasing budget of 100,000 VND, then a cash source mix costing 70,000 VND, then the identical 100,000 VND budget again. The mix reserves 70,000 VND in the department and subtracts the same 70,000 VND from the draft cash counter (`validate.ts:569`). The revision passes only the remaining 30,000 VND as `availableVnd` to `setErpBudgets`, whose full-limit funding check rejects 100,000 > 30,000 (`tech/erp.ts:341`). The unchanged cap still represents 70,000 VND committed plus 30,000 VND uncommitted; it does not authorize new spending. The same overlap arises for stored POs due this week. The round's auto-budget path already explicitly adds back this overlap (`round.ts:650–658`), but the new manual command does not.

**Smallest fix / owner:** Supply manual budget revisions with funding that includes the overlap between existing budget reservations and purchase cash already deducted from available cash, or equivalently compare only the additionally unfunded cap. Add back the actual overlap, not arbitrary historical reserved spending or future credit. Use the same calculation in validation and lock. Owner: `packages/sim-core/src/validate.ts` and, if needed for the shared input calculation, `packages/sim-core/src/round.ts`; regression in `packages/sim-core/test/erp-round-commands.test.ts` for an unchanged revision after a same-draft purchase and a stored due PO.

### 5. P1 — Owner stock-out telemetry reports stocked owned stores as exhausted

**Location:** `packages/sim-core/src/round.ts:1257–1259` (`1f4af95`, T305), the newly reused `ownStockouts` loop.

**Inputs → failure:** In scoring-enabled content, give the owner an open owned store offering 10 unexpired packs, with no consumer purchases that day and no exhausted GT shelves. `dayShelves` contains its `owned_<siteId>` offer. However, `saleLots = shelfLots()` is built only from `state.inventoryLots`; owned-store packs live separately in `channels.ownedShelfLots`. Owned-store sales update that separate slice and continue before the GT `saleLots` update. Consequently the lookup for every owned-store offer is absent, `?? []` is treated as exhaustion, and the day is added even though all 10 packs remain. Offering stock on each of seven days yields `ownStockoutDays: 7` with no real shelf exhaustion. This mistake already existed in the NPC-history helper; T305 newly exposes that result as the owner's report metric and also enables its collection when no NPC history is configured.

**Smallest fix / owner:** For owned-store offers, check the remaining eligible `channels.ownedShelfLots` for the matching company/site/SKU after sales; retain the existing GT residual-lot check for GT shelves. Use this corrected shared calculation for both owner telemetry and NPC history. Owner: `packages/sim-core/src/round.ts`; regression under `packages/sim-core/test/**` covering unsold owned stock, partially sold owned stock, and actual owned-shelf exhaustion.

### 6. P2 — An unrelated supplier offer can invalidate an otherwise valid source mix

**Location:** `packages/sim-core/src/validate.ts:405–419` (`d9b5b4b`, T301).

**Inputs → failure:** Use valid content with selected supplier A offering the command's SKU at a two-day lead time, plus an unselected supplier B with an unrelated SKU at a valid 60-day lead time. Apply a 20,000-bps lead-time modifier for the purchased category. A's effective lead time is four days and the requested source mix otherwise satisfies funding, MOQ, and warehouse constraints. The adapter nevertheless applies that category's modifier to every offer in every supplier, making B's unrelated lead time 120 days. `planErpSourceMix` parses the entire supplied catalogue through `SupplierSchema` (`tech/erp.ts:94–100,401–402`), which caps lead time at 84 days, so the valid purchase from A is rejected. Unselected prices can similarly cause an early overflow during the broad mapping.

**Smallest fix / owner:** Build the planner's supplier input from the selected suppliers and requested SKU's offers before applying that SKU/category's modifiers. Continue validating every selected effective offer and rejecting actual selected-offer overflow; do not clamp values or relax the catalogue schema. Owner: `packages/sim-core/src/validate.ts`; regression under `packages/sim-core/test/**` with a valid unrelated long-lead offer and a modified selected offer.

## Checked areas with no additional findings

- **T303 warehouse scoping: none.** The added filter checks company, warehouse ID, and current warehouse region before both impact construction and hazard-helper validation. It does not draw RNG, move stock, or post cash itself. Matching warehouse effects still pass through capped stock losses, actual inventory consumption, and balanced spoilage/inventory postings. This is a conclusion about the changed warehouse path, not certification of every pre-existing REGION/ROUTE hazard case.
- **T302 opening-batch pack conservation: none.** Setup creates orders rather than stock. The enabled path caps demand by shelf space, outlet credit, competing suppliers/SKUs, and company warehouse stock, with deterministic ID-based allocation of scarce packs. Actual day-1 delivery still consumes FEFO warehouse packs, transfers only shipped packs to GT shelves, decrements orders by the shipped quantity, and recognizes receivable/revenue and COGS/inventory once. The day-1 telemetry is observational and GT-only.
- **Ledger balance / duplicate posting in the reviewed changes: none.** Read the ledger entry/application helpers, purchase receipt/payment path, GT delivery path, and refinance helper. The findings above concern authorization/reservation and reporting, not a demonstrated unbalanced posting or duplicated principal/cash payment.
- **New arithmetic overflow or fractional packs in opening allocation: none.** Opening demand uses BigInt intermediates, a single whole-pack ceiling, and a checked conversion. Existing inventory/ledger arithmetic rejects unsafe values rather than silently wrapping.
- **Unrelated RNG perturbation / clock or randomness introduced by these diffs: none.** Opening calculations and scope/projection/telemetry changes add no random draws or wall-clock reads. The field-absent opening branch retains legacy allocation behavior.
- **Additional owner-projection disclosure: none found beyond finding 1.** The authenticated company selection and owner sector selector stay owner-specific. Outgoing card rows are filtered by attacker ownership, notices expose traced attempts only, and the hidden hazard schedule is not returned. Public trace notices are intentionally visible to all owners.
- **Additional absent-field replay regression: none established.** The new opening-content field has an explicit legacy branch. T305's additional report fields are gated on scoring content and are intentionally additive; this review does not treat their requested addition as an economy/state replay defect. No byte-identical replay execution was performed.

## Verification and limits

- Tests run: **not run**. No test summary line is claimed. This docs-only review did not execute experiments, package suites, or historical target tests. The worktree predates T302–T305; checking out or materializing their source into the worktree was outside the task.
- Read existing ERP and opening-batch tests and the available hazard-scope tests as supporting context, not as proof of execution.
- The five merge diffs were successfully captured. Some later delegated Git inspection was denied; those calls were not retried or bypassed. Findings above were independently traced against the captured diffs and available surrounding source. Target-specific server/telemetry test coverage was not fully inspected.
- Omitted unverified leads rather than treating them as findings. In particular, this report does not decide whether future cash contracts must retain full funding reservations across later weeks, nor report pre-existing non-warehouse hazard validation behavior as a regression introduced by T303.
- The declared no-DWH free-history collector gap is already documented by T305 and is not counted again as a new finding.

## Requests to other owners

1. Server owner: redact attacker-encoded incoming incident IDs and add an authenticated untraced-attack response test (finding 1).
2. Sim-core ERP/validation owner: fix floor enforcement, disabled-policy budget creation, funding overlap, and selected-offer projection (findings 2–4 and 6); run the focused ERP regressions and relevant contract/type checks after making changes.
3. Sim-core telemetry owner: correct owned-store residual-stock counting and test it for both owner reports and NPC history (finding 5).
4. Coordinator: run focused tests against the reviewed target branch and route any needed DTO contract change through the contracts owner. No source fixes, dependency changes, commits, or merges were made by this review.
