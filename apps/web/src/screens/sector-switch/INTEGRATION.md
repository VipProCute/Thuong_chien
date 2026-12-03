# T257 handoff

## Requests to other owners

T257 deliberately does not edit App.tsx, shared APIs, contracts, packages or server files. Apply the following hunks after W09; do not start a second preview/save queue for sector commands. No new dependencies or contract fields are needed.

### Exact App.tsx hunk (against W09's risk/data mount)

```diff
--- a/apps/web/src/App.tsx
+++ b/apps/web/src/App.tsx
@@
 import ResearchMatch from './screens/data-panels/ResearchMatch.tsx'
+import SectorSwitchScreen, { SectorSwitchStatus } from './screens/sector-switch/index.tsx'
+import { sectorSwitchProps } from './api/sector-switch.ts'
@@
-  const [extraPanel, setExtraPanel] = useState<'risk' | 'data' | null>(null)
+  const [extraPanel, setExtraPanel] = useState<'risk' | 'data' | 'sector' | null>(null)
@@
-  const openPanel = (next: 'risk' | 'data') => {
+  const openPanel = (next: 'risk' | 'data' | 'sector') => {
@@
   const hasRiskPanel = route !== 'setup' && Boolean(content.risk || state.risk)
   const hasDataPanel = route !== 'setup' && Boolean(content.research || state.research)
-  const showingExtraPanel = (extraPanel === 'risk' && hasRiskPanel) || (extraPanel === 'data' && hasDataPanel)
+  const hasSectorPanel = route !== 'setup' && Boolean(state.sector)
+  const showingExtraPanel = (extraPanel === 'risk' && hasRiskPanel) || (extraPanel === 'data' && hasDataPanel) || (extraPanel === 'sector' && hasSectorPanel)
@@
-  const screenLabel = showingExtraPanel ? extraPanel === 'risk' ? 'Rủi ro và bảo hiểm' : 'Dữ liệu và nghiên cứu' : showingChannels ? `${tab.toUpperCase()} · Kênh bán` : showingShop ? 'ERP · Cửa hàng công nghệ' : { setup: 'Chọn khu và ngành', dms: 'DMS · Điều hành kinh doanh', erp: 'ERP · Kho và tài chính', hrms: 'HRMS · Nhân sự', report: 'Báo cáo tuần' }[route]
+  const screenLabel = showingExtraPanel ? extraPanel === 'sector' ? 'Chuyển ngành giữa trận' : extraPanel === 'risk' ? 'Rủi ro và bảo hiểm' : 'Dữ liệu và nghiên cứu' : showingChannels ? `${tab.toUpperCase()} · Kênh bán` : showingShop ? 'ERP · Cửa hàng công nghệ' : { setup: 'Chọn khu và ngành', dms: 'DMS · Điều hành kinh doanh', erp: 'ERP · Kho và tài chính', hrms: 'HRMS · Nhân sự', report: 'Báo cáo tuần' }[route]
@@
-  // Sector-switch mount point: add the separately owned live screen beside these panels.
+  const sectorProps = sectorSwitchProps({ state, content, draft: screenDraft, sync: advancedSync, report,
+    onStay: () => { closePanel(); navigate('dms') } })
   const screen = showingExtraPanel ? <section id="match-panel-heading" tabIndex={-1} aria-label={screenLabel}>
-    {extraPanel === 'risk' ? <RiskMatch state={state} content={content} draft={screenDraft} sync={techDraft}
+    {extraPanel === 'sector' ? <SectorSwitchScreen key={`${state.matchId}:${state.company.id}:${state.round}`} {...sectorProps} />
+      : extraPanel === 'risk' ? <RiskMatch state={state} content={content} draft={screenDraft} sync={techDraft}
@@
-      {(hasRiskPanel || hasDataPanel) && <nav className="tc-page tc-row tc-row--wrap tc-match-panels" aria-label="Dữ liệu và rủi ro trận đấu">
+      {(hasRiskPanel || hasDataPanel || hasSectorPanel) && <nav className="tc-page tc-row tc-row--wrap tc-match-panels" aria-label="Dữ liệu, rủi ro và chuyển ngành">
         {hasRiskPanel && <button type="button" className="tc-btn" aria-pressed={showingExtraPanel && extraPanel === 'risk'} onClick={() => openPanel('risk')}>Rủi ro và bảo hiểm</button>}
         {hasDataPanel && <button type="button" className="tc-btn" aria-pressed={showingExtraPanel && extraPanel === 'data'} onClick={() => openPanel('data')}>Dữ liệu và nghiên cứu</button>}
+        {hasSectorPanel && <button type="button" className="tc-btn" aria-pressed={showingExtraPanel && extraPanel === 'sector'} onClick={() => openPanel('sector')}>Chuyển ngành</button>}
       </nav>}
+      {hasSectorPanel && !(showingExtraPanel && extraPanel === 'sector') && (route === 'dms' || route === 'erp' || route === 'report') && <div className="tc-page"><SectorSwitchStatus {...sectorProps} /></div>}
```

W09 already exempts `showingExtraPanel` from the shell's disabled fieldset. Keep that exemption: sector controls use the builder's Ready/phase/pending gates; readonly dialogs, Close and retry must remain usable. The dialog portals directly into the existing `.tc-app` grid row 3, below the HUD/subbar and above the phone Ready dock. No new shell, tabs, Ready button or toast region is rendered by T257.

