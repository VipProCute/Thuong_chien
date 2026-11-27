T36 Post rent and logistics costs
Scope: packages/sim-core/src/ledger/index.ts, packages/sim-core/src/round.ts, packages/sim-core/test/{ledger,round}.test.ts, docs/seed-rationale.md
What: payRent and payLogistics ledger helpers; one expense() path in round.ts for wages, rent and logistics (cash first, unpaid part becomes a payable); region weeklyRentVnd posted once per week on day 7; logistics = packs delivered x 300 VND per delivery day (named const, shortcut until the rate is in content). profitLastWeek now includes both.
Tests: sim-core 370, harness 30, server 17, content 9 passed; typecheck clean (coordinator run, gated)
Limits: logistics rate 300 VND/pack is an assumption (GDD 2.2 gives none). BALANCE: with rent, logistics and real NPC competition (T47) the best 50-seed policy is back to about -11.5M median weekly profit - rebalance task next
Worker: claude-sonnet - Reviewer: coordinator
