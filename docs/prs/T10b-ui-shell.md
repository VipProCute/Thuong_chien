T10b UI shell components and Stepper typing fix
Scope: packages/ui/src/icons.tsx, packages/ui/src/composites/shell.ts, packages/ui/src/composites/shell/, packages/ui/src/primitives/Stepper.tsx, packages/ui/test/shortcuts.test.ts
What: IconSprite with all 23 design symbols + Icon; Hud (week, phase, TimerRing, KPI tiles, alert bell; compact phone variant), TimerRing (aria-live only at 10 s and 5 s), AppTabs with 1/2/3 hints and BottomTabBar, ReadyButton idle/confirmed/locked, ToastRegion + useToast clear of HUD/timer, useShortcuts ignoring keys typed in inputs. Stepper keeps typed text locally and clamps on blur/Enter/buttons (fixes "45" -> "105").
Tests: npm test -w packages/ui -> 3 passed; typecheck clean (coordinator run)
Limits: no browser interaction test yet; visual check happens when the screens are built; @tc/ui index export lands with T10c
Worker: gpt-6.1-terra (Ponytail lite) - Reviewer: coordinator
