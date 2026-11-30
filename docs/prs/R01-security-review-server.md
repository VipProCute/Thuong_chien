R01 Security and correctness review of the server (PvP lobby included)
Scope: docs/reviews/security-server-pvp.md
What: 12 findings (F01-F12) on IDOR/legacy PvE routes reachable in PVP matches, cookie-independent abuse limits, Origin/CSRF and cookie isolation, atomic deadline and failure recovery, and side channels (public eventRules, dev planner, uncaught errors), with a ranked top-5 to fix before PvP testing.
Tests: none, review only.
Limits: static review; findings feed the T92/T93 briefs and a hardening task.
Worker: gpt-6.1-sol · Reviewer: Claude Opus (coordinator)
