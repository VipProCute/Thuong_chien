R02 Review of the session-5 sim-core diff (T82, T87, T90)
Scope: docs/reviews/r02-sim-core-session5.md
What: Two T82 bugs (opening orders skip the chilled-storage rule and ignore shared outlet credit), the T87 lonely-seat rule lacked a general two-company cap, the T90 compatibility test compared the resolver with itself, and the required RoundResult.reports broke external engines. Coordinator decisions: lonely-seat-first plus a two-company cap is the policy (implemented); RoundResult.reports is optional (implemented); T82 bugs go back to the T82 worker; T90 hash identity is checked against HEAD at merge.
Tests: none, review only.
Worker: gpt-6.1-terra · Reviewer: Claude Opus (coordinator)
