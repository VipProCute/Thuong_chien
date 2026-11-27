# T17 — HRMS screen: headcount by group (route `hrms`, mockup `docs/design/screens/04-hrms.html`)

Follow `docs/tasks/SCREEN-RULES.md`. GDD §3.3 (158–170, row 0★ `hrms.manual` only).

- Table of roles sales / warehouse / admin: headcount (`view.state.company.workforce`), weekly wage (read-only), daily capacity (`content.roles`), weekly cost, utilisation if the last report gives it (else "—").
- Hire / layoff by group: per role a count Stepper and buttons → `draft.add({ type: 'HIRE' | 'LAYOFF', role, count })`; layoff cannot exceed headcount; show the projected weekly wage bill including draft commands.
- Wage change: `Locked` "Cần HRMS 1★" with the default wage shown read-only, exactly as the mockup.
- Selectors to test: projected headcount and wage bill after draft, layoff cap, capacity per day.
