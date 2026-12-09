T368b zod hot loops: channel content/history validated once per round, internal *Validated transitions, NPC draft pre-checks
Public entry points (applyChannelCommand, resolveSiteOpenings, closeSite, activateSites, online channel functions) still parse in and out; player commands still pass CommandSchema.safeParse. The round parses channel content and channel state once and calls internal `*Validated` transitions on them; utility-v3 rejects impossible drafts before full validation and memoizes reservation prefixes.
Behaviour unchanged: tech-golden seeds 1-3 (52 weeks) keep their pinned hashes.
Speed (Colab 8 cores, sha 5de883a): tech-golden 52-week match 175-195 s per seed (T368: 559-635 s), ~3.2x faster. Local beta-perf alone: weeks 1-2 8.85 s before.
Tests: Colab 5de883a sim-core 2461 passed | 1 failed (beta-perf wall-clock 14.9 s > 12 s while the whole suite ran 8-wide; passes alone, see below), harness conformance tech-golden 3 passed, server pvp-full-length 5 passed (1,051 s). Worker: focused channel/validation/NPC 188 passed, typecheck 0.
Limit: internal `*Validated` helpers trust engine-owned content/state; output state is re-parsed only above the schema's size bounds.
