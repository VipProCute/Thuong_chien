# T38b — An Phú public profile values (region and category facts for SETUP)

Owner paths (touch nothing else): `packages/content/src/an-phu-m1.ts` (add `publicProfile` to regions and categories only; change no other number), `docs/seed-rationale.md` (a short "T38b public profile" section), `packages/content/test/**` (a test if useful).
Do not touch contracts, sim-core, server, web or the harness. No dependencies.

Read first:
- `AGENTS.md`;
- `packages/contracts/src/content.ts` (0.8.0 `RegionSchema.publicProfile`, `CategorySchema.publicProfile`);
- `packages/content/src/an-phu-m1.ts` (regions, cohorts, outlets, local supply, rent);
- `docs/seed-rationale.md` (how numbers are documented);
- `docs/design/screens/01-setup-map.html` (the labels the design shows).

## Do
Write labels a player can choose from that are **consistent with the hidden numbers, without revealing them**.
- **Regions** (both open ones, and the closed ones too, for when they open):
  - `purchasingPower`: from the cohorts' weekly envelopes per household;
  - `warehouseName`;
  - `deliveryNote`, in Vietnamese, e.g. "Giao theo ca, đường container";
  - `customerGroups`: 2–3 groups with shares summing to 10000, e.g. công nhân / hộ gia đình;
  - `traits`, each 0–100:
    - `shiftBuying`: high in industrial;
    - `priceSensitivity`: from the cohort β, as a rank, not the value;
    - `outletDensity`: from the outlet count;
    - `localSupply`: from local-supply size relative to demand, as a rank.
- **Categories**:
  - `buyingPattern`, in Vietnamese, e.g. "Mua theo ca, đều", "Mua theo mùa nóng";
  - `regionFit` per region, `LOW | MID | HIGH`: rank the seats by the T78 G2 median 12-week profit of the default plan (`docs/seed-rationale.md`, T78 section). The top third is HIGH and the bottom third is LOW. This is the public hint the GDD §4.5 map shows.

Each label gets one line in `docs/seed-rationale.md` explaining how it was derived. Use ranks, not the hidden number.

## Acceptance (run these, paste the summary lines)
- `npm test -w packages/content`
- `npm test -w packages/test-harness` (no hash may change: these fields are display-only; if a golden test fails, stop and report)

Do not commit. Final report in the AGENTS.md shape.
