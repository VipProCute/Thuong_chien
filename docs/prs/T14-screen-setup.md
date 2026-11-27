T14 Setup screen: city map with Blender art, region and category pick
Scope: apps/web/src/screens/setup/, apps/web/test/setup.test.ts
What: Three map layers (flat SVG fallback, Blender art, interactive regions and pins), locked regions visible but not selectable, region side panel with public stats, category picker, Ready calls startMatch then refresh; competitors hidden before start. T22 fit it to the reviewed MapPin API (onSelect).
Tests: npx vitest run apps/web/test/setup.test.ts -> 3 passed; web typecheck 0 errors; build ok (coordinator run); played in the browser: region + category -> week 1 PREPARE
Limits: pixel comparison with the mockup still to do (browser pane was hidden)
Worker: gpt-6-luna, fixes gpt-6.1-terra (Ponytail lite) - Reviewer: coordinator
