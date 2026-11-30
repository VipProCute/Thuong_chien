# T96h — PvP SETUP restores the player's own confirmed pick after reload (R03-08 web side)

Owner paths (touch nothing else): `apps/web/src/screens/setup/index.tsx` (initial selection only), its tests. No other files. No dependencies. Ponytail **lite**.

## Read first
`RoomViewSchema.yourPick` in `packages/contracts/src/api.ts` (0.9.4: the caller's own confirmed `{ regionId, categoryId }` in PvP SETUP, never others'); `apps/web/src/screens/setup/index.tsx` (how the selected region/category state is initialised).

## Do exactly this
When `props.view.state.room?.yourPick` exists, initialise (and, if the user has not touched the selection yet, sync) the selected region and category from it, so after a reload the map, the category list and the "Đổi lựa chọn" state match what the server has. PvE unchanged.

## Tests
PvP SETUP with `yourPick` renders that region and category selected; without it, nothing preselected; PvE unchanged.

## Acceptance (run, paste summary lines)
- `npm test -w apps/web`, `npm run typecheck -w apps/web`
Do not commit. Final report in the AGENTS.md shape.
