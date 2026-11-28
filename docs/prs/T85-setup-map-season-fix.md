T85 Setup: keep the map visible next to the season strip; one strip row per season name
Scope: apps/web/src/screens/setup/{index.tsx,seasons.ts,styles.css}, apps/web/test/seasons.test.ts
What: found in the browser after T64/T61. The season strip took the left column's height and the map card shrank to 54 px. The map now keeps at least 420 px and the left column scrolls; on narrow screens it stacks as before. Same-name seasons (the industrial pay week repeats every 4 weeks) share one row, with one details line ("T3, T7, T11"), so the strip drops from 7 rows to 3.
Tests: web 63 passed (new seasonRows test); typecheck clean; build OK. Seen in the browser at 1280 px: map 420 px, strip 3 rows; industrial region facts, category fit and margin, DMS "Tin thị trường" and the report's "Tin thị trường tuần tới" all render.
Worker: Claude Opus (coordinator)
