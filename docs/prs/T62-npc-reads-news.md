T62 NPCs read public market news and the season
Scope: packages/sim-core/src/npc/{index,rules-v1,utility-v1,news}.ts, src/run-round.ts (config passed to NPC decisions), test/npc/news.test.ts, test/run-round.test.ts; packages/test-harness/src/tune-npc.ts (coordinator: bounds for the two new parameters); docs/tasks/T62-npc-reads-news.md
What: both NPC models call newsFor() for the round, the same public news a player sees. A SEASON/EVENT covering the NPC's own region x category multiplies expected demand by 1 +/- newsTrust using the public demandDirection; a WARNING adds warningCoverDays of cover; the adjustment ends when the news ends. Never reads content.events. Defaults: newsTrust / warningCoverDays 0.20/3 (cost leader), 0.25/2 (coverage), 0.15/1 (digital). With no config or events off, behaviour is byte-identical.
Tests: NPC, run-round, npc-strength and npc-utility tests 342 passed, 1 skipped (39 new news tests, including fairness when hidden event magnitudes change); sim-core and harness typecheck clean.
Limits: the new parameters are untuned defaults.
Worker: gpt-6.1-sol · Reviewer: Claude Opus
