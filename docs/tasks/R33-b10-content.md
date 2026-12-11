# R33 — B-10 after T404: which content numbers make online fit only where the GDD wants it?

Review only. Read `AGENTS.md` (note: never run test suites or experiments on this machine), `docs/reviews/r30-b10-hop.md`, GDD row B-10 in `docs/Thuong_Chien_Online_GDD_TDD_v1.3_Final.md` (search "B-10") and the online-channel section it cites, `packages/content/src/beta-channels.ts` (online terms: fees, shipping, reach), the SKU packs/prices for C03 C05 C16 C17 C18 C19 C20 in `packages/content/src/`, `packages/sim-core/src/channels/online.ts` (fees, settlement, returns) and the T401/T404 forecast in `packages/test-harness/src/channel-player.ts`. Model: gpt-6.1-sol. Write **one file**: `docs/reviews/r33-b10-content.md`. Do not change code/content. Reading CSV/JSON with small Python scripts is fine (files are ≤ 15 MB); no `node`, no `npm`.

## Evidence
`b10s-09ba662` (T404 player provisions stock for a positive forecast; 8 seeds × 7 industrial Hợp seats × 3 arms × 52 weeks). Merged: `I:/AnhTu/Side_Project/_tc_gha_out/b10s-09ba662/merged/{summary.json,rows.csv,weekly.csv}`; shards `…/b10s-09ba662-<i>/b10s/s<i>/`. Earlier: `b10r-1063cb5/merged` (T401, no provisioning), `b10h-1d60150` (T398).
- C03, C05, C16, C17, C20: **never open**; every week rejected `forecast` (416/416 marketplace).
- C18: marketplace 13,284 orders, wins vs GT 7/8, median +146.8M; D2C 13,184 orders, 7/8, +210.4M. Small (one-pack) orders losing: 89/3,954 and 73/3,902.
- C19: marketplace 13,698 orders, **8/8**, +322.5M; D2C 8,290, 7/8, +127.9M. Small orders losing 91/4,670, 65/2,958.
- Gate status: online profitable in Hợp categories — only 2/7; small orders lose — no (~2 %); no category beats GT every seed — no (C19 marketplace 8/8).

## Questions
1. **Per-order economics by category.** For each of the 7 categories and both kinds: one-pack and typical-basket contribution = online price − COGS − platform/payment fee − seller shipping − packing − expected returns, from content numbers (show the arithmetic). Why are C18/C19 profitable even on one pack, and the other five negative even on a basket?
2. **Is the never-open result the content or the forecast?** With no own history the T401 forecast uses content terms; check whether it is right for those five categories (e.g. reach, conversion, new-customer cost). If the forecast is biased, say where.
3. **GDD intent.** Quote (≤ 15 words each) what B-10 and the channel section require: which categories online should suit, the small-order loss, non-dominance. Translate into numeric targets per category.
4. **Smallest content change set** that meets all three conditions on paper: e.g. a fixed per-order shipping/packing floor so one-pack orders lose everywhere, per-kind fee %, reach, D2C setup — at most three numbers, each with the arithmetic showing the before/after per-order margin for all 7 categories, and what it could break (B-1 profile balance, GT economics, other regions, goldens/content tests to update).
5. Rank the candidates; name the one to try first.

## Report
`docs/reviews/r33-b10-content.md`: verdict first (≤ 8 bullets), then one section per question with file/line citations and arithmetic, then the recommendation. Final chat report in the AGENTS.md shape.
