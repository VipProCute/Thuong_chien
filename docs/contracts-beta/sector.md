# T205 — Sector switching and research-data contracts

Source: GDD §§4.7, 4.8–4.9, 5.2, 6.3 and §15 (`market.pivot`, DWH, Forecast); Beta plan §1; `content-beta/decisions.md`. Implementation: `packages/contracts/src/sector.ts`. These are standalone, opt-in Beta schemas: this task does not wire shared schemas, exports, versions or fixtures. There are no parsing defaults or changes to legacy saves.

## Conventions

All objects below use `z.strictObject`; nested unknown fields fail, rather than being silently stripped. IDs use the existing `IdSchema` or its category/company/match aliases: 1–80 machine-safe characters. VND uses existing nonnegative `MoneyVndSchema`, packs use existing `QtySchema`; both are integers ≤ `Number.MAX_SAFE_INTEGER`. Signed VND uses existing `SignedMoneyVndSchema` within ±`Number.MAX_SAFE_INTEGER`. Basis points are integers 0–10,000. Days are simulation days, integers 0–10,000 (the existing state's bound), not wall-clock time. Resolved rounds are integers 0–52; individual history rows use 1–52. Zero means no resolved history, not a fictitious week.

Array caps 8 companies, 20 industries, 19 alternate targets and 52 rounds follow Beta's release boundary. An ID here is syntactically validated; catalogue membership, full 20-industry coverage, owner authentication and references to the enclosing match remain integration checks.

## Content schemas

### `SectorProfileSchema`

| Field | Type | Bounds | GDD section |
|---|---|---|---|
| categoryId | CategoryId | ID | §4.7 |
| storageGroupId | Id | ID; catalogue-defined compatibility group | §§4.6–4.7 |
| outletNetworkId | Id | ID; catalogue-defined principal outlet network | §4.7 |
| primaryBuyerGroupId | Id | ID; catalogue-defined principal buyer group | §4.7 |

### `SectorSwitchRuleSchema`

| Field | Type | Bounds | GDD section |
|---|---|---|---|
| kind | enum | NEAR / FAR | §4.7 |
| feeVnd | VND | Safe nonnegative integer; GDD seeds 12,000,000 / 24,000,000, supplied by content | §4.7 |
| preparationDays | integer | Exactly 7 for NEAR, 14 for FAR | §4.7 |
| recognitionTransferCapBps | bps | Exactly 5,000 for NEAR, 1,500 for FAR | §4.7 |

### `SectorContentSchema`

| Field | Type | Bounds | GDD section |
|---|---|---|---|
| profiles | SectorProfile[] | 1–20, unique categoryId; assembled Beta catalogue must cover all 20 | §§4.6–4.7 |
| rules | SectorSwitchRule[] | Exactly 2, one NEAR and one FAR | §4.7 |
| cooldownDays | literal | 14 | §4.7 |

### `ResearchContentSchema`

| Field | Type | Bounds | GDD section |
|---|---|---|---|
| historyWeeksByStar | tuple | Exactly [4, 12, 52], indexed by active DWH star minus one | §§5.2, 15 DWH |
| forecastMinHistoryWeeks | literal | 4 | §§5.2, 15 AI Forecast |

## Sector state schemas

### `SectorRecognitionSchema`

| Field | Type | Bounds | GDD section |
|---|---|---|---|
| categoryId | CategoryId | ID | §4.7 |
| recognitionBps | bps | 0–10,000; last evaluated recognition for this sector, not a transfer accumulator | §4.7 |
| lastActiveDay | day | ≤ evaluatedDay | §4.7 |
| evaluatedDay | day | Time at which decay was last evaluated | §4.7 |

### `SectorSwitchProjectSchema`

| Field | Type | Bounds | GDD section |
|---|---|---|---|
| id | Id | ID; immutable project identity for replay/idempotency | §§2, 4.7 |
| fromCategoryId | CategoryId | ID; different from toCategoryId | §4.7 |
| toCategoryId | CategoryId | ID | §4.7 |
| kind | enum | NEAR / FAR | §4.7 |
| committedDay | day | Day the locked command charged the fee | §4.7 |
| readyDay | day | committedDay + 7 / 14, still within day bounds | §4.7 |
| chargedFeeVnd | VND | Actual one-time charge; not charged again on delayed completion/reload | §4.7 |
| initialRecognitionBps | bps | Snapshot after transfer/return decay and region fit; returning-sector recognition may exceed the first-entry transfer cap | §4.7 |

### `CompanySectorStateSchema`

| Field | Type | Bounds | GDD section |
|---|---|---|---|
| companyId | CompanyId | ID | §4.7 |
| currentCategoryId | CategoryId | ID; remains the source until actual completion | §4.7 |
| activeProject | SectorSwitchProject or null | Single object, never an array; fromCategoryId must equal currentCategoryId | §4.7 |
| lastCompletedDay | day or null | Previous actual completion, not the previous ready day | §4.7 |
| recognition | SectorRecognition[] | 1–20, unique categories, includes currentCategoryId | §4.7 |

When both project and previous completion exist, committedDay must be ≥ lastCompletedDay + 14. Returning projects use the stored sector record, never add another transfer bonus.

### `SectorMatchStateSchema`

| Field | Type | Bounds | GDD section |
|---|---|---|---|
| matchId | MatchId | ID | §§2, 4.7 |
| day | day | Current simulation day | §2 |
| companies | CompanySectorState[] | 1–8, unique companyId | §4.7 |

Project commitments, completed days and recognition evaluations cannot be in the future. A project may remain active after readyDay when supply/site/storage conditions are not yet met.

## Command and owner projection schemas

### `SwitchSectorCommandSchema`

| Field | Type | Bounds | GDD section |
|---|---|---|---|
| type | literal | SWITCH_SECTOR | §4.7 |
| targetCategoryId | CategoryId | ID; catalogue/eligibility validated authoritatively at lock | §4.7 |

`SectorCommandSchemas = [SwitchSectorCommandSchema] as const` is an array of literal-type zod objects for T206's discriminated union. No price, owner, ready date, reputation or eligibility supplied by the client is accepted. No paid-tech prerequisite. Cancellation before lock is removal from the ordinary draft; there is no post-lock cancellation command or fee refund.

### `SectorSwitchQuoteSchema`

| Field | Type | Bounds | GDD section |
|---|---|---|---|
| fromCategoryId | CategoryId | ID; distinct from target | §4.7 |
| toCategoryId | CategoryId | ID | §4.7 |
| kind | enum | NEAR / FAR | §4.7 |
| switchFeeVnd | VND | Content fee | §4.7 |
| refitVnd | VND | Actual quoted refit cost, separate from the switch fee | §§4.7–4.8 |
| storageVnd | VND | Actual extra storage/cold setup cost | §4.7 |
| openingStockVnd | VND | Quoted opening inventory purchases | §4.7 |
| twoWeekOperatingVnd | VND | Other cash outflows due over the two-week preview, excluding the preceding four buckets | §4.7 |
| twoWeekCashRequiredVnd | VND | Exact sum of the preceding five VND fields; BigInt validation rejects sum overflow | §4.7 |
| readyDay | day | Prospective ready date if committed today; not a guaranteed first sale | §4.7 |
| blockers | enum[] | 0–3, unique: PROJECT_IN_PROGRESS / COOLDOWN / INSUFFICIENT_CASH | §4.7 |

The quote is a read-only gross cash-outflow estimate, not an authorization, expected profit, or a promise that liquidation will fund purchases. It does not subtract anticipated sell-out, receivable collection or liquidation proceeds. Existing owner inventory/site/asset DTOs provide the old stock and reusable-asset detail; do not create a second economic balance here.

### `SectorOwnerViewSchema`

| Field | Type | Bounds | GDD section |
|---|---|---|---|
| matchId | MatchId | ID | §4.7 |
| companyId | CompanyId | Authenticated owner's ID | §4.7 |
| day | day | Current simulation day | §4.7 |
| sector | CompanySectorState | Must belong to companyId; temporal checks as in SectorMatchState | §4.7 |
| quotes | SectorSwitchQuote[] | 0–19, unique targets, source equals currentCategoryId | §4.7 |

Quote readyDay must equal day + preparation days, even when blocked. An active project requires PROJECT_IN_PROGRESS on each quote; a live cooldown requires COOLDOWN. Server computes cash availability including other draft commitments and recomputes all eligibility at lock. Empty quotes are allowed in setup/loading contexts; UI distinguishes those contexts outside this slice.

## Research state and owner-history schemas

### `ResearchSectorSalesSchema`

| Field | Type | Bounds | GDD section |
|---|---|---|---|
| categoryId | CategoryId | ID; original sector of the sold SKU, not the company's current sector | §4.7 |
| packsSold | packs | Safe nonnegative integer; own attributed consumer sell-out | §§4.7, 4.9 |
| revenueVnd | VND | Recognized own-company revenue; no duplicate GT sell-out revenue | §§4.8–4.9 |
| contributionVnd | signed VND | Safe integer; allocated variable-cost contribution, not net profit | §§4.7–4.9 |

### `ResearchHistoryRowSchema`

| Field | Type | Bounds | GDD section |
|---|---|---|---|
| companyId | CompanyId | Owner attribution, checked by enclosing slice | §§4.9, 5.2 |
| round | integer | 1–52, resolved rounds only | §§2, 5.2 |
| sectors | ResearchSectorSales[] | 0–20, unique categoryId; safe sums of packs, revenue and contribution | §§4.7, 4.9 |
| cashVnd | VND | Own closing cash | §§4.9, 5.2 |
| inventoryCostVnd | VND | Own closing inventory carrying cost | §§4.9, 5.2 |
| receivablesVnd | VND | Own closing outstanding receivables | §§4.9, 5.2 |
| payablesVnd | VND | Own closing outstanding payables | §§4.9, 5.2 |
| wagesVnd | VND | Own recognized weekly wage cost | §§4.9, 5.2 |
| profitVnd | signed VND | Own weekly net profit | §§4.9, 5.2 |

Multiple sectors in one week are intentional during sell-through. Empty sectors mean no observed sector sales, not zero historical demand. These are accounting/observed data only; no hidden market demand, opponent accounting, private policies, seeds, pools or future events.

### `CompanyResearchStateSchema`

| Field | Type | Bounds | GDD section |
|---|---|---|---|
| companyId | CompanyId | ID | §5.2 |
| throughRound | integer | 0–52, latest resolved round | §§2, 5.2 |
| history | ResearchHistoryRow[] | 0–52, strictly increasing unique rounds ≤ throughRound, same companyId | §§4.7, 5.2 |

### `ResearchMatchStateSchema`

| Field | Type | Bounds | GDD section |
|---|---|---|---|
| matchId | MatchId | ID | §§2, 5.2 |
| throughRound | integer | 0–52 | §§2, 5.2 |
| companies | CompanyResearchState[] | 1–8, unique companyId, each throughRound equals the match's | §5.2 |

### `ResearchOwnerViewSchema`

| Field | Type | Bounds | GDD section |
|---|---|---|---|
| matchId | MatchId | ID | §5.2 |
| companyId | CompanyId | Authenticated owner's ID | §5.2 |
| throughRound | integer | 0–52 | §§2, 5.2 |
| windowWeeks | enum integer | 0 / 4 / 12 / 52; 0 means no active DWH advanced history | §5.2 |
| history | ResearchHistoryRow[] | 0–windowWeeks, unique increasing rounds; throughRound − windowWeeks < round ≤ throughRound; same owner | §§4.9, 5.2 |

Window is an authoritative server-derived entitlement, never a client-selected permission. Age bounds apply even to sparse history: a single old row is not allowed just because its array is short. Short matches return fewer rows, never synthetic pre-match history. Downgrade/unequip narrows only the owner view; stored history and ledger remain intact. Free current reports and previous-week public observations remain available through existing DTOs, not this advanced-history window. BI cannot expand its input scope; Forecast needs active DWH and four distinct observed weekly rows and cannot read future RNG.

## Lifecycle rules and edge decisions

- Near iff storage group, principal outlet network **and** principal buyer group all match; otherwise far. Profiles are content data, never category-name engine branches (§4.7).
- PREPARE drafts can be replaced/removed; at most one SWITCH_SECTOR is accepted per company at lock, with no active project, a distinct known target, elapsed cooldown and enough unreserved cash for immediate charges (§4.7).
- Lock charges the switch fee exactly once and records the project; additional stock/refit/storage purchases are actual separate transactions, never free grants or double charges (§4.7).
- Readiness is not full trading shutdown: old shelves keep selling; signed POs/orders still execute and settle. Block new old-sector POs, including auto-PO, from commitment onward; permit funded new-sector preorders with normal supplier ETA (§4.7).
- Keep cash, existing receivables/payables/loans, workforce, equipment/stars, contracts/sites/assets and outlet relationships in their canonical state collections; no clone, reset, ownership transfer or debt forgiveness. Existing signed sites keep rent obligations; refits/cold storage cost actual money (§§4.7–4.8).
- Old lots retain their SKU/category, ownership, cost and expiry; GT shelf stock remains outlet-owned. Liquidation requires real buyer demand/budget and a ledger transaction; unsold expiry is ordinary spoilage, not free disposal proceeds (§§4.7–4.8).
- Complete only at/after readyDay with new-sector sellable stock, suitable storage and an eligible selling point; stamp actual completion, change currentCategoryId, clear activeProject, keep old stock and recognition records. Earliest next commitment = actual completion + 14 days (equality allowed); no retry before that (§4.7).
- First entry uses at most floor(source recognition × near/far cap × regional fit), evaluated once; return uses the previous sector's decayed record, never adds a new transfer. Fit/decay coefficients are **to measure** (B09), not defaults in these schemas (§4.7).
- D21: begin with no manufactured historical rows; gaps remain gaps, count only observed weeks, and do not pad the 4/12/52 windows. Exact Forecast error distribution/horizon remains **to measure** (§5.2).
- U18 (DWH/Forecast portion only): applicability/ownership does not imply an active data entitlement; derive the window from active DWH, and disable Forecast benefit until active DWH + four observed weekly rows. No vendor bonus bypasses prerequisites (§§5.2, 6.3).
- U04: compatibility uses content IDs and existing storage/site capability contracts, without changing the shared ambient/chilled/frozen/fresh vocabulary owned by T201/T203 (§§4.6–4.7).
- Other U08–U20 shop/risk/effect decisions remain with T202/T204; this task does not resolve them indirectly. B10 liquidation budgets/prices, extra refit/cold costs and supplier-delay distributions remain **to measure** and are not invented in quote fixtures.

## Integration handoff and exports

Affected callers/fixtures: contracts `content.ts` (two new content slices), `state.ts` (sector/research match or per-company slices), `commands.ts` (spread SectorCommandSchemas), `api.ts` and `report.ts` (authenticated owner DTOs), `index.ts`/`fixtures.ts` (T206 export/fixture wiring). Downstream: setup/round/validate/supply/auto-PO/NPC switching, DWH data projection, server persistence/routes/owner filtering, DMS/ERP previews, and harness transition/replay/privacy fixtures. Do not expose either match-wide state slice as an owner response.

T206 should export these values and the matching inferred type (same name without `Schema`):

- SectorProfileSchema, SectorSwitchRuleSchema, SectorContentSchema, ResearchContentSchema.
- SectorRecognitionSchema, SectorSwitchProjectSchema, CompanySectorStateSchema, SectorMatchStateSchema.
- SwitchSectorCommandSchema, SectorCommandSchemas (array; no separate inferred type).
- SectorSwitchQuoteSchema, SectorOwnerViewSchema.
- ResearchSectorSalesSchema, ResearchHistoryRowSchema, CompanyResearchStateSchema, ResearchMatchStateSchema, ResearchOwnerViewSchema.

Shared optional fields/version activation must preserve absent-field legacy meaning. Parent schemas must check category membership, company membership, matching match/day/round, the company's canonical category, and active entitlements. Server authentication must compare the view's companyId to the requester; a self-consistent DTO cannot authenticate itself. Full stock/site readiness, cash reservation, quote/fee recomputation, reputation decay and idempotent economic execution belong to engine/server tasks, not schema-only tests.

Fixture-only amounts/recognition snapshots are synthetic validation inputs, not proposed catalogue prices, operating-cost baselines or fitted decay coefficients. Near/far fee and timing seeds come from §4.7.

Evidence in `test/sector.test.ts`: small valid/invalid fixtures for every exported object, composable literal-type command array, one-project/cooldown/date checks, old/new stock and PO plus retained debt/workforce fixtures, multi-sector history, safe numeric bounds/aggregate overflow, 4/12/52 age windows, empty/short-match/downgrade views and nested private/foreign/future-data rejection. It is schema evidence, not a claim of engine execution or site/tech integration tests.
