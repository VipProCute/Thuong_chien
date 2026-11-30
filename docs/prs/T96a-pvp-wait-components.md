T96a PvP waiting, report-ack and connection components
Scope: docs/design/screens/08-pvp-waiting.html, apps/web/src/screens/pvp/
What: Mockup and props-only ReadyWaitPanel (seat chips with ready/deciding/disconnected-NPC cues, timer kept visible), ReportAckBar (N/M viewed, countdown, ack button hides after ack), ConnectionAlert (retry). Counts use connected seats, the ones that can block a phase.
Tests: npx vitest run src/screens/pvp -> passed (coordinator); worker ran web 82/82, typecheck clean. Mockup checked in the design preview.
Limits: not wired into the HUD, polling or server actions yet (T96).
Worker: gpt-6.1-terra · Reviewer: Claude Opus (coordinator)
