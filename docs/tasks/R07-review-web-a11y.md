# R07 — accessibility and UX review of the web app (read-only)

Owner paths: create `docs/reviews/r07-web-a11y.md` only. Read-only everywhere else; never edit code.

## Scope
`apps/web/src/**` (App shell, HUD, home, lobby, login, setup, DMS, ERP, HRMS, report, pvp components), `docs/design/README.md` principles (3-second readability, HUD always visible, no hover-only info, 44 px targets on phone, colour never the only cue, Vietnamese money format), `docs/design/screens/*.html` (intended look).

## Look for (each: severity high/medium/low, file:line, who is affected and how, smallest fix)
- Keyboard: every action reachable and visible focus; focus moves sensibly after route changes, Ready, errors, dialogs/drawers; no keyboard traps; shortcuts (`apps/web/src/shell/shortcuts.ts`) do not fire inside inputs.
- Screen readers: labels for inputs/buttons/icons, `aria-live` for timer/ready/ack/news updates without spamming every second, headings order, tables with headers.
- Visual: colour-only cues (rivals, alerts, money tone), contrast of text tokens on surfaces, 390 px layouts (container queries), text that overflows with long Vietnamese names or 7 rivals.
- UX: confusing copy (Vietnamese), missing empty/loading/error states, destructive actions without confirmation, money/number formats not Vietnamese style.
End with a ranked "fix before playtest" list of at most 10 items.

Final report in the AGENTS.md shape (Tests: none, review only).
