T123 Report shows no fabricated opening stock; ERP separates unsaved previews (R08-12, R08-15)
Scope: apps/web/src/screens/{report,erp}/index.tsx, apps/web/test/{report,erp}.test.ts
What: The weekly report no longer derives an opening-stock number the data does not carry; ERP computes saved purchase orders separately from candidate (unsaved) ones and labels the preview as not yet saved.
Tests: report + erp tests pass (coordinator); web typecheck clean (worker). Remaining web failures at the time were in draft/PvP tests being edited by T120.
Worker: gpt-6-luna · Reviewer: Claude Opus (coordinator)
