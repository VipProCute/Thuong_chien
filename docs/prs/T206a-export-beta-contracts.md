T206a Export the Beta contract files from @tc/contracts
Scope: packages/contracts/src/index.ts
What: re-export tech.ts, channels.ts, risk.ts and sector.ts so engine, server and web tasks import them from @tc/contracts. No name collisions (typecheck clean). Command-union spreading, optional MatchState slices, fixtures and the version bump remain T206.
Tests: contracts typecheck exit 0; contracts suite (local, tree also holds T115 WIP).
