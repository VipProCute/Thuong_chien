T03c Inventory lots: FEFO pick, move to shelf, consume, expire, receive
Scope: packages/sim-core/src/inventory/index.ts, packages/sim-core/test/inventory.test.ts
What: Pure lot functions; FEFO order expiry > receipt > id; cost remainder travels with the last pack so value is conserved; shelf lots become outlet-owned and keep supplier attribution (GDD 4.4).
Tests: npx vitest run packages/sim-core/test/inventory.test.ts -> 5 passed incl. GDD 12.3 case (coordinator run)
Limits: moveToShelf silently moves less when stock is short; callers check pickFefo().shortBy first
Worker: gpt-6.1-terra - Reviewer: coordinator
