# T369 — owned-store economics candidate (M10): a store must be able to pay for itself

Read `AGENTS.md`, `docs/tasks/BETA-COMMON.md`, `docs/content-beta/channels-smoke.md` (T341, T347, T358 formulas and C11/C15 shares, T361), `docs/content-beta/decisions.md` (T347, T358, T361 records), `packages/content/src/beta-channels.ts`, `packages/content/src/beta-regions.ts` (households, outlets, positions), `packages/sim-core/src/market/models/choice.ts` (point attraction: `serviceWeight`, outlet affinity, distance), `packages/test-harness/src/channel-player.ts` (how `gt-owned` staffs and stocks the store). Ponytail full. Model: gpt-6.1-sol.
Owner paths: `packages/content/src/beta-channels.ts` (+ outlet/site affinity values in Beta content files only if that is where the store's attraction lives), `packages/content/test/**`, `docs/content-beta/channels-smoke.md` (append T369), `docs/content-beta/decisions.md` (append T369). No engine or contracts change; if one is needed, stop and put it under Requests.

## Measured today (Modal 93f3a24, industrial-C10, 16 seeds, 52 w, utility-v3 opponents, `channelPlayer` p100-c14)
| arm | median profit | range | bankrupt | store wages | store contribution |
|---|---:|---|---:|---:|---:|
| gt-only | −198M | −253…−140M | 0/16 | 0 | 0 |
| gt-owned | −386M | −510…−155M | 5/16 | 162M | −60M (median) |

gt-owned beat gt-only in **0/16** seeds. Raw rows: `I:/AnhTu/Side_Project/_tc_modal_out/chan-93f3a24/s*/runs/*.json` (data only; never run anything from there). Note gt-only itself loses because this player buys DMS/ERP/TMS prerequisites (99M capex + fees) — that is the channel prerequisite, keep it.

## Coordinator ruling (CTO, 2026-12-08)
An owned store is a real option for a suitable seat: on suitable seats `gt-owned` should beat `gt-only` in roughly **30–60 %** of paired seeds (never all), with store payback inside the 52 weeks when it wins. It must not dominate GT anywhere (B-10).

## Do
1. From the T358 formulas and today's rows: per store-week, what sales would cover wages + fixed cost at the current price/COGS? What first-pass share does that need vs the ~8 % one store gets now?
2. One content candidate, smallest set of changes, choosing among: store staffing (`staffRequired` 2 → 1), store attraction in content (service/affinity terms the choice model already reads for owned points), weekly fixed/rent, opening cost. Do **not** raise GT costs to make the store look better. Every changed value in a decisions.md table (old → new, why, "game assumption, to measure").
3. Content tests: values validate; a bounded `chooseDay` fixture (as T358 did) shows the new first-pass share; nothing else in Beta content moves.
4. Write the Kaggle command (beta-channels, 4 seats × gt-only/gt-owned, sharded by seat) in channels-smoke.md. Beta golden hashes may change if content read by every match changes: say which.

## Hard limit from the user
Do **not** run `npm run experiment|sweep|plan|tune-npc`: the user's PC must stay free. Only `npm test -w @tc/content`, focused `npx vitest run <file>`, `npm run typecheck`.
