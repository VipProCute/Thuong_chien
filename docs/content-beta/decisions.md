# Beta decisions (user and coordinator)

Source of truth for choices the GDD leaves open. Gap ids refer to `gaps.md`.

## User decisions (2026-12-01)
| Gap | Decision |
|---|---|
| Scope | Go-live = full GDD Beta S5: 52-week matches for PvE **and** PvP, 1+7 companies, 20 industries, tech shop (S3), S4 channels/risks, sector switching. 12 weeks stays only as a fast test format. |
| U01 | **5 regions** (GDD maximum). Industrial and residential keep their M1 data; three new regions get game-assumption data (see U07). |
| U03 | **12 opening outlets** per company, as GDD §15; rents, wages and catchments are rebalanced for this baseline. |
| U07 | Missing numbers = **game assumptions with a written reason**, anchored on quick public Vietnamese market research where possible (like `docs/seed-rationale.md` for M1), then tuned by balance experiments on Modal. Never present a game assumption as real market data. |
| U06 | **PvP enabled for 52 weeks, and humans may play disruption cards on each other** from week 8, with the GDD §7.5 anti-teaming rules (shields, per-target limits). Hazards and cards keep the "Hòa bình" switch for Tutorial/Casual. |

## Coordinator defaults (to apply in B0 contracts; user may override later)
- U02: use the GDD's 60 illustrative goods as the goods catalogue (3 per industry); the 76 GDD SKUs are technology products. Stable ids: `<categoryId>-<nn>`.
- U04: extend storage to ambient / chilled / frozen / fresh with explicit outlet capability flags; region-specific rents and wages are content fields.
- U05: C04 tea is not online-eligible in Beta; "large pack" = the industry's largest pack in the catalogue.
- U08–U20 (shop, risk and effect edge cases): the B0 contracts task picks the simplest deterministic rule consistent with the cited GDD sections and lists each choice here, one line each, for coordinator review.
