# T379 — utility-v3: stop self-blocking GT delivery caps and money-losing channel openings (R22 findings 1 and 3)

Read `AGENTS.md`, `docs/reviews/r22-npc-same-seat.md` (findings 1 and 3, with file:line evidence), then `packages/sim-core/src/npc/utility-v3.ts` (cap loop ~220–226), `npc/channel-risk-policy.ts` (~70–121), `round.ts` GT delivery/limits (~1093–1137, 1233), `channels/online.ts` cost terms, `packages/content/src/beta-channels.ts`. Ponytail full. Model: gpt-6.1-sol.
Owner paths: `packages/sim-core/src/npc/**`, `packages/sim-core/test/**`. No contracts/content/harness edits.

## CTO rulings (do not re-open)
- Change `utility-v3` **in place**: there are no production matches yet, so no new model id or replay shim. Golden hashes will change; the coordinator regenerates them on the cloud. Keep v1/v2 behaviour byte-identical.
- No category or event names in code (`AGENTS.md`).

## Do
1. **GT caps (finding 1).** v3 must not create a weekly `SET_GT_DELIVERY_LIMIT` from the opening request snapshot when that would cap below what stock/staff/routes already limit, and never a 0 cap for a partnered cluster/SKU. Smallest fix: emit no cap (the engine default is uncapped) unless the cap protects something real (the existing short-life skip stays); if an NPC already has a stored cap from an earlier week, lift it with the largest legal value rather than leaving a stale 0 (check `validate.ts` ~751–758 for what is legal). Test: a fixture week where opening requests are 0 for a cluster/SKU must leave daily orders deliverable.
2. **Channel ROI (finding 3).** Before `OPEN_ONLINE_CHANNEL`, `OPEN_RETAIL_SITE` and before giving a channel a share in `SET_CHANNEL_MIX`, require a positive expected weekly contribution from public/own data: per order = online price − platform fee − cheapest landed unit cost × packs per order − per-order fulfilment (packing/shipping), times expected weekly orders, minus weekly fixed cost; for owned stores use the site's weekly fixed cash cost and the shelf margin. Use the most conservative basket the content allows when no own history exists (state the value in a one-line comment). Keep the existing affordability checks. Also close nothing new: if an open channel's measured own contribution (own report) was negative for the last 2 weeks, set its mix share to 0 (no new close command).
3. Tests: one per rule (cap lifted / never 0; marketplace with negative unit economics not opened; positive case opens). Run `npx vitest run packages/sim-core/test/npc-utility-v3.test.ts packages/sim-core/test/npc-channel-risk-policy.test.ts` plus any v3 test you touch, and `npm run typecheck -w @tc/sim-core`. Report which golden/hash tests now fail (expected) without updating them.

## Hard limit from the user
Do **not** run `npm run experiment|sweep|plan|tune-npc`, the harness conformance/tech-golden suites or `beta-perf`: the user's PC must stay free. The coordinator measures strength on the cloud.
