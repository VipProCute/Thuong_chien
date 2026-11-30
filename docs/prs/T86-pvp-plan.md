T86 PvP plan (S6): design doc and task split T88-T97
Scope: docs/PLAN-PVP.md, docs/tasks/T86-pvp-plan.md
What: Current single-human assumptions with file:line, target lobby -> setup -> Ready barrier -> report-ack flow, 0.9.0 contract shape, server/web changes, fairness rules, and ten tasks with dependencies. Coordinator renumbered tasks to T88-T97 and decided: room/owner data stays in the server room table, not in MatchState.
Tests: none, doc only.
Limits: five open questions use the recommended defaults until the user says otherwise.
Worker: gpt-6.1-terra · Reviewer: Claude Opus (coordinator)
