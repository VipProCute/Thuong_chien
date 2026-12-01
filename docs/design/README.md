# Thương Chiến Online — Design handoff (M1)

Static reference for React porting. Serve `screens/*.html` from any static server (Google Fonts needs network). Source of truth: `tokens.css` + `components.css`. `screens/00-components.html` shows every component state.

## Principles
1. CEO war-room: ink-navy HUD on warm paper, jade = action, amber = attention, vermilion = stock-out only.
2. Readable in 3 seconds: one alert -> one cluster -> one action. Max 3 priority alerts, extras collapsed.
3. Timer and KPI HUD are always visible; nothing (toast, drawer, modal) ever covers them.
4. No hover-only info, 44px touch targets on phone, color is never the only cue (shapes for players, icons for priority).
5. Money in Vietnamese style: `220 tr`, `1,8 tỷ`, `10.500đ`, decimal comma, `tabular-nums`.

## Files and conventions
- `tokens.css`: color, type, spacing, radius, shadow, z-index, motion.
- `components.css`: all `tc-*` classes. Responsive uses **container queries** on `.tc-viewport` (phone <=767, compact <=1023, tight <=1359) so a 390px frame works on a desktop browser. In React keep `.tc-viewport > .tc-app` as the root.
- Bar widths use generated `.tc-w-0..100`; in React use `style={{ width: pct + '%' }}`.
- Icons: inline SVG sprite (`<use href="#i-NAME">`), ids: check lock clock bell cash chart box truck users map sort close plus minus undo store shop alert arrow trend info chevron inbox (copy the sprite from any screen).
- Timer ring: r=18, circumference 113.1, `stroke-dashoffset = 113.1 * (1 - remaining/30)`.
- Screens were generated from a template script; the HTML is plain and can be copied as is.

## Tokens (prefix `--tc-`)
- Color: `ink-900/800/700`, `on-ink`, `on-ink-muted`, `bg`, `surface`, `surface-2`, `surface-hover`, `border`, `border-control`, `text`, `text-muted`, `text-disabled`, `primary` (+`-hover/-active/-soft/-soft-border`), `attn` (+`-strong` for text, `-soft`), `danger` (+`-hover/-soft`), `profit`, `info`, `focus`, `focus-on-ink`, `map-*`, `player`, `rival-a/b/c` (+`-soft`).
- Type: `font-sans`, `text-xs..4xl` = 12/13/14/16/18/22/28/36, weights 400-700, `leading-*`.
- Space: `space-1..12` on a 4px grid, `gutter`. Shape: `radius-card` 10, `radius-control` 6. `shadow-sm/md/lg`.
- Size: `touch` 44, `control-h` 40 (44 phone), `hud-h` 68 (96 phone). Z: sticky 10, map-ui 20, drawer-backdrop 60, drawer 70, toast 80, hud 100. Motion: `dur-fast/base/slow`, `ease`.

