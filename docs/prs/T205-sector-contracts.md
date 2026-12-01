T205 Sector switching and research-data contracts (new file, not wired)
Scope: packages/contracts/src/sector.ts, packages/contracts/test/sector.test.ts, docs/contracts-beta/sector.md, docs/tasks/T205.md
What: strict zod content, state-slice, command (exported as a CommandSchemas tuple) and owner-projection schemas with GDD-sourced bounds; edge-case rules in docs/contracts-beta/sector.md for coordinator review. Missing economics stay nullable "to measure". T206 wires exports, the command union and optional MatchState slices.
Tests (Modal, HEAD + T202–T205): contracts 15 files, 454 passed; contracts typecheck exit 0.
