# R02 — sim-core session 5 correctness review

Scope: working-tree T82, T87 and T90 changes, including their new tests; static review only. Other work is in flight in the same tree. No tests or experiments were run for this review.

## Findings

### 1. Bug — opening orders bypass chilled-storage eligibility

**Location:** `packages/sim-core/src/setup.ts:69-81`; normal ordering checks compatibility at `packages/sim-core/src/market/reorder.ts:86`.

A C06 company in An Phú partners ambient as well as chilled outlets. Setup emits C06 orders for those ambient outlets, while the regular reorder path refuses chilled goods at an ambient outlet. Delivery does not repeat that compatibility check, so week 1 can deliver and sell goods at an outlet that could not normally order them. This affects humans and NPCs alike.

**Smallest fix:** Apply the same chilled-outlet eligibility rule before allocating opening stock and emitting orders; add a test with both ambient and chilled partners and check actual week-1 deliveries.

### 2. Bug — opening orders ignore shared outlet credit

**Location:** `packages/sim-core/src/setup.ts:62-81`; credit is enforced at delivery in `packages/sim-core/src/round.ts:187-198`.

With two suppliers partnered to an outlet whose credit covers one pack, setup can create a one-pack order for each. Orders are emitted in company-ID order; the first delivery consumes the shared credit and the second cannot ship and may expire. The normal reorder path reserves credit across pending orders (`reorder.ts:82-83,100-109`). Thus opening orders are not necessarily fillable even with warehouse stock and capacity, and the ID order decides which supplier gets scarce credit.

**Smallest fix:** Allocate available opening credit deterministically across eligible companies and SKUs before emitting orders, without favoring an arbitrary company ordering; cover constrained credit and delivered quantities in a regression test.

### 3. Risk — lonely-seat override differs from the T87 algorithm and does not impose a general cap

**Location:** `packages/sim-core/src/npc/utility-v1.ts:50-54`.

The hard filter picks a seat with exactly one occupant even when an empty seat has a much better crowd-adjusted score. T87 explicitly specifies scoring all candidates with the crowd denominator, optionally subtracting a crowd penalty; the R02 brief instead asks to inspect the implemented lonely-seat-first rule. The coordinator should resolve that discrepancy rather than silently treat the two algorithms as equivalent. Moreover, if no candidate has exactly one occupant, the fallback includes seats with two or more; a sufficiently attractive already-full seat can get a third company even with an empty candidate. The 20-seed tests establish the cap only for their three An Phú cases, not all valid content or PvP arrangements.

**Smallest fix:** Confirm the intended policy. If the specified utility formula is authoritative, score all candidates as T87 directs. If lonely-seat-first and a general two-company cap are authoritative, exclude full seats whenever an eligible non-full seat exists. Add focused tests for the chosen policy and for multiple human seats.

### 4. Risk — T90 compatibility test compares the new resolver with itself

**Location:** `packages/sim-core/test/per-company-reports.test.ts:32-40`.

`runMatch` and the subsequent `resolveWeek` call both use the current resolver. A deterministic change to the old player's report or state/hash can agree on both sides, and the test does not compare ledger entries despite its name. The referenced conformance goldens were also regenerated in the working tree for concurrent T82 changes, so they are not an independent T90-only baseline. Removing `reports` would fail the test, but a regression affecting both old and new paths can pass.

**Smallest fix:** Capture pre-T90 state, ledger, hash and legacy report for a fixed input while holding the other concurrent changes fixed, then assert against those independent outputs.

### 5. Risk — required engine result field breaks existing typed engine implementations

**Location:** `packages/contracts/src/engine.ts:11`.

An existing external or injected `ResolveWeek` implementation returning the previous `{ state, report, ledger, stateHash }` shape no longer satisfies the TypeScript contract, even though old consumers can still read `report`. `docs/PLAN-PVP.md:31` calls for an optional field or an explicitly versioned API, whereas the T90 brief explicitly requests a required field. The engine integration guide documents whole-engine substitution, so this is a real compatibility decision, not just a local type detail.

**Smallest fix:** Have the coordinator resolve the conflicting instructions; use an optional field with appropriate consumer handling, or explicitly version the engine contract and migrate implementers.

## Test coverage notes

- `packages/sim-core/test/opening-orders.test.ts` exercises opening stock caps, prices and expiry, but does not cover chilled/ambient incompatibility or shared-credit exhaustion.
- `packages/sim-core/test/npc/spread-seats.test.ts:52-68`: determinism and rules-v1 checks would still pass if `taken` were never forwarded to utility-v1. The separate spreading test does exercise the combined feature, but covers only player-first ordering and the specified three An Phú seats. Add a direct crowding/scoring case and an interleaved player/NPC output-order case.
- The T90 PvE compatibility test has the missing independent oracle described above. Per-company tests do exercise the added reports and isolation; static review found no separate verified per-company accumulator or report-leak defect.
- RNG streams and rules-v1 routing were inspected for T87; no separate misuse was identified. This review does not prove absence of overflow or other edge cases.

## Merge blockers

- T82: fix chilled-storage eligibility and shared-credit allocation (findings 1–2).
- T90: provide an independent unchanged-state/ledger/hash/report baseline before claiming the explicit compatibility acceptance criterion is met (finding 4).
- Coordinator decision needed on the conflicting T87 seat-selection instructions and the T90 engine-contract compatibility instructions (findings 3 and 5).
