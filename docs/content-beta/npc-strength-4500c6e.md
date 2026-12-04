# NPC strength on balanced seats (Modal, commit 4500c6e)

`beta-npc-strength --seeds 4 --seats 1 --npc-model utility-v3 --player service2 --arms p100-c14,p105-c14,p110-c14 --rotate-profiles --player-seat public-best` (84 matches, 1,034 s, ~0.13 USD). Content: T262d + T262e. Events/risks off. Log `run-4500c6e-npc-balanced.log`.

| Result | Value | Target |
|---|---|---|
| Sensible player (p100) win share | 0 / 28 | 20–40 % — FAIL |
| p105 win share | 0 / 28 | — |
| Best frozen plan (p110) win share, in-sample | 21 / 28 = 75 % | ≤ 60 % held-out — FAIL (no held-out sample) |
| NPC bankruptcy | 0 % | ≤ 2 % — PASS |
| Profile win shares | COST_LEADER 14 %, COVERAGE_BUILDER 14 %, DIGITAL_OPTIMIZER 14 %, SERVICE_CHAMPION 7 %, BRAND_BUILDER 29 %, BALANCED 21 %, LEAN_OPERATOR 0 % | each 5–40 % — 6/7 PASS |

The player (public-best) always chose residential-C11. Player profit: p100 715M, p105 812M, p110 981M; revenue only falls 4.72B → 4.59B (−3 %) for +10 % price. **Pricing 10 % above list is a dominant plan**: demand at the firm level is too price-inelastic, so the sensible p100 player loses and p110 wins 75 %. Next: measure own-price elasticity per category (`beta-price-response`, G1 band −3.5…−0.7) and recalibrate before more NPC work. LEAN_OPERATOR never wins (minor; re-check after the price fix).
