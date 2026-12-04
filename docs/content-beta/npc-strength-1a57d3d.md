# Price dominance after T262g (Modal, candidate 1a57d3d)

Content: T262e + T262g (supplierBetaBps 60,000 for every category). Player service2, NPCs utility-v3, rotated profiles, public-best seat (always residential-C11), events/risks off. Logs `run-1a57d3d-npc-g2.log`, `run-1a57d3d-price-g.log`; baseline `run-3f22f05-price-s2v3.log`.

## NPC strength (4 seeds × 7 rotations × 4 price arms = 112 matches)
| Arm | Player wins | Player profit | Best NPC (seat, profit, score) | Player score |
|---|---|---|---|---|
| p95 | 0/28 | 619M | BRAND_BUILDER new_urban-C10, 912M, 13,486 | 10,392 |
| p100 | 0/28 | 672M | BRAND_BUILDER new_urban-C10, 892M, 13,279 | 10,942 |
| p105 | 0/28 | 748M | BRAND_BUILDER new_urban-C10, 902M, 13,392 | 11,740 |
| p110 | 0/28 (was 21/28) | 896M | BRAND_BUILDER residential-C11, 1,004M, 14,392 | 13,298 |

- **The p110 dominance is gone**: when the player prices 10 % up, the rival NPC in the same seat takes the outlets and wins.
- Profile win shares 4–21 %, 6/7 in the 5–40 % band (LEAN_OPERATOR 3.6 %); NPC bankruptcy 0 %.
- **Sensible player still wins 0 %**: the winner sits in new_urban-C10, which pays more than the player's public-best pick (residential-C11). Ranking is across all seats, so seat choice decides the match while seats differ up to 2.5× by design.

## Price response, service2 + utility-v3, 20 sample seats
Baseline (3f22f05) 11/20 in G1 (−3.5…−0.7); T262g 11/20 (C05, C16, C19 drop out near the edges; C13, C18 join). Elasticities move toward stronger response where several distributors compete (C02 −1.7 → −2.3, C09 −1.9 → −2.7, C11 −2.5 → −3.2). Still off: C01 (packs rise with price), C03/C06/C08 (flat, supply/pack-mix), C10/C20 (too elastic).
