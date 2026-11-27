T38a Public region and category facts on the SETUP screen (contracts 0.8.0 + web)
Scope: packages/contracts/src/{content,fixtures}.ts, test/schemas.test.ts, package.json (0.8.0); docs/contracts.md; apps/web/src/screens/setup/{index.tsx,selectors.ts,styles.css}, apps/web/test/setup.test.ts; docs/tasks/T38-public-content-fields.md
What: optional Region.publicProfile {purchasingPower LOW|MID|HIGH, warehouseName, deliveryNote, customerGroups (1-5, shares sum 10000), traits shiftBuying/priceSensitivity/outletDensity/localSupply 0-100} and Category.publicProfile {buyingPattern, regionFit per region}. The setup screen fills every former "—" from them (sức mua, kho xuất phát, điều kiện giao hàng, nhóm khách, the four market-trait bars, nhịp mua, độ phù hợp) and computes the wholesale margin from public SKU prices and supplier offers; old content keeps "—".
Tests: contracts 236; web 62; content 9; typecheck and build OK.
Limits: An Phú has no values yet (T38b, after T61); the look is checked in the browser after T38b.
Worker: gpt-6.1-terra · Reviewer: Claude Opus
