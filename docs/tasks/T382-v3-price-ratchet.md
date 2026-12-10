# T382 — utility-v3: stop the shelf-clearing price cap from ratcheting NPCs to the floor (R22 finding 2)

Read `AGENTS.md`, `docs/reviews/r22-npc-same-seat.md` (finding 2 and the NPC trace step 3–4), then `packages/sim-core/src/npc/utility-v3.ts` (clearing cap ~104–116, candidates/forecast/utility/softmax ~128–219), `utility-v1.ts` (`estimateDemand` ~30–41), `market/reorder.ts` (retailer cover ~5, 119–128). Ponytail full. Model: gpt-6.1-sol.
Owner paths: `packages/sim-core/src/npc/**`, `packages/sim-core/test/**`. No contracts/content/harness edits. This lane already holds T379 (do not undo it).

## Evidence (Actions `npcs-97d5db6`, 16 seeds, 112 rotations, new par)
BRAND_BUILDER wins **78.6 %**, every other profile 0–3.6 %, the service2 player ~10.7 %; no bankruptcies. R22: the clearing cap turns unsold own shelf stock into a hard maximum price, so most profiles slide to the grid floor (p95 for C07) and cannot recover; BRAND's softer liquidity/carrying preferences escape it.

## CTO rulings
- Change `utility-v3` in place (no production matches; goldens regenerated on the cloud). v1/v2 byte-identical.
- No category/event names in code.

## Do
1. Make the shelf-clearing signal a **utility penalty or soft bound**, not a hard exclusion of legal price candidates: every legal grid price stays a candidate, and an unsold-shelf signal lowers the utility of higher prices in proportion to the excess cover beyond what retailers normally hold (`market/reorder.ts` target cover), not to any positive shelf stock.
2. Allow price recovery: when own shelves are at or below the retailer target cover, no clearing pressure applies.
3. Keep RNG draw count and order unchanged where possible (same softmax over the same candidate list shape); if the candidate list must grow, say so.
4. Tests: (a) a fixture where shelves equal retailer target cover keeps p100 selectable and chosen when its utility is highest; (b) excess cover still lowers the chosen price; (c) a previous floor price can move back up. Run `npx vitest run packages/sim-core/test/npc-utility-v3.test.ts packages/sim-core/test/npc-utility-v3-compose.test.ts packages/sim-core/test/npc-v3-profile-tuning.test.ts` and `npm run typecheck -w @tc/sim-core`. List golden/hash tests that now fail (expected), without updating them.

## Hard limit from the user
Do **not** run `npm run experiment|sweep|plan|tune-npc`, harness conformance/tech-golden suites or `beta-perf`: the user's PC must stay free. The coordinator measures strength on the cloud.
