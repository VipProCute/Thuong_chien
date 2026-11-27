# T38a — public region and category facts on the SETUP screen (contracts 0.8.0 + web)

Owner paths (touch nothing else): `packages/contracts/src/content.ts`, `packages/contracts/src/fixtures.ts` (fixture values for the new fields), `packages/contracts/test/**`, `packages/contracts/package.json` (version), `docs/contracts.md`, `apps/web/src/screens/setup/**`, `apps/web/test/**`.
Do not touch `packages/content` (T61 and T78 are editing it; content values come in T38b), sim-core, server or the harness. No dependencies.

Read first:
- `AGENTS.md` (contracts: Ponytail **full**; web: Ponytail **lite**, full visual fidelity);
- `docs/design/screens/01-setup-map.html` (the look: region card, "Nhóm khách", "Đặc điểm thị trường", category cards);
- `apps/web/src/screens/setup/index.tsx` (every "—" placeholder: lines ~128–149);
- `packages/contracts/src/content.ts` (`RegionSchema`, `CategorySchema`; public vs hidden: `cohorts`, `market` and `events` are hidden, everything else is public);
- GDD §4.5 paragraph 2: before lock the map shows purchasing power, customer groups and delivery cost per region.

## Why
Today the SETUP screen shows "—" for "Sức mua ước tính", "Kho xuất phát", "Điều kiện giao hàng", "Nhóm khách", the four "Đặc điểm thị trường" bars, and per category "Nhịp mua", "biên sỉ" and "Độ phù hợp". A player must choose a seat from public facts, the same ones NPCs may use (fairness). These are **labels written by the content author**, not the hidden numbers.

## Contracts (all optional, so 0.7 content parses unchanged)
- `RegionSchema.publicProfile?`:
  - `purchasingPower: 'LOW' | 'MID' | 'HIGH'`;
  - `warehouseName` (≤ 80);
  - `deliveryNote` (≤ 160, e.g. "Đường container, giao theo ca");
  - `customerGroups: [{ name (≤ 60), shareBps }]`, 1–5 entries, shares summing to 10000;
  - `traits: { shiftBuying, priceSensitivity, outletDensity, localSupply }`, each an integer level 0–100.
- `CategorySchema.publicProfile?`:
  - `buyingPattern` (≤ 60, e.g. "Mua theo ca, đều");
  - `regionFit: Record<RegionId, 'LOW' | 'MID' | 'HIGH'>`, with known region ids checked in `superRefine`.
- **Wholesale margin is not a new field.** The web computes it from public SKU `wholesalePriceVnd` and the public supplier offers (`unitCostVnd`): the median over the category's SKUs of (wholesale − cheapest cost) / wholesale.
- Version 0.8.0; one changes line in `docs/contracts.md`. Fixtures get example values. Tests cover parse, bounds, shares sum, unknown region in `regionFit`, and that old content still parses.

## Web (`setup/**`)
Replace every "—" with the data when present:
- "Sức mua ước tính": Thấp / Trung bình / Cao.
- "Kho xuất phát": `warehouseName · N đơn vị`.
- "Điều kiện giao hàng": `deliveryNote`.
- "Nhóm khách": one trait row per group, with its share bar and %.
- "Đặc điểm thị trường": the four bars at their levels, with `aria-label` "<label>: <level>/100".
- Category card: "Nhịp mua: <buyingPattern> · biên sỉ: <x>%", and "Độ phù hợp: Thấp/TB/Cao" for the selected region. The badge tone follows the level.

Keep "—" only when the field is absent (old content). Pure helpers with tests: wholesale-margin median, level → label, share → percent. Check 375, 800 and 1280 px.

## Acceptance (run these, paste the summary lines)
- `npm test -w packages/contracts`
- `npx vitest run apps/web/test`
- `npm run typecheck -w apps/web`
- `npm run build -w apps/web`

Do not commit. Final report in the AGENTS.md shape.
