# T123 — no fabricated opening stock in the report; ERP preview clearly unsaved (R08-12, R08-15)

Owner paths (touch nothing else): `apps/web/src/screens/report/**`, `apps/web/src/screens/erp/**`, their tests. No dependencies. **Ponytail lite.**
Read `docs/reviews/r08-repo-audit.md` R08-12 and R08-15. Show only quantities the report actually carries (remove derived "opening stock" numbers the data does not support, or label them as estimates if the review says so); mark ERP previews of unsaved commands visibly as "Chưa lưu" until the draft is saved. One test per finding.
Acceptance: `npm test -w apps/web`, `npm run typecheck -w apps/web`. Do not commit. Final report in the AGENTS.md shape.
