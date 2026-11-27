# T09 — 0★ feature gating and the generic price index (owner: `packages/contracts/src/{commands,state,fixtures}.ts` + their tests, `packages/sim-core/src/{validate,round}.ts`, `packages/sim-core/src/npc/index.ts`, their tests)

Read `AGENTS.md` (Ponytail **full**) and GDD §3 + §3.4 (lines 128–179). In M1 there is no tech shop, so every company has only the free features: `dms.basic`, `erp.manual`, `hrms.manual`.

## Do exactly this
1. Contracts: add command `SET_PRICE_INDEX { indexBps }` (int 9500–11000, i.e. 95%–110% of each SKU's reference wholesale price) and `Company.policies.priceIndexBps` (default 10000, schema-validated). Update fixtures and contract tests. Bump `packages/contracts/package.json` version to `0.2.0` and add a 3-line "0.2.0" note at the end of `docs/contracts.md`.
2. Validator: reject `SET_PRICE` (reason "Cần DMS 1★ để đặt giá riêng từng SKU"), `SET_WAGE` ("Cần HRMS 1★ để đổi lương"), `SET_REPLENISHMENT` ("Cần ERP 3★ để tự nhập theo min/target") and `EXPAND_OUTLETS` outside the company's starting region ("Cần DMS 1★ để mở vùng khác"). `SET_GT_DELIVERY_LIMIT` stays allowed but `maxPacksPerDay` may not exceed what the cluster's outlets requested (GDD `dms.basic`); reject above with the cap in the message. Put the free-feature table in one `const FREE_FEATURES` with a `// GDD §3.1–3.3` comment — no entitlement engine (S3 adds stars).
3. Round runner: the company's wholesale price per SKU = reference wholesale × `priceIndexBps` / 10000 using `mulDivFloor`, rounded down to 100đ.
4. NPC: switch price decisions to `SET_PRICE_INDEX` (cost leader 9500–9700, coverage 10000, digital 9800–10300); never emit the gated commands.
5. Tests: each gated command rejected with its reason; price index changes wholesale price exactly; delivery limit above the requested packs rejected; NPC output contains no gated command over 200 seeds.

Run: `npm test -w packages/contracts`, `npx vitest run packages/sim-core`, `npm run typecheck`. Everything must stay green, including `server` tests (`npm test -w server`).
