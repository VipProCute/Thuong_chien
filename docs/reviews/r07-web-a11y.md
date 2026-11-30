# R07 — Web accessibility and UX review

Static review of `apps/web/src` against `docs/design/README.md` and the screen handoff, with shared `@tc/ui` implementations inspected where the web app uses them. Locations refer to this working tree. Findings describe code-derived scenarios, not browser or assistive-technology reproductions. Severity reflects impact in the stated scenario.

## Findings

### R07-01 — High: Enter can commit Ready instead of activating the focused action

**Location:** `apps/web/src/App.tsx:172-178`; `packages/ui/src/composites/shell/Shortcuts.ts:3-15`.

The window-level Enter shortcut calls Ready and prevents the default action unless the target is a text input, textarea, select, or contenteditable. It does not exclude buttons or links. During preparation, a keyboard player pressing Enter on a preset, navigation link, or drawer button can commit their decisions instead of activating that control; outside preparation it can still suppress normal activation.

**Smallest fix:** Ignore Enter originating from interactive controls, preserving their native activation; add a keyboard regression test.

### R07-02 — High: Home can be clipped on a short screen

**Location:** `apps/web/src/App.tsx:47-55`; `apps/web/src/screens/home/HomeScreen.tsx:50-57`; `apps/web/src/screens/home/home.css:46-55`; `packages/ui/src/styles/components.css:34-41`.

Home is placed directly in the fixed-height, overflow-hidden viewport rather than in the scrolling `.tc-main`. On phones its three cards stack vertically, and saved matches add further height. When content exceeds the viewport, touch users cannot normally scroll to the lower choices or matches; keyboard focus may also land on clipped content.

**Smallest fix:** Give the home entry a full-height, vertically scrollable container, and verify it with saved matches and a short phone viewport.

### R07-03 — High: A failed report request can block PvE progression

**Location:** `apps/web/src/App.tsx:105-112`; `apps/web/src/screens/report/index.tsx:25-36`.

A failed report fetch shows a toast but offers no retry for that fetch. With `report` absent, the report screen returns an empty state before rendering its next-week action. A transient network failure can leave a PvE player unable to progress without reloading, while the empty-state copy implies the report has not yet been produced.

**Smallest fix:** Track report loading and failure separately and provide a retry action on the report screen.

### R07-04 — High: The non-modal DMS drawer traps keyboard focus

**Location:** `apps/web/src/screens/dms/index.tsx:124-125`; `packages/ui/src/composites/data/Drawer.tsx:15-25`.

The drawer declares `aria-modal="false"` but wraps Tab between its own controls. Keyboard users cannot reach the still-visible Ready button or tabs until they close it, contrary to the non-modal handoff.

**Smallest fix:** Remove Tab wrapping for this non-modal drawer; retain Escape and appropriate focus restoration.

### R07-05 — Medium: PvP live regions repeat the countdown every second

**Location:** `apps/web/src/screens/pvp/index.tsx:45-50,62-67`.

Both Ready waiting and report acknowledgement put the changing countdown in the same polite live region as the seat count. Screen readers may repeatedly announce or queue the whole status while players are trying to review information.

**Smallest fix:** Keep the visible clock outside the live region; announce seat-count changes and meaningful time thresholds separately, without per-second announcements.

### R07-06 — Medium: Report links to DMS do not navigate there

**Location:** `apps/web/src/screens/report/index.tsx:62-66`; `apps/web/src/App.tsx:125-128,184-188`; `apps/web/src/shell/routing.ts:16-21`.

The report's “Xem cụm ở DMS” actions set the requested tab and cluster, but `routeFor` always returns the report during REPORT. Players selecting a problem or opportunity remain on the report with no explanation.

**Smallest fix:** Support the intended read-only DMS view during REPORT, or replace the actions with accurate guidance for the next preparation phase.

### R07-07 — Medium: Short invite codes and whitespace-only names fail silently

**Location:** `apps/web/src/screens/lobby/LobbyScreen.tsx:25-33,50-59`.

A nonempty invite code shorter than eight characters passes the input's `required` constraint, but `submitJoin` ignores it without feedback. Names consisting only of spaces similarly pass native validation and are then ignored. Players, including screen-reader users, get no indication of what to correct.

**Smallest fix:** Validate trimmed names and code length on submission, show a Vietnamese error associated with the relevant field, and announce it or focus the invalid field.

### R07-08 — Medium: Small stepper buttons miss the phone target size

**Location:** `apps/web/src/screens/dms/index.tsx:56`; `apps/web/src/screens/hrms/index.tsx:70`; `packages/ui/src/styles/components.css:278-287`.

The small stepper buttons are explicitly 32 px wide with a 32 px minimum height, below the handoff's 44 px phone target. Players with limited dexterity or larger fingers have difficulty adjusting quantities accurately.

**Smallest fix:** At the phone container breakpoint, provide at least a 44 × 44 px target for each stepper button.

### R07-09 — Medium: Failed match-history loading looks like no history

**Location:** `apps/web/src/App.tsx:47-55`; `apps/web/src/screens/home/HomeScreen.tsx:38-43`.

