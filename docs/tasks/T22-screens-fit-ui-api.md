# T22 — make the setup, ERP and report screens fit the merged `@tc/ui` API (owner: `apps/web/src/screens/{Setup,erp,report}/**`, `apps/web/test/{setup,erp,report}.test.ts`)

Read `AGENTS.md` (**Ponytail lite** — the look must not change) and `docs/tasks/SCREEN-RULES.md`.

While these screens were written, `packages/ui/src/composites/data/*` temporarily held an unreviewed version with extra props. It was reverted to the reviewed version, which is the API to use. **Do not edit `packages/ui`.** Read the real prop types in `packages/ui/src/composites/data/*.tsx` and `packages/ui/src/composites/shell/*.tsx`, then fix the screens:

- `Setup/index.tsx`: `MapPin` requires `onSelect` — pass the region/outlet select handler.
- `erp/index.tsx`: give `DataTable`/`CardList` the row type (`DataTable<PurchaseOrderRow>` etc.) so `row`/`po`/`item` are typed; remove casts to `never`.
- `report/index.tsx`: build columns as `DataColumn<TableRow>[]`, `rowKey` as `(row: TableRow) => string`, and use only the props `AlertCard` and `StatDelta` actually declare (map `title/text/action/size/cardTone` onto what exists, or wrap with the same `tc-` classes the mockup uses so the look is unchanged).
- Also rename the folder `Setup` → `setup` (routes are lower case; the shell lookup is case-insensitive but the repo convention is lower case).

Done when `npm run typecheck -w apps/web` has **zero** errors, `npx vitest run apps/web/test` passes and `npm run build -w apps/web` succeeds. Report each prop you mapped and anything the reviewed component cannot express (as a Request; do not add it yourself).
