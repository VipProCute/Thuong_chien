# T10c — UI data components (owner: `packages/ui/src/composites/data.ts` + files it re-exports under `packages/ui/src/composites/data/`)

Read `AGENTS.md` — **Ponytail level lite: full visual fidelity, never simplify the look.** Then `docs/design/README.md` (inventory + interaction notes), `docs/design/screens/00-components.html`, `02-dms-week.html`, `03-erp.html`, `05-week-report.html`, `06-mobile-dms.html` for exact DOM and classes, and the existing primitives in `packages/ui/src/primitives/` (reuse Button, Chip, Badge, Card, Stepper, Locked, Money).
Another agent builds the shell components (`composites/shell.ts`, icons, Stepper fix) at the same time; do not touch those files or `src/index.ts` (it already re-exports `./composites/data.js`). For icons use `<svg className="tc-icon"><use href="#i-…"/></svg>` with the ids from `00-components.html`.

## Do exactly this — one file each under `src/composites/data/`, exported from `data.ts`
- `AlertCard` — priority 1–3 styling, title, body, action link; `onOpen(clusterId)`; selected state when its cluster is focused.
- `DataTable<T>` — columns `{key, header, align, render, sortable}`, sortable header look and `aria-sort`, numeric columns right-aligned with tabular nums, row highlight (for the alert → cluster jump), sticky header, empty state slot. Phone: `CardList` variant rendering each row as the card layout in 06.
- `Drawer` — right side on desktop, bottom sheet on phone (container query classes from the design), focus trap, `Escape` closes, returns focus to the opener, never covers HUD/tabs/Ready.
- `MapPin` and `Minimap` — pin with states (selected, stock-out, competitor present with the shape+colour per company) and the minimap card from 02; `onSelect(id)`.
- `EmptyState`, `LoadingState`, `ErrorState` (with retry button).
- `StatDelta` — value with up/down delta used in the report KPI row (05).
No data fetching, no app state: props in, callbacks out.

Run `npm test -w packages/ui` and `npm run typecheck -w packages/ui`. Add one pure test for the DataTable sort comparator (numbers, Vietnamese strings with `localeCompare('vi')`, stable on ties).
