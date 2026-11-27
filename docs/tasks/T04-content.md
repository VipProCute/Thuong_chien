# T04 — An Phú M1 scenario content (owner: `packages/content/**`, `docs/seed-rationale.md`)

Read `AGENTS.md`, `docs/PLAN-M1.md`, `docs/contracts.md`, `packages/contracts/src/content.ts` (the schema you must satisfy exactly). Ponytail level **full**.

GDD sections (use offsets): §4.1 match rules and setup (182–202), §4.2 (203–218), §4.6 the 20 categories (251–279), §4.9 (322–328), §4.13 research seeds (415–432), §12.2 shared-id example (1109), §12.3 (1111–1119), §15 YAML seed (1228–1971: map `an_phu`, `slice_regions: [industrial, residential]`, the 4 slice categories, SKUs, suppliers, outlets, cohorts, wages, opening cash/inventory).

## Implement
1. `packages/content/src/an-phu-m1.ts` — export `anPhuM1: Content` (typed with `satisfies Content`), parsed once with `ContentSchema.parse` in `src/index.ts` which exports `loadContent(version)` returning the parsed scenario (throw on unknown version) and `contentVersions`.
   - Map `an_phu`, 2 open regions `industrial` (Khu Công Nghiệp) and `residential` + at least 2 locked regions for the map (open: false). Use the YAML names.
   - The 4 slice categories from §15/§4.6 (one is instant noodles / mì ly), 2–3 SKUs each with realistic VND prices from the seed.
   - 12 GT outlets total across open regions in clusters with fixed slug ids (e.g. `ind_gate_north`), positions on a 1000×700 map grid consistent with a city layout (industrial park east, residential west). Ensure one industrial cluster near the factory gate has 3 outlets (the "3 tạp hóa sắp hết mì ly" alert in the design).
   - Cohorts per cluster, suppliers (lead time, MOQ, unit cost), roles sales/warehouse/admin with wage + daily capacity, starting cash 500.000.000, starting inventory.
2. `docs/seed-rationale.md` — one table: every number you set, its GDD source (section/line) or "assumed" with one-line reason.
3. Test `packages/content/test/content.test.ts`: `ContentSchema.parse(anPhuM1)` passes; ids are unique slugs; every open region has ≥ `startingOutletCount` outlets; wholesale < shelf price for every SKU; weekly demand × reference price is within the cohort envelope.
Run `npm test -w packages/content` and `npm run typecheck -w packages/content`.
