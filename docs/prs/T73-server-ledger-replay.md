T73 Server persists ledger entries and replay inputs
Scope: server/src/app.ts, server/test/persistence.test.ts, docs/tasks/T73-server-ledger-replay.md
What: review #9 and #10. ledger_entries(match_id, tx_id PK) appended in the same transaction as round_results; round_results gains commands_json (all companies' accepted commands) and prepare_state_json (the locked snapshot resolved), added by guarded ALTER so old databases open. Nothing new reaches owner responses.
Tests: npm test -w server -> 34 passed (stored entries sum to balance deltas; resolveWeek(prepare, commands) reproduces state_hash weeks 1-2; old schema opens; no NPC commands in responses); typecheck clean (coordinator run).
Limits: no migration of rows written before this change (columns are NULL there).
Worker: gpt-6-luna · Reviewer: Claude Opus
