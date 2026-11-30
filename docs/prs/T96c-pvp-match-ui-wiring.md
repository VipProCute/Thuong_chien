T96c Wire the PvP waiting / report-ack UI into the match app
Scope: apps/web/src/{App.tsx,api/client.ts,api/useMatch.ts}, apps/web/test/{api.test.ts,hook-runtime.ts,pvp-match.test.tsx,useMatch.test.ts}
What: ackReport call; in PvP the match shell shows ReadyWaitPanel after Ready (drafts read-only), ReportAckBar in REPORT instead of the PvE next-week action, ConnectionAlert after repeated errors; drafts keyed by seat; timer uses phaseDeadline or room.reportDeadline. Coordinator fix from the browser smoke: PvP now polls every 2 s in every live phase (SETUP and PREPARE before Ready included), because the poll is the heartbeat; before, a player who took over 10 s to decide was handed to the NPC.
Tests: web 16 files, 111 passed; typecheck clean (coordinator). Browser smoke (host in the browser, second player by curl): lobby -> start -> setup confirm -> Ready -> "1/2 ready" wait panel -> report with "0/2 viewed, 0:24" ack bar -> ack -> "waiting for others" -> second ack -> week 2 PREPARE.
Limits: PvE-only report action hidden with shell-scoped CSS. Stock days showed 0 correctly (no stock bought in week 1).
Worker: gpt-6.1-sol · Reviewer: Claude Opus (coordinator)