## Component inventory
| CSS class | React component | Props / states | Screens |
|---|---|---|---|
| `tc-viewport` `tc-app` `tc-main` `tc-page` `tc-layout` | `AppShell` | children, drawer, toasts; grid rows HUD / subbar / main / bottom | all |
| `tc-hud*` `tc-hud-kpi` | `HudBar` | week, total, phase, timer, cash, profit, share, stock, alertCount, deltas | 01-06 |
| `tc-timer` (`--warn` <=10s, `--crit` <=5s, `--idle`) | `Timer` | secondsLeft, total; role=timer | HUD |
| `tc-tabs` `tc-tab` | `AppTabs` | active dms/erp/hrms, alertDot; key hints 1/2/3 | 02-05 |
| `tc-bottom` `tc-dock` `tc-bottomnav` | `BottomNav`, `ReadyDock` | phone only; mapButton | 06 |
| `tc-ready--idle/confirmed/locked` | `ReadyButton` | state, onToggle; locked is disabled | 01-04, 06 |
| `tc-btn` (`--primary/ghost/danger/sm/icon/soon`, `aria-busy`) | `Button` | variant, size, loading, disabled | all |
| `tc-card*` | `Card` | tone default/primary/accent/danger; head/body/foot | all |
| `tc-kpi`, `tc-delta` | `KpiTile`, `Delta` | label, value, delta {text, tone good/bad/neutral, dir up/down}; tone danger/profit | 03-05 |
| `tc-badge*`, `tc-chip` | `Badge`, `Chip` | tone ok/warn/danger/info/primary/soon/me/a/b/c; chip pressed | all |
| `tc-alert--p1/p2/p3` | `AlertCard` | priority, title, text, clusterId, active; renders a link | 02, 05, 06 |
| `tc-table*` `tc-table__group` | `DataTable`, `ClusterGroup` | sortKey/sortDir (`aria-sort`), numeric cols `tc-num`, focus group | 02-05 |
| `tc-cluster*` | `ClusterCard` | phone replacement of the table: focus, SKU rows with stepper | 06 |
| `tc-segmented*` | `PresetGroup` | options[{label, sub}], value; role=radiogroup | 02, 03, 04, 06 |
| `tc-stepper*` | `NumberStepper` | value, min, max, step, unit, changed, size | 02, 03, 04, 06 |
| `tc-switch*` `tc-field` `tc-input` `tc-select` | `Switch`, `Field` | checked, invalid | 03 |
| `tc-bar`, `tc-trait`, `tc-rival` | `Meter`, `TraitRow`, `ShareRow` | pct, tone | 01, 03, 05 |
| `tc-toast*` | `ToastRegion`, `Toast` | tone ok/warn/danger, action; bottom-center | 03, 00 |
| `tc-drawer*` `tc-drawer-backdrop` | `Drawer` | open; right on desktop, bottom sheet on phone (CSS) | 06, 00 |
| `tc-map*` `tc-pin*` `tc-kho` | `CityMap`, `RegionShape`, `ClusterPin` | region open/selected/locked; pin selected/stockout/rivals[a,b,c] | 01, 02 |
| `tc-minimap*` `tc-legend` | `Minimap` | focusClusterId; click opens the big map | 02 |
| `tc-state--empty/error`, `tc-spinner`, `tc-skeleton` | `EmptyState`, `ErrorState`, `Loading` | title, text, retry | 00 |
| `tc-category*` | `CategoryPicker` | radio cards, value | 01 |
| `tc-locked`, `tc-locked__chip`, `tc-stepper--disabled` | `LockedFeature` | requires DMS 1★ / ERP 3★ / HRMS 1★; chip text always visible; aria-disabled + aria-describedby | 02, 03, 04, 06 |
| `tc-draft*`, `tc-suggest`, `tc-flow` | `DraftList`, `SuggestionBar`, `StockFlow` | undo per item / all | 02-05 |

## Interaction notes
- **Alert -> cluster**: an alert card links to a cluster id. Selecting it: alert gets `tc-alert--active`, table group gets `tc-table__group--focus` (phone: `tc-cluster--focus` and the sheet opens), minimap/map pin gets `tc-pin--selected`, scroll the group into view. Static HTML only uses `:target` for the table group.
- **Keys**: `1/2/3` switch DMS/ERP/HRMS; `Enter` toggles Ready when no field is focused; `M` is reserved for the Marketplace drawer (LATER: no-op in M1, trigger reads "Sắp có"); `Esc` closes the drawer. Ignore shortcuts while typing.
- **Ready**: idle -> click -> confirmed (click again to undo) -> locked once phase leaves PREPARE. Timeout locks only valid confirmed drafts. Changed fields show `tc-stepper--changed` and appear in `DraftList` with undo.
- **Timer**: 30s in PREPARE. Green ring, <=10s amber, <=5s vermilion blink (off under reduced motion). The bar under the HUD mirrors it. SETUP and REPORT use `--idle` with a text label. No blocking modals near the end.
- **Toast**: bottom-center (phone: above the bottom bar), never at the top; auto-dismiss about 5s, `aria-live=polite`, optional Undo.
- **Drawer**: starts below the HUD; 440px right panel on desktop, bottom sheet above the bottom bar on phone so Ready and tabs stay reachable. Non-modal.
- **Phone**: two-row HUD, tabs at the bottom, Ready in the dock, minimap replaced by a "Bản đồ" button (full-screen map; closing restores tab and drafts), table replaced by `ClusterCard`.

## Accessibility
- AA contrast on text tokens; amber fill is never used as text (use `attn-strong`).
- `:focus-visible` 3px outline everywhere (amber on the HUD). 44px touch targets on phone.
- Tabs `role=tablist/tab` + `aria-selected`; presets `radiogroup/radio` + `aria-checked`; switch `role=switch`; tables have `<caption>` and `aria-sort`; timer `role=timer` with text, ring `aria-hidden`.
- Map regions and pins are buttons with full Vietnamese `aria-label`; locked regions are `role=img`. Players use circle/square/diamond shapes besides color.
- `prefers-reduced-motion` respected. No information appears only on hover.

