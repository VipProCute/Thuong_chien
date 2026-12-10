T393 NPC pivots: target estimate scaled by own realized/proxy ratio; gain must also cover the investment
Actions npcs12-3b1281e showed ~4 of 8 companies switching sector every match. Target = public seat proxy × clamp(own trailing contribution / own seat proxy, 0, 1); pivot only when gain ≥ total investment (fee + refit + storage + liquidation loss). Coordinator moved three standalone policy-test thresholds to the new rule (20M, 5-week window, 29M).
Worker gpt-6.1-sol: sector-recovery + v3 tests 77 passed; sim-core 2561 passed before the three threshold updates; typecheck 0.
