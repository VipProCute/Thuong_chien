# T62 — NPCs read public market news and the season

Owner paths (touch nothing else): `packages/sim-core/src/npc/**`, `packages/sim-core/test/npc/**`, `packages/test-harness/test/npc-*.test.ts`.
Do not touch `round.ts`, `market/**`, `events/**`, contracts, content, server or web. No dependencies.

Read first:
- `AGENTS.md` (Ponytail **full**; fairness: an NPC sees what a player sees);
- `docs/model/npc-utility-v1.md`;
- `packages/sim-core/src/npc/{rules-v1,utility-v1}.ts`;
- `packages/sim-core/src/events/**` (`newsFor`, `seasonOf`);
- `packages/contracts/src/report.ts` (`MarketNews`).

## Do
1. NPCs get the same news the player sees at the start of PREPARE: `newsFor(config, content, eventSchedule(config, content), state.round)`.
   - The decide function needs `config`. Add it as an optional last argument to `decideNpcCommands`/`NpcModel.decide`, and update the three callers' types (server, harness `match.ts`, `experiments/economy.ts`) in a follow-up request if they are outside your paths. **List them under Requests; do not edit them.**
   - With no config, or events off, behaviour is byte-identical.
2. **Both models.** A news item (SEASON, EVENT or WARNING) whose scope covers the NPC's own region × category adjusts its demand belief for the next purchase:
   - EVENT / SEASON: each news item carries the public `demandDirection` (`UP` | `DOWN` | `MIXED`, added by the coordinator after T59: the sign of the item's demand effect, which a player also reads in the text). Multiply the expected weekly demand by a profile-specific `newsTrust` in that direction (`MIXED` = no change). Never read `content.events` (hidden).
   - WARNING: hold extra cover equal to `warningCoverDays` (profile parameter, 0–7).
   - When the news ends, the belief returns to the history fit.
3. Fairness test: changing the magnitude of `content.events` effects (same sign, so the same public news) does not change NPC commands.

## Acceptance
- `npm test -w packages/sim-core`, `npm test -w packages/test-harness`, `npm run typecheck -w packages/sim-core`

Do not commit. Final report in the AGENTS.md shape.
