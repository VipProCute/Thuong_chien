# T388 — B-8 content: cheaper security, card recovery ×3, consultant fee 175k

Work in the repository you were started in (your current directory). Read `AGENTS.md` and `docs/content-beta/risk-arms.md` (grids 2–4). Ponytail full. Model: gpt-6.1-terra.

**Owns only:** `packages/content/src/beta-tech.ts`, `packages/content/src/beta-risk.ts`, tests under `packages/content/test/**` that pin these exact prices/fees, and `docs/content-beta/risk-arms.md` (append a "Grid 4 and adoption" section). Nothing else.

## Measured (Kaggle `tc-b8-*-4f0c5b6`, 26 weeks × 8 seats × 48 seeds, base vs defense-1 vs cards-off)
| cell (card fee × / security % / consultant fee) | 1★ defense cost | avoided loss | net 95 % CI | profile shift max | verdict |
|---|---|---|---|---|---|
| ×2 / 12.5 % / 175k | 3.8M | 4.8M | −1.1 … +3.2M | 6.2 pp | straddles |
| ×2 / 10 % / 175k | 3.2M | 4.8M | −0.5 … +3.8M | 6.2 pp | straddles |
| **×3 / 12.5 % / 175k** | **3.8M** | **7.3M** | **+0.5 … +6.8M** | **4.2 pp** | **PASS (adopt)** |
| ×3 / 17.5 % / 175k | 5.0M | 7.3M | −0.7 … +5.6M | 4.2 pp | straddles |
Earlier: ×4 shifted PLAYER −19.8 pp (fails the 10 pp band). Targeting fair (player hit 90 vs expected 90). Max single hazard 1.83 % of week-opening cash, 0 insolvencies.

## Do (exactly what the experiment's `riskContent` scaling did, now in content)
1. `beta-tech.ts`: `rules.rerollCostVnd` 5_000_000 → 175_000 (the default catalogue; the T367 catalogue already has it).
2. `beta-tech.ts`: for the families `anti_ddos`, `waf`, `edr`, `backup_dr`, `ngfw`, `soc_siem`: `basePriceVnd` and every star's `weeklyFeeVnd` × 1250 / 10000, rounded with `Math.round` to an integer VND, written as literal numbers (not a runtime multiply). Apply to the default catalogue and, if the T367 catalogue (`betaTechT367`) defines its own rows for these families, to those too so the two catalogues differ only where T367 meant to.
3. `beta-risk.ts`: every disruption card `recoveryFeeVnd` × 3 (4M→12M, 6M→18M, 10M→30M). Card `costVnd` unchanged.
4. Update content tests that pin these prices/fees to the new values. **Do not** re-pin whole-content checksums (`beta-tech.test.ts` registered checksum, `t369-owned-store-economics.test.ts`): list them as failing in the report; the coordinator re-pins.
5. One comment line per changed block: `// T388 B-8 grid 4 (Kaggle 4f0c5b6): …`.

## Checks (run exactly)
`npm test -w @tc/content` and `npm run typecheck`.

## Report
AGENTS.md shape.
