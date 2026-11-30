# T96f — report and DMS screens with up to 7 rivals (PvP)

Owner paths (touch nothing else): `apps/web/src/screens/report/**`, `apps/web/src/screens/dms/**` (only where competitors/rivals are listed), their tests. Do NOT touch App.tsx, api, other screens, packages, server. No dependencies. **Ponytail lite: full visual fidelity.**

## Why
PvP matches have 8 companies, so `report.competitors` and `state.competitors` hold up to 7 rivals; the screens were designed for 3 (`docs/design/screens/05-week-report.html`, `02-dms-week.html`). Rival colours in tokens are `rival-a/b/c` only.

## Do exactly this
1. Find every place that lists or charts competitors (grep `competitors` in those folders). Make them work for 0–7 rivals: no overflow at 1280 px and 390 px, readable labels, sort by market share descending, show the player's own row first if the design does.
2. Colours: keep `rival-a/b/c` for the first three; rivals 4–7 use a neutral token with a distinct **shape/pattern or text label** (colour is never the only cue — design rule 4 in `docs/design/README.md`). Add no new CSS file; a small style in the component is fine if a token-based class is missing.
3. Only rivals in the player's own seat (same regionId and categoryId) show market share; others show "Khác khu/ngành" instead of 0 % (PROGRESS next step about seat rivals). Use the fields already in `PublicCompanySignal`.
4. Tests: render with 0, 3 and 7 rivals; same-seat rival shows share, other-seat rival shows "Khác khu/ngành"; order by share.

## Acceptance (run, paste summary lines)
- `npm test -w apps/web`
- `npm run typecheck -w apps/web`
Do not commit. Final report in the AGENTS.md shape.
