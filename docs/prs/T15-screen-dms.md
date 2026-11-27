T15 DMS screen: alerts to cluster, delivery limits, generic price index, minimap
Scope: apps/web/src/screens/dms/ (index.tsx, selectors.ts, styles.css), apps/web/test/dms.test.ts
What: Top-3 report alerts as AlertCards that focus their cluster (rows + minimap pin; also from focusClusterId); cluster x SKU table / phone card list with open-order packs, delivery-limit Stepper capped at requested packs per day, shelf stock and stock-out days; price-index presets 95/100/105 + 95-110% stepper with the example wholesale price (same 100d floor as the server), per-SKU price Locked "DMS 1 star"; open outlets in-region (server decides) and Locked other-region; desktop minimap, phone full-screen map drawer; draft summary.
Tests: npx vitest run apps/web/test -> 34 passed incl. dms selectors; web typecheck 0 errors; build ok (coordinator run)
Limits: the worker's final report was lost (coordinator edited the worker script while it ran - bash re-reads scripts); screen-specific styles.css (54 lines) adds table column widths and phone card tweaks on top of components.css; visual comparison with 02/06 mockups still to do
Worker: gpt-6.1-sol (Ponytail lite) - Reviewer: coordinator
