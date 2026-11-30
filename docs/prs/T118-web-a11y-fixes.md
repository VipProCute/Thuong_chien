T118 Web accessibility/UX fixes from review R07 (items 1-10)
Scope: apps/web/src/** files named by R07-01..10, their tests
What: Enter no longer hijacks focused controls to commit Ready; home scrolls on short screens; report loading/failure are separate with a retry that restores progression; Tab/Shift+Tab leave the non-modal drawer; countdowns moved out of live regions (announce seat counts and 10/5/0 s thresholds only); report's DMS actions give accurate guidance; lobby inputs show announced Vietnamese errors; 44 px phone steppers; match-history errors show with retry; a polite region announces tab/phase/week changes.
Tests: web 22 files, 169 passed; typecheck clean (coordinator).
Limits: no screen-reader or rendered-browser walkthrough; R07-11..17 (lower priority) not done.
Worker: gpt-6.1-sol · Reviewer: Claude Opus (coordinator)
