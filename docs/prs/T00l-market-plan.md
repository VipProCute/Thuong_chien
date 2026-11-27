T00l Market dynamics plan and engine integration guide
Scope: docs/PLAN-MARKET.md, docs/ENGINE-INTEGRATION.md, docs/PROGRESS.md, AGENTS.md
What: Docs only. Measured on paired seeds that the price index (95-110%) does not change units sold, even with spare shelf stock. Plan T52-T66 with gates G1-G4: market model seam first, then price response (logit-v2), rebalance, seasons and seeded random demand events, research pack. Integration guide: how a market model or another engine plugs in, the rules a model must keep, research use (target design; its status table says what exists today). PROGRESS next steps reordered to follow the plan; one AGENTS rule points market work to the guide.
Tests: n/a (no code changed)
Limits: the model seam, experiment runner and events are planned, not built; the second supply ceiling is not identified (T52)
Worker: coordinator (Sonnet 5.5, Fable 5.2) - Reviewer: user
