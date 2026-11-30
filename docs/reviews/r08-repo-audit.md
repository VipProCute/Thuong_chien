# R08 — whole-repo quality audit

## Scope and method

Static, read-only review of `packages/contracts`, `content`, `sim-core`, `test-harness`, `ui`, `server`, `apps/web` and `scripts`, against AGENTS.md and the titles and relevant findings in the existing reviews. Base revision: `ce7a09b65074372459d57c35629584f7b0b1a141`. Concurrent work was present; `packages/sim-core/src/setup.ts`, `packages/sim-core/src/market/reorder.ts`, `packages/content/src/an-phu-m1.ts` and `packages/test-harness/src/tune-npc.ts` were inspected at HEAD, not as uncommitted changes. Other cited lines refer to the reviewed worktree. Findings below are new issues or distinct consequences, not a repeat of existing R01–R07 and architecture findings.

No tests, benchmarks, query plans, browser reproductions or database concurrency experiments were run. Scenarios are derived from code inspection; severity reflects impact and reachable conditions, not measured frequency. This is not a proof of absence of defects. No clock, `Math.random`, or I/O purity violation in sim-core was identified by targeted search; overflow safety was not exhaustively proved.

## Findings

### R08-01 — High: task acceptance includes unrelated staged work

**Location:** `scripts/agents/accept-task.sh:15-16`.

The script stages the requested paths into the existing index, then `git write-tree` writes the entire index. If another change was already staged, it enters the task commit and merge despite not being an owned task path. The coordinator can unknowingly merge someone else's unfinished work. **Smallest fix:** reject a nonempty index before staging, or construct the tree in an isolated temporary index initialized from the target revision. Test with an unrelated staged file.

### R08-02 — High: concurrent accepts can overwrite a branch advance

**Location:** `scripts/agents/accept-task.sh:16-19`.

The script creates commits from a branch ref and updates the ref without an expected old SHA. If another accept advances that branch between commit creation and `update-ref`, the later update can move it back and make the other merge unreachable from the branch. **Smallest fix:** capture the target SHA once, use it consistently as parent, and pass it as the expected old value to `git update-ref`; abort on conflict. Test interleaved accepts.

### R08-03 — High: PvE edits during Ready can be discarded

**Location:** `apps/web/src/App.tsx:139-155,212-213`; `apps/web/src/api/draft.ts:134-141`.

PvE screens remain editable while `draft.save()` and Ready are in flight. An edit made after the save captured its commands is not included in that submission; successful Ready then deletes the local storage key containing the newer edit. The player can lose an apparently made decision. **Smallest fix:** lock all draft mutations during PvE submission too, or retain and check the submitted revision before deleting storage. Test with deferred save/Ready promises and an intervening edit.

### R08-04 — Medium: repeating a saved PvE draft changes the body under the same idempotency key

**Location:** `apps/web/src/api/draft.ts:80-90,134-138`.

After a successful save, `currentVersion` advances but the unchanged draft retains its idempotency key. If Ready fails or saved commands are rejected, a retry without an intervening edit sends the same key with a different expected version; the server's body check can reject it as `IDEMPOTENCY_MISMATCH`. This is distinct from architecture review #19's earlier new-key-on-every-retry defect. **Smallest fix:** replay the exact original request for that key, or generate a new key for a changed request body. Test save followed by retry after failed Ready and after rejected commands.

### R08-05 — Medium: routine tests overwrite research artifacts

**Location:** `packages/test-harness/test/experiment.test.ts:213-227`; `packages/test-harness/src/experiment-cli.ts:39-43`.

The CLI test runs a one-seed price-response experiment into the fixed `results/price-response` directory, overwriting `rows.csv` and `manifest.json`. Existing local research results at that path can be irretrievably replaced by a test; the files need not be tracked by Git for this to matter. **Smallest fix:** allow an output directory override and use a unique isolated test directory. Test that an existing result directory is unchanged.

### R08-06 — Medium: parallel experiments can run a different plan or fail

**Location:** `packages/test-harness/src/experiment.ts:51-54,95-102,120-131`.

Serial execution uses the supplied `experiment.plans`; workers reconstruct plans by importing an experiment module named after `experiment.name`. A valid in-memory experiment with a `planId` can work in serial mode but fail in parallel mode, or silently use another factory from a same-named module. This undermines reproducible comparisons. **Smallest fix:** use workers only for explicitly registered worker-loadable plan definitions, otherwise fall back to serial. Test custom plan results at one and multiple threads.

### R08-07 — Medium: schema-valid event gaps can exceed the RNG range

