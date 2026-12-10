# T394 — adopt the T367 CRM price in the Beta catalogue (B-2)

Work in the repository you were started in (your current directory). Read `AGENTS.md`. Ponytail full. Model: gpt-6.1-terra. **Owns only** `packages/content/src/beta-tech.ts`, tests under `packages/content/test/**` that pin CRM prices, `docs/content-beta/tech-arms.md` (append a section) and `docs/seed-rationale.md` (CRM price/fee rows only).

## Measured (GitHub Actions, T392 bot, 52 weeks, utility-v3, tech vs no tech)
| catalogue | tech beats none | note |
|---|---|---|
| current (CRM 15M / 300k·600k·1.2M) | 32/64 = 50 % (2 runs) | below the 55–70 % band |
| **t367-crm** (only CRM = T367 row) | **19/32 = 59 %** | in band; score-weight vectors never flip it (asset accounting, PO D20) |
| full t367 (5 families) | 12/16 = 75 % | above the band |

## Do
1. In `beta-tech.ts`, the default `betaTech` catalogue gets the CRM row of `betaTechT367` (its `basePriceVnd` and the three stars' `weeklyFeeVnd`; effects unchanged). Write literal numbers with one comment line `// T394 B-2 (Actions tv14-t367-crm-8be775d): …`. `betaTechT367` and the S3 catalogue keep what they have; `betaTechBaseline` unchanged.
2. Update content tests pinning CRM price/fees; do **not** re-pin whole-content checksums (list them).
3. `seed-rationale.md`: update the CRM price/fee rows with the T394 source. `tech-arms.md`: append the table above and the B-7 note (asset 19/32 under all three weight vectors; expense accounting 15/32 — not the approved configuration).

## Checks (run exactly)
`npm test -w @tc/content` and `npm run typecheck`.

## Report
AGENTS.md shape.