A failed request sets the match list to `null`; after loading, the home screen hides the continue section for both failure and an empty list. Returning players cannot tell that a network error occurred or retry the request and may think their matches are missing.

**Smallest fix:** Represent failure separately from an empty list and show an error with a retry action.

### R07-10 — Medium: Route and phase changes lack focus or announcement

**Location:** `apps/web/src/App.tsx:125-128,184-212`.

Changing operational tabs or automatically changing phase replaces the main screen without moving focus or announcing the new screen. Keyboard and screen-reader players can remain on navigation controls without knowing that the content or report changed.

**Smallest fix:** On meaningful route or phase transitions, focus a programmatically focusable main heading or announce the new screen in a persistent polite region; preserve the existing cluster-specific focus behavior.

### R07-11 — Medium: Login success removes the focused form without feedback

**Location:** `apps/web/src/screens/login/LoginGate.tsx:51-62`; `apps/web/src/screens/login/LoginScreen.tsx:47-65`.

After requesting a login link, the form is removed and “Kiểm tra hộp thư” is rendered without focus movement or a persistent status announcement. A screen-reader user can miss both the success and the next instruction.

**Smallest fix:** Focus the new heading or announce the successful transition through a persistent polite status region.

### R07-12 — Medium: Undo-all can discard other screens' drafts

**Location:** `apps/web/src/screens/dms/index.tsx:117-120`.

The “Bản nháp · … thay đổi DMS” card contains “Hoàn tác hết”, but it calls the shared `draft.clear` for ERP and HRMS commands as well. A player may reasonably expect the card's action to clear only DMS decisions and lose work from other screens without a confirmation. The nearby explanation mentions shared history but does not name the full scope on the action.

**Smallest fix:** Confirm the cross-screen deletion with its scope explicitly named, or make the action clear only DMS commands.

### R07-13 — Medium: Drawer closure can return focus to the wrong place

**Location:** `apps/web/src/screens/dms/index.tsx:32-42,124-125`; `packages/ui/src/composites/data/Drawer.tsx:9-14`.

Opening a cluster focuses the underlying cluster before the drawer records its opener. The close callback separately focuses the selected cluster, while the “Xong” button only closes the drawer. Keyboard and screen-reader users can return to a different location from the alert or map control they used, depending on the path.

**Smallest fix:** Capture the actual invoking element before changing focus, and use one close path that restores it when still available.

### R07-14 — Medium: New market news has no concise announcement

**Location:** `apps/web/src/screens/dms/index.tsx:90`; `apps/web/src/screens/dms/news.tsx:11-19`.

News and warnings are ordinary rendered content, without an announcement when new information appears in a new week. A screen-reader player may miss a market warning unless they navigate back to the news section.

**Smallest fix:** Announce a concise new-news summary in a persistent polite status region when the news changes; do not make the whole list live.

### R07-15 — Low: Home uses viewport rather than container responsiveness

**Location:** `apps/web/src/screens/home/home.css:17,46-52`; `docs/design/README.md:12-14`.

The single-column home layout uses a viewport media query. In a 390 px `.tc-viewport` embedded in a wider browser, the three-column layout remains active, producing cramped cards instead of the intended phone layout.

**Smallest fix:** Use the named `tc` container query for home layout changes.

### R07-16 — Low: Copying the invite code gives no outcome

**Location:** `apps/web/src/screens/lobby/LobbyGate.tsx:61-65`; `apps/web/src/screens/lobby/LobbyScreen.tsx:63`.

Clipboard rejection is ignored, and success has no confirmation. A host cannot tell whether the code was copied and may send nothing to another player.

**Smallest fix:** Provide a polite success or failure message; on failure, direct the host to select the visible code.

### R07-17 — Low: PvP status headings precede the page heading

**Location:** `apps/web/src/App.tsx:199-212`; `apps/web/src/screens/pvp/index.tsx:45-50,62-67`.

Waiting and acknowledgement panels render level-two headings before the routed screen's level-one heading. Screen-reader heading navigation therefore presents the page structure out of order.

**Smallest fix:** Place the page heading before the status panels, or use non-heading status text for their titles.

## Fix before playtest — ranked

1. R07-01 — Prevent Enter from hijacking focused controls and committing Ready.
2. R07-02 — Make home content scrollable on short screens.
3. R07-03 — Restore progression after report-fetch failure.
4. R07-04 — Remove the non-modal drawer's keyboard trap.
5. R07-05 — Stop per-second PvP live-region announcements.
6. R07-06 — Fix the report's non-working DMS actions.
7. R07-07 — Explain invalid lobby input.
8. R07-08 — Enlarge phone stepper targets.
9. R07-09 — Expose match-history errors and retry.
10. R07-10 — Provide route and phase change feedback.

## Review limits

No tests were run (review only). No rendered browser, 390 px screenshot, keyboard walkthrough, screen-reader session, or measured contrast audit was performed. Long Vietnamese names and seven-rival layouts were not exhaustively verified; absence of an additional finding is not a conformance claim. Timer, Ready, news, money formatting, colour cues, loading/error states and headings were assessed statically where relevant, but require practical accessibility and usability testing before playtest.
