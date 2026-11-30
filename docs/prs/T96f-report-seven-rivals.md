T96f Report and DMS screens with up to 7 rivals (PvP)
Scope: apps/web/src/screens/{report,dms}/ (rival lists, selectors, styles), apps/web/test/{report,dms}.test.ts
What: Rival lists handle 0-7 rivals sorted by share; rival-a/b/c colours for the first three, a neutral token plus a distinct shape and text label for 4-7 (colour is never the only cue); only same-seat rivals show market share, others show "Khác khu/ngành" instead of 0 %.
Tests: web 21 files, 142 passed; typecheck clean (coordinator). Browser check on a 1-human PvP match after week 1: 7 rivals listed with shapes, same-seat share 36.8 %, others "Khác khu/ngành".
Worker: gpt-6.1-terra · Reviewer: Claude Opus (coordinator)