## Feature gating (M1 = every company at 0★, GDD §3.1–3.3)
Only the free features exist: `dms.basic`, `erp.manual`, `hrms.manual`. Anything above is rendered with `tc-locked` (disabled control + always-visible chip, never hover-only, never a fake working button). The server stays the authority.

| Area | Enabled at 0★ | Locked (chip) |
|---|---|---|
| DMS price | one generic price index 95%–110% of reference, presets Tiết kiệm 95 / Cân bằng 100 / Cao cấp 105, example price shown | per-SKU price (Cần DMS 1★); the price column is read-only |
| DMS delivery | limit stepper per cluster × SKU, max = packs the outlets requested (daily cap = đơn chờ ÷ 7, shown as "tối đa N/ngày"; the plus button disables at the cap) | none |
| DMS expansion | open GT clusters in the starting region only | other regions (Cần DMS 1★) |
| ERP | manual PO, one supplier per PO, cash, receivables | replenishment min/target auto PO (Cần ERP 3★) |
| HRMS | hire/layoff by group (sales, kho, admin) | wage change (Cần HRMS 1★); default wage per role shown read-only |

`tc-locked` markup: wrap the disabled control and a `<span class="tc-locked__chip" id="X">` with lock icon and text; the control gets `aria-disabled="true"` and `aria-describedby="X"` (native `disabled` on buttons/inputs). Disabled stepper uses `tc-stepper--disabled`.

## Map art layer (screen 01)
Three stacked layers inside `.tc-map__stage` (CSS keeps the stage at the art aspect 1000:700 and centres it):
1. flat SVG base (the fallback look);
2. `<img class="tc-map__art" src="../assets/an-phu-map.png" alt="">`, hides itself on load error (inline `onerror`; use state in React);
3. interactive SVG `.tc-map--with-art`: transparent region fills, hatch only on locked regions, labels and pins on top.

Art file: `docs/design/assets/an-phu-map.png`, **1600×1120 px**, top-down, same palette. SVG `viewBox="0 0 1000 700"`, so **1 SVG unit = 1.6 px** (art pixel = SVG × 1.6). Both layers stretch to the same box with no padding or crop.

- River centre line (SVG units): `M405 -10 C440 100 485 160 462 250 S455 420 500 500 S520 600 540 660`, about 38 units wide. Sea strip: y 604–612 down to 700.
- Roads: west-east y≈232–240; north-south x≈705; west-east y≈455–462; diagonal `M120 440 C200 340 300 290 420 245`.

| Region | State | Polygon points (SVG units) |
|---|---|---|
| Khu Dân Cư | open | 40,70 370,40 400,225 380,425 60,445 20,255 |
| Khu Công Nghiệp | open, selected | 495,30 950,36 960,225 690,215 495,200 |
| Chợ Trung Tâm | locked | 510,250 650,235 705,340 620,425 505,412 |
| Đô Thị Mới | locked | 715,245 955,255 945,440 745,445 720,350 |
| Ven Đô | locked | 60,475 380,455 620,462 930,472 930,596 60,596 |

Pins in Khu Công Nghiệp (keep these spots visually calm in the render): Kho KCN-1 (535,128), Nhà Máy (625,158), Ký Túc Xá (735,132), Chợ Ca Đêm (840,160), Ngã Tư Đ.12 (920,128).

## Open points
- NPC names (Minh Phát, Tân Hòa, Số Việt), extra map regions (Đô Thị Mới, Ven Đô), suppliers, cluster names and all numbers are mock data.
- The Blender render is not in `assets/` yet; screen 01 shows the flat fallback until it is dropped in.

## S3 tech screens (11-13)
`components-tech.css` (load after `components.css`) adds: `tc-offer*` shop card, `tc-shopbar`, `tc-confirm`, `tc-stars`, `tc-pips`, `tc-tile`, `tc-notice`, `tc-owned*`, `tc-swap*`, `tc-techrow`, `tc-slots`, `tc-synergy`/`tc-step` ladder, `tc-detail*` (drawer that docks into the right rail on desktop, bottom sheet on phone), `tc-impact`, `tc-payback`, `tc-badge--est` ("ước tính"). Extra sprite icons: star refresh target swap tag chip. Screens 11-13 end with a gallery (phone, empty, error) that is mockup scaffolding only (`tc-gallery`, `tc-frame`).