**Location:** `packages/contracts/src/content.ts:97-100`; `packages/sim-core/src/events/index.ts:58`.

The schema accepts `gapWeeks: { min: 1, max: 4294967297 }`; the inclusive range has 4,294,967,297 choices, exceeding `nextInt`'s 2³² limit. An events-enabled match using such content throws while constructing the schedule. **Smallest fix:** validate the inclusive range against the RNG limit at the content boundary, with boundary tests. Contract changes require coordinator approval.

### R08-08 — Medium: a category with no SKU passes validation and can stop a round

**Location:** `packages/contracts/src/content.ts:150-166`; `packages/sim-core/src/market/sellOut.ts:115`.

Content validation checks each SKU's category but does not require a SKU in each category. A valid category with positive cohort demand and no SKU reaches sell-out's `Demand category has no SKU` exception when daily demand becomes positive. **Smallest fix:** reject such content at the schema boundary, or explicitly define and test no-SKU demand semantics. Coordinate the contract change.

### R08-09 — Medium: PostgreSQL transactions serialize unrelated matches

**Location:** `server/src/db.ts:95-101`; `server/src/app.ts:522-529,642-647`.

Every `db.tx` takes the same transaction-scoped PostgreSQL advisory lock. Polling and resolution transactions for unrelated matches therefore wait on one another across server instances; a slow round can delay other matches and login work. This is the throughput consequence of the serialization required by R04-06, not a claim that removing it is safe. **Smallest fix:** introduce appropriately scoped locks or row locks while preserving same-match, owner-cap and auth invariants; test both same-resource serialization and independent-match progress. No throughput measurement was made.

### R08-10 — Medium: owner-based match queries lack leading indexes

**Location:** `server/src/app.ts:107-110,134-145,285-286`.

Match listing filters by `matches.owner_id` and `room_seats.owner_id`; creation-cap checks also use `rooms.host_owner_id`. Existing primary/unique indexes begin with match IDs rather than those owner fields. As the database grows, requests can scan unrelated owners' records, including during serialized creation. **Smallest fix:** add suitable owner-leading indexes, e.g. on `matches(owner_id)`, `room_seats(owner_id, match_id)` and `rooms(host_owner_id, match_id)`; inspect SQLite and PostgreSQL query plans before and after.

### R08-11 — Medium: ledger persistence incurs a round trip per entry

**Location:** `server/src/app.ts:207,230-232`.

Round resolution awaits one insert per ledger entry inside its transaction. With PostgreSQL each insert can incur a separate network round trip while other transactions wait on the global lock. Cost scales with the ledger size. **Smallest fix:** insert entries in bounded batches within the existing transaction, preserving uniqueness and rollback; measure query count and latency on a representative round.

### R08-12 — Medium: report invents an opening warehouse quantity

**Location:** `apps/web/src/screens/report/index.tsx:73`.

The report labels `warehouseStock + delivered` as opening warehouse stock, but `warehouseStock` is end-of-week stock and `delivered` covers only the example cluster. Other-cluster deliveries, arrivals and other stock movements can make the number false. **Smallest fix:** remove or accurately relabel the number unless actual opening stock is available; cover multiple clusters and a midweek receipt.

### R08-13 — Low: valid outlet IDs can collide with local supply

**Location:** `packages/sim-core/src/round.ts:101-108`; `packages/sim-core/src/market/sellOut.ts:26-39`.

A real outlet can have the ID `local_<clusterId>`, also used by a synthetic local-supply outlet. The latter overwrites the former in the sell-out ID map; a real outlet in a different cluster can have its shelf attributed to the synthetic outlet's catchment. **Smallest fix:** prevent collisions at the content boundary or represent synthetic outlets with a noncolliding identity; test cross-cluster collision. Coordinate any schema change.

### R08-14 — Low: category-specific stockout behavior is hard-coded

**Location:** `packages/sim-core/src/market/sellOut.ts:7-10,167`.

Stockout splits select specific category IDs in engine code, and new category IDs silently use C07's split. This violates the content-driven market rule and makes new content behave as an unrelated category. **Smallest fix:** move the splits to validated content with a documented legacy default; test an additional category and old-content compatibility. Coordinate contracts and content changes.

### R08-15 — Low: ERP's draft projection includes a candidate not yet added

**Location:** `apps/web/src/screens/erp/index.tsx:34-37,81-87,111`.

