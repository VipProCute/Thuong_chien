T83 New server matches play with seasons and events (gate G3 passed)
Scope: server/src/app.ts (DEFAULT_EVENTS 'on'), server/test/news.test.ts (default is 'on'; round 1 shows only SEASON news)
What: after G3 passed on 50 seeds (T61), new matches store events: 'on' and a seeded startWeekOfYear; saves without the field stay off and replay unchanged. The harness default stays events off, because balance (G2) is judged with events off.
Tests: server 47 passed.
Worker: Claude Opus (coordinator)
