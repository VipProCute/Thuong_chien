T63 Server: start week, events switch, market news in the owner projection
Scope: server/src/app.ts, server/test/{news,plan}.test.ts, docs/tasks/T63-server-news-projection.md
What: new matches store events: DEFAULT_EVENTS ('off' until gate G3) and startWeekOfYear picked by seedFor(seed,'start-week',0) from content.scenarioStarts. Every owner projection recomputes newsFor(cfg, content, eventSchedule(cfg, content), round), at most 8 items, plus startWeekOfYear; the schedule is never stored or sent; report news passes through. Plan route rejects an unknown forceEventId with 400 UNKNOWN_EVENT.
Tests: server 47 passed (12-week no-leak check on Ready/state/report bodies with one season and one event, old configs still play, defaults, plan route); typecheck clean.
Limits: events stay off for new matches until G3 passes (T61).
Worker: gpt-6.1-sol · Reviewer: Claude Opus
