# S19 — focused vs unfocused 3★ timing (T337, 20 seeds per arm)

Command: `npm run experiment -w packages/test-harness -- beta-tech-timing --seeds 20` (34 min locally; 500 seeds ≈ 14 h serial). Summary: `tech-timing-20seeds-summary.json`.
Buyer: real shop/reroll/focus commands over 52 weeks, no NPCs or restocking (a cash-drawdown diagnostic, not an operating-company ROI trial). Abandons when cash cannot cover the next required SKU purchase plus two weekly payrolls. Focus starts after the target is owned.

| Family / tier | Arm | Reached 3★ | Week median / p90 | Abandoned | Median rerolls to 3★ | Median reroll spend to 3★ |
|---|---|---:|---:|---:|---:|---:|
| DMS / 1 | Focused | 20/20 | 10 / 10 | 0% | 3 | 15M |
| DMS / 1 | Unfocused | 20/20 | 10 / 11 | 0% | 5 | 25M |
| ERP / 2 | Focused | 20/20 | 10 / 10 | 0% | 3 | 15M |
| ERP / 2 | Unfocused | 20/20 | 11 / 15 | 0% | 13.5 | 67.5M |
| SCM / 3 | Focused | 11/20 | 10 / 13 | 45% | 10 | 50M |
| SCM / 3 | Unfocused | 2/20 | 12.5 / 13 | 90% | 23.5 | 117.5M |
| AI Forecast / 4 | Focused | 0/20 | — | 100% | — | — |
| AI Forecast / 4 | Unfocused | 0/20 | — | 100% | — | — |

Timing and spend columns are conditioned on reaching 3★. Including failed runs, median reroll spend to the outcome: SCM 137.5M focused / 200M unfocused; AI Forecast 127.5M per arm.

**Reading:** focus works as intended (tier 2: p90 10 vs 15 weeks, rerolls 3 vs 13.5). Tier 3 is reachable mainly with focus; tier 4 is not reachable from cash alone in this buyer. Whether a real operating company (with sales income) reaches tier 3–4 3★ is a balance question for B-tech, not an engine defect.