### Shared preview hook prerequisites (same integration change)

`apps/web/src/api/useTechDraft.ts`:

```diff
@@
-  const enabled = Boolean((state?.tech || state?.channels) && state?.phase === 'PREPARE' && !locked)
+  const enabled = Boolean((state?.tech || state?.channels || state?.sector) && state?.phase === 'PREPARE' && !locked)
@@
-  const base = JSON.stringify([state?.tech, state?.channels, state?.dms, state?.erp, state?.hrms, state?.company, state?.inventoryLots])
+  const base = JSON.stringify([state?.tech, state?.channels, state?.sector, state?.dms, state?.erp, state?.hrms, state?.company, state?.inventoryLots])
@@
           || (state.tech && !preview.tech) || (state.channels && !preview.channels)
+          || (state.sector && !preview.sector)
```

`apps/web/src/api/riskDraft.ts` (W09 wrapper must delegate to that queue for sector too):

```diff
@@
-  const enabled = !!(state?.risk && !state.tech && !state.channels && state.phase === 'PREPARE' && !locked)
+  const enabled = !!(state?.risk && !state.tech && !state.channels && !state.sector && state.phase === 'PREPARE' && !locked)
@@
-  if (state?.tech || state?.channels) {
+  if (state?.tech || state?.channels || state?.sector) {
```

The shared queue must continue to use the original `draft.save` and the authenticated draft-preview endpoint. Tests requested from that owner: a sector-only match previews and rejects inline; a sector+risk-only match has one PUT queue; sector day/quote changes invalidate a cached preview; missing sector in a preview fails closed. These shared files were not changed by T257.

### Server/host

Ensure authenticated state and draft-preview responses include the single-owner `state.sector` from T256, with host-pinned quotes for the authoritative ordered draft reservation. Reports must carry the owner's existing `sector_status_<companyId>_w<round>` / `sector_warning_<companyId>_w<round>` marketNews. Do not expose rivals' projects or economics. An absent sector slice intentionally renders nothing, even if public content has sector profiles. No new endpoint or client quote calculation is requested.

### New exports to wire

- `apps/web/src/api/sector-switch.ts`: `sectorSwitchProps`, `SectorSwitchProps`, `SectorSwitchSync`, `isSectorSwitch`.
- `apps/web/src/screens/sector-switch/index.tsx`: default `SectorSwitchScreen`, named `SectorSwitchStatus` (DMS/ERP/banner + weekly report), `SectorSwitchDialog` (also exercised directly without a DOM harness).
- Screen-local selectors are tested directly, not a new shared/public package API.

## Known limits

- The flow is implemented and tested but not mounted until the App/shared-hook handoff above is applied.
- Contracts do not expose payback, forecast contribution, liquidation-loss forecasts, equipment counts or reserved available cash. The corresponding sections explicitly say unavailable or show server buckets; they do not reproduce illustrative mockup numbers as real data.
- T256's gross two-week `INSUFFICIENT_CASH` quote flag is a warning, not a fee-affordability decision. Only PROJECT_IN_PROGRESS and COOLDOWN block a quoted target locally. Fee affordability and changed/stale conditions stay server-authoritative, with verbatim inline rejections.
- Public regional storage counts describe where infrastructure exists; SWITCH_SECTOR has no region field and never relocates the company or unlocks regional permissions. Missing quotes never become client-created offers.
- Weekly reporting reuses the structured owner project while active, actual lastCompletedDay after completion, and the server's existing private report text; no post-completion fee/history is fabricated.

## Manual browser checks (not run; no dev server started)

1. After wiring, compare desktop layout against screen 16: two comparison cards, target radios, detailed cost list, four-step timeline, seven impact rows and draft list; verify all text comes from the owner/public fixture.
2. At 390px, 768px and a wide desktop, open the quote: HUD/timer and Ready/tabs remain reachable; phone body scrolls within the sheet with footer visible, 44px buttons and no horizontal action overflow. Check a long industry name and a long rejection.
3. Keyboard: open by Enter/Space, focus moves to the labeled non-modal dialog; radio arrows select a target; Escape, Hủy and Close restore the opener; Tab can still reach the HUD/Ready. Enter on the dialog background must not trigger Ready.
4. Confirm adds SWITCH_SECTOR to the shared draft in order after a PO. Add an HR command and undo: the last shared edit, not an unrelated earlier switch, is undone. Reload a restored draft with no history: undo is disabled.
5. Check loading/retry, stale-quote server rejection, missing quote, cooldown, insufficient two-week funds warning, server fee rejection, full draft, Ready, timeout and REPORT/FINISHED readonly states. Confirm that none clears existing draft commands.
6. Resolve a near and a far switch: show paid fee, immutable preparing/earliest-ready dates, delay when target stock/storage/site is missing, actual completion day and 14-day cooldown. Weekly report displays only own sector status/warnings. Rivals show only public current industry/region/outlet facts, never preparing target/date/cost.
7. In a legacy M1/sector-off match, no new screen, banner, navigation or request appears and old DMS/ERP/HRMS behavior is unchanged.
