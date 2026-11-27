# T10a — UI styles + primitive components (owner: `packages/ui/src/**`, `packages/ui/test/**`)

Read `AGENTS.md` — **Ponytail level lite: full visual fidelity to the design, never simplify the look.** Then `docs/design/README.md` (component inventory), `docs/design/tokens.css`, `docs/design/components.css`, and `docs/design/screens/00-components.html` (every state of every component).

## Do exactly this
1. Copy `docs/design/tokens.css` and `docs/design/components.css` unchanged into `packages/ui/src/styles/` and export them via `packages/ui/src/styles.css` (`@import` both + the Be Vietnam Pro Google Fonts `@import` the design uses). The React components use these `tc-` classes; do not write new CSS unless a state the README lists has no class (then add it at the end of components.css with a comment).
2. Primitive React components (TSX, function components, typed props, `forwardRef` only where a focusable element needs it), one file each in `packages/ui/src/primitives/`: `Button` (variants primary/secondary/plain/danger, sizes, loading, disabled), `Chip`/`Badge`, `Locked` (wraps a disabled control and shows the "Cần XYZ n★" chip with `aria-describedby`), `Stepper` (min/max/step, keyboard ↑/↓, disabled at caps, shows "tối đa N"), `Segmented` (presets, radio-group semantics, arrow keys), `KpiTile` (label, value, delta with sign colour), `Card` (title/subtitle/actions slots), `Money` (formats VND as the design does: `220 tr`, `10.500đ`, `+14,2 tr`; pure `formatVnd` helper exported too).
3. `packages/ui/src/index.ts` exports all primitives and `formatVnd`.
4. Tests `packages/ui/test/format.test.ts`: `formatVnd` cases copied from the design mock values (220 000 000 → "220 tr", 10 500 → "10.500đ", 14 200 000 signed → "+14,2 tr", negative, 0). Only this pure test — no DOM test setup.
5. Visual check is done by the coordinator; make class names and DOM structure match `00-components.html` exactly so the CSS applies.

Run `npm test -w packages/ui` and `npm run typecheck -w packages/ui`.
