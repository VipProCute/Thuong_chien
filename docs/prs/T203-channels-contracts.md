T203 Channel and site contracts (new file, not wired)
Scope: packages/contracts/src/channels.ts, packages/contracts/test/channels.test.ts, docs/contracts-beta/channels.md, docs/tasks/T203.md
What: strict zod content, state-slice, command (exported as a CommandSchemas tuple) and owner-projection schemas with GDD-sourced bounds; edge-case rules in docs/contracts-beta/channels.md for coordinator review. Missing economics stay nullable "to measure". T206 wires exports, the command union and optional MatchState slices.
Tests (Modal, HEAD + T202–T205): contracts 15 files, 454 passed; contracts typecheck exit 0.
