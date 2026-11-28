T80b Freeze the annealed NPC parameters for utility-v1
Scope: packages/sim-core/src/npc/utility-v1.ts (NPC_PARAMS values), docs/model/npc-utility-v1.md (frozen-theta results)
What: best theta from `npm run tune-npc -w packages/test-harness -- --iterations 200`, stopped at iteration 90 (best energy 0.032 since iteration 40, seeds 1-10). The news parameters keep the T62 defaults.
Tests: NPC, run-round, npc-utility and npc-strength tests 336 passed, 1 skipped. npc-strength on 50 seeds (T78 content): sensible player wins 72.25% (was 95.75%), best plan 77.25% (was 96.25%), NPC profiles 10.25 / 4.25 / 13.25% (were 1.75 / 2.5 / 0), bankruptcy 0%.
Limits: strength gate not met (targets 20-40% / <=60% / 15-40%); energy on 50 seeds is 0.158 against 0.032 on the 10 tuning seeds. Next steps are listed in the design note.
Worker: Claude Opus (coordinator), tuner from T80
