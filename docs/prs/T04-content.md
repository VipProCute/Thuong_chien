T04 An Phu M1 scenario content
Scope: packages/content/, docs/seed-rationale.md
What: Map an_phu with 2 open regions (industrial, residential) plus locked ones, 4 slice categories (C01, C06, C07, C16) x 3 SKUs, 12 GT outlets in fixed-id clusters (3-outlet factory-gate cluster for the design's alert), cohorts, suppliers, roles, 500M start cash; loadContent(version). Every number sourced or marked assumed in seed-rationale.md.
Tests: npm test -w packages/content -> 7 passed; typecheck clean (coordinator run)
Limits: 6 outlets per open region; 16 other categories at beta
Worker: gemini-3.8-flash-high - Reviewer: coordinator
