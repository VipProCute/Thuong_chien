T65 G4 "information has value" experiment + logit-v2 parameter sources
Scope: packages/test-harness/src/experiments/g4-information.ts, packages/test-harness/test/g4-information.test.ts, docs/model/logit-v2.md (parameters table), docs/PLAN-MARKET.md (G4 row)
What: Paired arms on events-on matches: ignore vs reads-news (cover 14 +/- 7 days when its own seat has a public UP/DOWN warning or event; only the player's own projection/report is read). G4.2 perturbs beta and demand by +/-20 % on cloned content. Every logit-v2 parameter is listed with its source or "assumption".
Tests: g4-information test passed (coordinator); 50-seed run (worker): G4.1 FAIL - reads-news wins 12/50 (24 %), ties 22, losses 16, median profit 172.3M vs 188.97M; G4.2 PASS (all folds <= 1.16x).
Limits: result is provisional (T82 content in flight). The rule is crude: G4 needs either a better news-reading player or stronger, more reliable warnings - a follow-up decision, not tuned here. Runner has no per-arm events flag; events-on evidence is in results/g4-information/events-on.csv.
Worker: gpt-6.1-sol · Reviewer: Claude Opus (coordinator)