Changing the PO editor changes `afterDraft` via `preview`, even before “Cập nhật nháp”, while the adjacent purchase total uses `draft.commands`. The panel labeled as calculated from the draft can show mutually inconsistent totals. **Smallest fix:** calculate the saved-draft cash flow from `draft.commands`, and label any candidate preview separately. Test changing the editor without adding the PO.

### R08-16 — Low: auth maintenance lacks indexes and expiry cleanup

**Location:** `server/src/auth-store.ts:15-18,24,37-38,92-95,117-129`.

Login-token expiry/email scans, owner conflict checks and account-session deletion have no matching leading indexes. Expired sessions are not removed, so retained session data and maintenance costs grow over time. **Smallest fix:** add indexes for actual lookup and expiry paths and bounded expired-session cleanup, without deleting active sessions; verify plans on both databases.

### R08-17 — Low: repeated helpers and oversized route module increase drift risk

**Location:** `packages/test-harness/src/cli.ts:5`, `packages/test-harness/src/plan-cli.ts:5`, `packages/test-harness/src/experiment-cli.ts:8`, `packages/test-harness/src/experiments/economy.ts:4`; `apps/web/src/screens/report/index.tsx:12`, `apps/web/src/screens/report/summary.tsx:7`; `server/src/app.ts:614-735`.

Several entry points duplicate the source-resolution hook, and the two report files duplicate a nullable basis-point formatter. A change in only one copy can create inconsistent behavior. The 735-line server module also combines unrelated PvE, PvP, report and developer routes, making transaction and authorization changes harder to review. **Smallest fix:** reuse an existing shared helper for each true duplicate, and extract one cohesive server route group at a time without changing behavior. Preserve route tests. The evaluated worker may need separate hook handling.

## Test and coverage notes

The CLI artifact test does assert output, but it damages existing output as described in R08-05. The missing important cases are called out with each finding: notably in-flight PvE edits, repeat saves with unchanged commands, custom experiment plans across thread counts, schema boundary values, concurrent task accepts and independent-match database progress. This review did not establish that any test is wholly assertion-free or cannot fail, nor that every uncovered path is listed. No `shortcut:` condition was verified as newly satisfied; existing opening-order work is in flight and was not treated as merged. No complete file-size inventory or performance profiling was performed.

## Ranked top 10 — do next

Each item is intended as a separate task with at most 400 changed lines; split further if needed. Contract changes require coordinator approval, and tests should be added under the named owners.

1. **Protect the acceptance index** (R08-01). Owner: `scripts/agents/accept-task.sh`, script tests. Reject unrelated staged changes or use an isolated index.
2. **Make branch updates compare-and-swap** (R08-02). Owner: `scripts/agents/accept-task.sh`, script tests. Abort rather than overwrite a concurrent advance.
3. **Protect in-flight PvE draft edits** (R08-03). Owner: `apps/web/src/App.tsx`, `apps/web/src/api/draft.ts`, web tests. Keep the submitted revision and local edits consistent.
4. **Fix repeat-save idempotency** (R08-04). Owner: `apps/web/src/api/draft.ts`, web tests; server tests only if needed. Preserve exact replay semantics.
5. **Isolate experiment test artifacts** (R08-05). Owner: `packages/test-harness/src/experiment-cli.ts`, `packages/test-harness/test/experiment.test.ts`. Avoid overwriting user results.
6. **Preserve custom plan semantics across worker counts** (R08-06). Owner: `packages/test-harness/src/experiment.ts`, harness tests. Fall back to serial for nonregistered plans.
7. **Validate schedulable event ranges and category SKUs** (R08-07/08). Owner: `packages/contracts/src/content.ts`, contracts and sim-core tests; coordinator-approved contract changes. Reject invalid boundary cases before matches start.
8. **Index owner lookups** (R08-10). Owner: `server/src/app.ts` schema initialization, server database tests. Check SQLite and PostgreSQL plans.
9. **Remove fabricated report opening stock and fix ERP preview labeling** (R08-12/15). Owner: `apps/web/src/screens/report/`, `apps/web/src/screens/erp/`, web tests. Show only supported quantities and distinguish unsaved previews.
10. **Reduce database contention and ledger round trips** (R08-09/11). Owner: `server/src/db.ts`, `server/src/app.ts`, server database/concurrency tests. First batch ledger inserts; separately scope locks only with proven same-match, cap and auth safety. If this exceeds 400 changed lines, split batching and locking into two tasks.

Lower-priority follow-up: address synthetic outlet IDs and content-driven stockout splits with contract coordination; add auth cleanup/indexes; consolidate duplicate helpers and extract a cohesive route group. Existing unresolved findings remain tracked in their original reviews and are not displaced by this list.
