# Rules for every screen task (T14–T18)

- **Ponytail level lite: full visual fidelity.** The mockup in `docs/design/screens/` is the spec — same layout, same `tc-` classes and DOM structure, same Vietnamese copy, all states (empty, loading, error, disabled, locked, selected, focus). Do not simplify the look.
- Own only `apps/web/src/screens/<route>/**` and `apps/web/test/<route>.test.ts`. Entry: `apps/web/src/screens/<route>/index.tsx` with `export default function <Name>Screen(props: ScreenProps)`. The shell (`App.tsx`) renders HUD, tabs, Ready and toasts — never render those yourself.
- Read first: `AGENTS.md`, `docs/design/README.md`, your mockup, `apps/web/src/screens/types.ts`, `packages/ui/src/index.ts` (reuse every component that exists: Card, KpiTile, DataTable/CardList, Stepper, Segmented, Locked, AlertCard, Drawer, MapPin, Minimap, StatDelta, Empty/Loading/ErrorState, Money/formatVnd, Icon), `packages/contracts/src/{commands,api,report,state}.ts`.
- Data comes only from props: `view.state` (own company + public competitor signals), `content` (public, no hidden demand), `report`. No fetching except what the task names. Never compute authoritative economics in the UI; show what the server state/report says.
- Player actions = `draft.add(command)` with commands that parse with `CommandSchema`. Features the GDD gates above 0★ are shown with `Locked` exactly as the mockup does.
- Phone layout: the design's container-query classes; no horizontal scrolling for core actions; 44px touch targets.
- Put derived values (selectors such as "packs requested per cluster", "cash after draft") in a plain `selectors.ts` next to the screen and test them in `apps/web/test/<route>.test.ts`. No DOM test setup.
- Run `npx vitest run apps/web/test/<route>.test.ts`, `npm run typecheck -w apps/web`, `npm run build -w apps/web`. The coordinator checks the screen visually against the mockup in the browser.
