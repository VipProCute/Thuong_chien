# T10b — UI shell components (owner: `packages/ui/src/composites/shell.ts` + files it re-exports under `packages/ui/src/composites/shell/`, `packages/ui/src/primitives/Stepper.tsx`, `packages/ui/src/icons.tsx`)

Read `AGENTS.md` — **Ponytail level lite: full visual fidelity, never simplify the look.** Then `docs/design/README.md` (inventory + interaction notes), `docs/design/screens/00-components.html` and `02-dms-week.html` for exact DOM and classes, and the existing primitives in `packages/ui/src/primitives/` (reuse them: Button, KpiTile, Chip, Money).
Another agent builds the data components in `composites/data.ts` at the same time; do not touch it or `src/index.ts` (it already re-exports `./composites/shell.js`).

## Do exactly this
0. Fix `Stepper.tsx`: keep the typed text in local state while focused; clamp and call `onChange` on blur, Enter or the ± buttons, not on every keystroke (today typing "45" with min 10 gives 105). Escape restores the last value.
1. `src/icons.tsx` — `IconSprite` component rendering the `<svg><symbol …></svg>` sprite copied verbatim from `00-components.html` (hidden, `aria-hidden`), plus `Icon({name, size})`. Export both from `shell.ts`.
2. Components under `src/composites/shell/`, one file each, exported from `shell.ts`:
   - `Hud` — top bar: week n/12, phase chip, `TimerRing` (seconds left, warning < 10 s, critical < 5 s, styles from design), the KPI tiles (tiền mặt, lợi nhuận tuần trước, thị phần, tồn kho ngày, alert bell with count). Props are plain values; formatting via `formatVnd`. Compact variant for phone (`06-mobile-dms.html`).
   - `TimerRing` — standalone, `aria-live="polite"` announces only at 10 s and 5 s.
   - `AppTabs` — DMS / ERP / HRMS tabs with `1/2/3` hints and a dot for unseen alerts; `role="tablist"`, arrow-key navigation. Phone variant = `BottomTabBar` (06).
   - `ReadyButton` — states idle / confirmed / locked exactly as the design, `Enter` hint.
   - `ToastRegion` + `useToast()` — toasts placed so they never cover the HUD or timer (design rule), auto-dismiss 4 s, `role="status"`.
   - `Shortcuts` hook `useShortcuts({ '1': fn, '2': fn, '3': fn, 'm': fn, 'Enter': fn, 'Escape': fn })` — ignores key presses while focus is in an input/textarea/contenteditable.
3. No data fetching, no app state: props in, callbacks out.

Run `npm test -w packages/ui` and `npm run typecheck -w packages/ui`. Add one pure test `test/shortcuts.test.ts` for the "ignore when typing in an input" decision function.
