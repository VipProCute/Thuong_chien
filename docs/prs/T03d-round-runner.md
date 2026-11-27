T03d Round runner, setup and command validator on shared modules
Scope: packages/sim-core/src/{round,setup,validate,index}.ts, packages/sim-core/test/{round,setup,validate}.test.ts
What: createInitialState/startMatch (SETUP -> PREPARE), validateCommands (phase, ownership, ids, cash reservation against double spend), resolveWeek running 7 day substeps (receive POs -> deliver GT orders -> sellOutDay -> outletReorderDay -> collect/pay) on the rng, ledger and inventory modules; applies the four market integration notes; exports the NPC entry points. First version by gpt-6.1-terra (T03, stopped on permissions), finished and wired by gpt-6.1-sol.
Tests: npx vitest run packages/sim-core -> 85 passed incl. GDD 12.3 sell-in/sell-out/receivable split and daily delivery limit; typecheck clean (coordinator run)
Limits: shelf retail price and dated sales history are not persisted across weeks (contract change requested); EXPAND_OUTLETS rejected until acquisition cost is in content; test titles carry an "ERROR" prefix from a misread rule
Worker: gpt-6.1-terra + gpt-6.1-sol - Reviewer: coordinator
