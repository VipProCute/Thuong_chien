# T30 — DMS cluster table layout (owner: `apps/web/src/screens/dms/**`, `apps/web/test/dms.test.ts`)

Read `AGENTS.md` (**Ponytail lite: full fidelity**), `docs/tasks/SCREEN-RULES.md`, `docs/design/screens/02-dms-week.html` (the cluster × SKU table) and `06-mobile-dms.html`. Coordinator's review at 1440×900:

1. From the second cluster on ("Kỳ Túc Xá"), columns no longer line up with the header: the Stepper column is narrower, "/ngày" wraps into "/n gà y", SKU and đơn chờ shift. Cause: each cluster is its own `<table>` and later tables hide their `<thead>` (see `styles.css`). Use **one** table with cluster group rows (`tc-table__group` as in the mockup), so all rows share one column grid; delete the CSS that hid headers and the per-column width hacks that become unnecessary.
2. The cap hint "tối đa N/ngày" must sit on one line under the stepper as in the mockup, not wrap beside it.
3. Keep alert → cluster focus working (scroll + highlight the group rows).

Run `npx vitest run apps/web/test/dms.test.ts`, `npm run typecheck -w apps/web`. The coordinator re-checks in the browser.
