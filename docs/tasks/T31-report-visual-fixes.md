# T31 — report screen fixes (owner: `apps/web/src/screens/report/**`, `apps/web/test/report.test.ts`)

Read `AGENTS.md` (**Ponytail lite**), `docs/tasks/SCREEN-RULES.md`, `docs/design/screens/05-week-report.html`. Coordinator's review of a real week-1 report:

1. "Lợi nhuận tuần −17,7 tr" is drawn in **green**. Negative values must use the danger tone, positive the profit tone, zero neutral — same rule for every money KPI. Put the tone rule in `selectors.ts` and test it.
2. The block "Cách đọc số liệu (ví dụ minh họa)" always shows the mockup's example 100 → 60 → 40 ⇒ 40 · 20 even when the real week is 100 → 100 → 0 · 0. Fill it with the real numbers of the cluster×SKU row with the most deliveries (start stock = warehouse stock + delivered, delivered, shelf sold, end warehouse, end shelf); hide it when the week has no deliveries.
3. "Tuần tiếp" must be the visible primary action at the bottom on phone (the shell will stop showing its locked Ready button in REPORT — task T28).

Run `npx vitest run apps/web/test/report.test.ts`, `npm run typecheck -w apps/web`.
