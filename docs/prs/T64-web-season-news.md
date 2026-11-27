T64 Web: season strip on SETUP, market news on DMS and the report, tester event flags
Scope: apps/web/src/screens/setup/{index.tsx,styles.css,seasons.ts}, dms/{index.tsx,news.tsx,news.css}, report/index.tsx, tester/TesterPanel.tsx, apps/web/test/{seasons,news,tester}.test.ts, docs/tasks/T64-web-season-news.md
What: SETUP shows a 12-week strip with the season bands that overlap the match (needs startWeekOfYear, hidden otherwise), with Vietnamese effect phrases and no numbers; DMS shows "Tin thị trường" (WARNING first, then EVENT, then SEASON; region/category names; còn N tuần), hidden when empty; MARKET_EVENT alert links to the news panel; the report shows next-week news; the tester panel sends events on/off, start week and a forced event id.
Tests: vitest apps/web/test 59 passed; typecheck clean; build OK.
Limits: tested on fixtures only; the server sends news after T63. The coordinator checks the look in the browser after T63/T61.
Worker: gpt-6.1-terra · Reviewer: Claude Opus
