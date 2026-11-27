T10a UI styles and primitive components
Scope: packages/ui/ (src/styles, src/primitives, src/index.ts, test/format.test.ts, tsconfig.json, package.json)
What: Design tokens.css/components.css copied unchanged and exported as @tc/ui/styles.css; Button, Badge, Chip, Locked (visible "Can X n star" chip via aria-describedby), Stepper (keyboard, caps, "toi da N"), Segmented (radio group), KpiTile, Card, Money + formatVnd. Coordinator enabled JSX/DOM in the ui tsconfig (brief had left it unowned).
Tests: npm test -w packages/ui -> 1 passed (7 format cases); typecheck clean (coordinator run)
Limits: Stepper clamps on every keystroke, so typing a number when min > 9 jumps (fix in T10b item 0); icons need the design SVG sprite mounted by the app shell
Worker: gpt-6.1-terra (Ponytail lite) - Reviewer: coordinator
