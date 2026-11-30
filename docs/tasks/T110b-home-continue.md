# T110b — home page "Tiếp tục trận" list

Owner paths (touch nothing else): `apps/web/src/api/client.ts` (one call), `apps/web/src/screens/home/**`, `apps/web/src/App.tsx` (pass data to HomeScreen only), tests. No server/packages changes (another worker adds the route and DTO in parallel — code against the shape below; if `MyMatchesResponseSchema` is not exported yet when you run tests, define the call's parsing against the shape locally and list it under Requests). No dependencies. **Ponytail lite.**

## API (built in parallel, T110a)
`GET /api/my/matches` → `{ matches: [{ matchId, mode: 'STANDARD_PVE'|'PVP', phase, round, roomStatus?, updatedAt }] }` (max 20, newest first; empty without a cookie).

## Do exactly this
1. `client.ts`: `getMyMatches()`.
2. Home: above the three cards, when the list has unfinished matches, a card "Tiếp tục trận" listing up to 5: mode label ("Chơi với máy" / "Chơi nhiều người"), "Tuần N/12", phase in Vietnamese (same labels as the HUD), relative time ("5 phút trước"), a "Tiếp tục" link to `?match=<id>`; a "Xem trận đã xong" disclosure for FINISHED ones. Loading: skeleton row; error: hide the card silently (home must still work offline).
3. Tests: list renders with links; finished ones are under the disclosure; error hides the card; empty hides the card.

## Acceptance (run, paste summary lines)
- `npm test -w apps/web`, `npm run typecheck -w apps/web`
Do not commit. Final report in the AGENTS.md shape.
