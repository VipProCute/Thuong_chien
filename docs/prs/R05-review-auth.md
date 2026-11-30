R05 Security review of email magic-link login and my-matches
Scope: docs/reviews/r05-auth.md
What: Ranked go-live fixes: login CSRF and unauthorized owner adoption (R05-01), session-backed access and complete logout (R05-02), fixed validated production public URL against Host-header injection (R05-03), scanner-safe confirmation so mail scanners cannot burn links (R05-06), link protection and shared mail-abuse limits (R05-04/05), hidden per-address throttle state and full-origin comparison (R05-07/08).
Tests: none, review only. Follow-up: T108i.
Worker: gpt-6.1-terra · Reviewer: Claude Opus (coordinator)
