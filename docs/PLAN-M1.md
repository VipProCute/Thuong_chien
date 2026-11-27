# M1 — First integration (GDD §12.3) + 12-week headless loop

Goal: one real week playable on the web end to end, and 12 weeks headless with 1 player + 3 NPC.
Gate: GDD §12.3 steps 1–4 and the inventory test ("100 packs, deliver 60, sell 40") pass in engine, API and UI.

## In scope
- Map An Phú, 2 selectable regions (Khu Công Nghiệp + one more from §15 seed), 4 categories, 12 GT outlets (tạp hóa).
- Phases SETUP → PREPARE (30s) → LOCKED → RESOLVING (7 day substeps) → REPORT → next / FINISHED (12 weeks).
- Commands: SET_PRICE, SET_GT_DELIVERY_LIMIT, PLACE_PO, SET_REPLENISHMENT, EXPAND_OUTLETS, HIRE, LAYOFF, SET_WAGE. Preset price/qty buttons in UI.
- Engine: cohort demand → GT outlet sell-in (wholesale) / sell-out (shelf), stock-out, FIFO/FEFO lots, double-entry ledger, receivables, wages. 3 NPC profiles using the same validator.
- Weekly report: 3 KPI (cash, profit, market share), top 3 alerts, deliveries, shelf sales, stock per location, revenue, cash collected.
- UI: city map + region/category select, DMS (alerts → cluster → action, minimap, timer, KPI bar, Ready), ERP (cash flow, receivables, PO), HRMS (headcount, wage), report, mobile 3 bottom tabs.

## Out of scope (LATER)
Tech shop/stars/vendors (S3), retail sites, online channels, sector transition, disruption cards, hazards, auth beyond a single local owner, PostgreSQL.

## Stack (ADR-001)
npm workspaces · TypeScript ESM · zod · vitest · Vite + React (apps/web) · Fastify (server) · `node:sqlite` built into Node for saves (shortcut: single local file DB, move to PostgreSQL at S5 beta when multi-user/deploy is needed).

## Layout
```
apps/web            packages/contracts   packages/sim-core   packages/content
packages/ui         packages/test-harness server              docs/design
```
