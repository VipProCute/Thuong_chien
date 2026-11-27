T45 Stepper: vi-VN numbers and spaced units; Card className/flush
Scope: packages/ui/src/primitives/{Stepper,Card}.tsx, packages/ui/test/stepper.test.ts, apps/web/src/screens/{erp,hrms}/index.tsx (unit workarounds removed)
What: formatStepperValue (vi-VN: 1.500, 3,2) for the unfocused display and the hint; stepperHint puts one space before a unit ("toi da 30 ngay") except "%" ("110%", coordinator tweak); Card accepts className and flush (existing tc-card__body--flush). ERP/HRMS no longer pass units with a leading space.
Tests: npm test -w packages/ui -> 5 passed; npx vitest run apps/web/test -> 42 passed (coordinator run)
Limits: while focused the input shows the raw number for editing; the parser still accepts integers only
Worker: claude-haiku - Reviewer: coordinator
