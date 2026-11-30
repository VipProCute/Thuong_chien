# R04 — async storage refactor review

Reviewed committed HEAD `30acff6`, including `git show HEAD:server/src/{db,app,rooms}.ts`, and the first-parent server diff of `427f5b5`. The concurrent, uncommitted PostgreSQL work was not reviewed. This is a static review: scenarios were not reproduced and no tests were run. Line numbers refer to committed HEAD, not the changing worktree. Severity: **bug**, **risk**, **nit**.

## Findings

### R04-01 — bug: concurrent match creation can exceed the owner cap

**Location:** `server/src/app.ts:250-262`.

With one slot left, two PvE create requests can both finish the awaited count before either inserts; both then insert, exceeding the cap. A PvE create can similarly race a room create. The formerly synchronous count/insert sequence did not yield to another request in this gap.

**Smallest fix:** Check the count and insert the PvE match in the same serialized transaction, sharing the serialization used by room creation. Test two concurrent creates at the cap, including a match/room pair.

### R04-02 — bug: Ready can return a report with a stale state

**Location:** `server/src/app.ts:431-436`.

Request A gets a PREPARE state from `lazyFinish` and yields. Request B resolves that round. A then reads the newly persisted prior result and constructs a response combining it with its old PREPARE state. The previously synchronous reads could not interleave this way.

**Smallest fix:** Read the state and corresponding result as one consistent transaction/snapshot before constructing the response. Test deliberately interleaved Ready requests.

### R04-03 — risk: PvE deadline decision can precede the actual write or resolution

**Location:** `server/src/app.ts:433-447, 566-575`.

A draft or Ready request can pass `lazyFinish` just before the deadline, then wait for the database queue until after it. The later transaction checks phase, round and version but does not re-evaluate the deadline. In particular a draft can be saved after the deadline, and a subsequent Ready can resolve using that draft. The new asynchronous gaps make this window materially larger. Whether a request admitted before the deadline should be honored is a policy question; if the intended boundary is transaction/lock time, this violates it.

**Smallest fix:** Decide the deadline policy explicitly. For lock-time semantics, re-read the state, current time and saved draft inside the write/resolution transaction; if expired, resolve with the previously saved draft and return the phase error after committing that resolution. Test a request held in the queue across the deadline and a concurrent deadline resolver.

### R04-04 — risk: failed rollback leaves the SQLite connection usable in an unknown state

**Location:** `server/src/db.ts:16-19, 43-53`.

An exception from the callback or COMMIT attempts ROLLBACK. If ROLLBACK itself throws, its error masks the original and later queued operations still run against a connection that could retain an open transaction. The queue does **not** wedge: its rejected tail is explicitly recovered. A BEGIN failure occurs before the `try`; no transaction has been successfully opened by that call, so it does not attempt rollback.

**Smallest fix:** Preserve/report both failures and close or mark the connection unusable when rollback fails; test injected callback, commit and rollback failures and that the queue releases without reusing a poisoned connection.

### R04-05 — risk: nested transactions have no independent rollback boundary

**Location:** `server/src/db.ts:34`.

Scoped `tx` simply invokes its callback. If a future caller catches an inner `t.tx` failure and continues, the inner writes can still commit with the outer transaction. No current nested call path was found.

**Smallest fix:** Reject nested transactions unless savepoint semantics are intentionally implemented and tested.

### R04-06 — risk: PostgreSQL must preserve SQLite transaction serialization

**Location:** `server/src/app.ts:300-309, 351-367, 408-426, 460-469`; `server/src/db.ts:43-45`.

The SQLite queue and `BEGIN IMMEDIATE` serialize read-modify-write transactions. Default PostgreSQL read-committed transactions alone do not: simultaneous joins can select the same seat number, simultaneous setup confirmations or acknowledgements can each miss the other's update, and Ready/deadline resolvers can act on the same prior state. This is a requirement for T106b, not a demonstrated defect in the committed SQLite adapter.

**Smallest fix:** Serialize the relevant transactions across connections and server instances, e.g. with a transaction-scoped advisory lock, or use correctly scoped row locks/serializable transactions with retries. Include creation-cap checks in the same locking scheme; add concurrent multi-connection tests.

### R04-07 — risk: committed SQL and types are SQLite-specific

**Location:** `server/src/app.ts:91-110, 236-237, 304, 332`; `server/src/rooms.ts:12`.

Startup/migrations use `PRAGMA` and SQLite introspection; queries use `json_extract`, `rowid` and `?` placeholders. `rowid` determines room-seat order. PostgreSQL `INTEGER` cannot hold epoch milliseconds, and drivers commonly return `COUNT(*)` and `BIGINT` as strings, so values must not be blindly assumed to be JS numbers. Running this schema and these queries unchanged against PostgreSQL fails or changes behavior.

**Smallest fix:** Provide dialect-specific schema/migrations and query handling, use a persisted stable seat order with migration preserving existing order, use `BIGINT` for timestamps and checked safe-integer decoding for counts and 64-bit values. Test migration and seat ordering as well as large timestamps.

## Audited paths without a verified regression

- **Outer-handle deadlocks:** No current `tx` callback was found awaiting the outer queued `db`, directly or through `roomView`, projection, lazy finish or private report. Apparent outer-handle calls at `server/src/app.ts:445, 482` are deferred and invoked only after the transaction finishes or rolls back. Such an awaited call inside a callback would deadlock the queue; keep passing the scoped handle to transaction helpers.
- **SQLite atomicity:** Join seat assignment, PvP setup finalization, PvP Ready/deadline resolution, and acknowledgement/advance remain within scoped transactions. The PostgreSQL serialization requirement above still applies.
- **Early error responses:** Former rollback branches use thrown `Rollback` values, causing rollback before their response. PvP draft expiry at `server/src/app.ts:541, 552` intentionally commits the completed deadline resolution before returning an error, matching the previous behavior; treating that response as a rollback would lose the resolution.

## Fix now, ranked

1. Make the owner match-cap check and insert atomic (R04-01).
2. Return a consistent state/report snapshot from Ready (R04-02).
3. Decide and enforce PvE deadline ordering, with queue-interleaving tests (R04-03).
4. Fail closed and retain diagnostic errors on rollback failure (R04-04).
5. Before enabling PostgreSQL, preserve transaction serialization and address SQL/type compatibility (R04-06, R04-07). Reject or specify nested transactions (R04-05).
