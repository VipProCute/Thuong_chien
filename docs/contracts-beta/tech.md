# T202 — Technology contracts (B0 proposal)

Source: GDD §5–§6 and §15 technology/shop/families/vendors; `docs/content-beta/tech-catalog.md`; `docs/content-beta/decisions.md`. Implementation: `packages/contracts/src/tech.ts`. These are **new opt-in slices**, not changes to the legacy contracts. T206 must review and wire them; no legacy defaults, exports, package versions or golden hashes change here.

## Boundary conventions and consumers

- Every object is `z.strictObject`; unknown properties are rejected, including nested owner DTO properties. No coercion or implicit defaults. All arrays and strings have explicit caps.
- `Id` = existing `IdSchema` (1–80 ASCII machine-safe characters); `VND` = existing nonnegative safe-integer `MoneyVndSchema`; quantities use existing safe-integer `QtySchema`. Computed money totals are checked with `BigInt`, never imprecise number addition.
- Weeks refer to match rounds, not calendar weeks. Ordinary weeks are 1–52; a boundary week may be 53 (suspension/lock scheduled after the final week). Duration is explicitly 12, 26 or 52. This does not change the coordinator's release-duration policy.
- Catalogue `publicName` is configurable fictional player-facing text; vendor keys are internal only. This schema validates text length, not trademark rights or a list of fictional aliases. Content ownership must supply approved aliases rather than render keys.
- Content loaders consume `TechContentSchema`; state/setup/replay consume `TechCompanyStateSchema`/`TechMatchStateSchema`; command validation consumes `TechCommandSchemas`; owner projections and web/NPC previews consume `TechOwnerProjectionSchema`. Engine shop/equipment/entitlement/effect/upkeep modules and server persistence must implement the transitions below. Test fixtures are local to `test/tech.test.ts`, not additions to shared fixtures.
- Structural parsing is not authorization or an economic transition. The engine must join products to the pinned catalogue, verify enabled/applicable eligibility, exact price/funds, command phase, debt and capacity, and resolve commands atomically. The server must bind the one-company projection to its authenticated owner and supply version/idempotency around every command.

## Identifier and scalar schemas

### `TechFamilyIdSchema`
| Field | Type | Bounds | GDD |
|---|---|---|---|
| value | enum | `dms, erp, hrms, wms, tms, crm, camera_ai, scm, dwh, bi, ai_forecast, rpa, cloud, ipaas, anti_ddos, waf, edr, backup_dr, ngfw, soc_siem` | §5.2, §6.4 |

### `TechActiveFamilyIdSchema`
| Field | Type | Bounds | GDD |
|---|---|---|---|
| value | enum | `dms, erp, hrms` only | §5.1 |

### `TechVendorIdSchema`
| Field | Type | Bounds | GDD |
|---|---|---|---|
| value | enum | `viettel, vnpt, fpt, cmc, misa, vin, bkav, vng`; never used as display text | §6.1, §6.4 |

### `TechProductIdSchema`
| Field | Type | Bounds | GDD |
|---|---|---|---|
| value | Id | `<vendorId>_<familyId>`; both components from the enums above; catalogue membership checked separately | §5.1, §6.4 |

### `TechActiveProductIdSchema`
| Field | Type | Bounds | GDD |
|---|---|---|---|
| value | TechProductId | family suffix must be `dms`, `erp` or `hrms`; does not assert enabled vendor pairing | §5.7 |

### `TechStarsSchema`
| Field | Type | Bounds | GDD |
|---|---|---|---|
| value | integer literal union | 1 / 2 / 3, no paid 0★ | §5.5 |

### `TechTierSchema`
| Field | Type | Bounds | GDD |
|---|---|---|---|
| value | integer literal union | 1 / 2 / 3 / 4; never Beta tier 5 | §5.2 |

### `TechFeatureSchema`
| Field | Type | Bounds | GDD |
|---|---|---|---|
| value | enum | 45 exact source feature tokens: `dms.basic`, `erp.manual`, `hrms.manual` and the 14 paid tokens for each ACTIVE family | §5.1–§5.2, §3.1–§3.3, §15 `features_by_star` |

## Catalogue schemas

### `TechPrerequisitesSchema`
| Field | Type | Bounds | GDD |
|---|---|---|---|
| equippedFamilyIds | family[] | 0–20, unique; catalogue must contain references; family cannot depend directly on itself | §5.2–§5.3 |
| minHistoryWeeks | integer | 0–52; Forecast seed requires 4 | §5.2 |
| minPaidActiveApps | integer | 0–3; iPaaS seed requires 2; excludes free/suspended apps | §5.2 |

### `TechEffectSchema`
| Field | Type | Bounds | GDD |
|---|---|---|---|
| metric | enum | 27 named metrics: loss, capacity, cost, history, diagnosis, forecast, sync, defense and vendor metrics; exact names in `tech.ts` | §5.1–§5.3, §6.3 |
| scope | enum | one fixed eligible scope per metric (e.g. transport → `variable_freight`, admin cost → `variable_admin`, forecast → `forecast_residual`); no whole-revenue or fixed-wage scope | §5.3, §6.3 |
| operation | enum | `REDUCE_REMAINDER_BPS`, `ADD_BPS`, `SET_WEEKS`, `SET_LEVEL`; must match metric | §5.3 |
| value / cap | integer | 0 ≤ value ≤ cap ≤ 10000; history cap ≤52, diagnosis cap ≤3; effective global cap additionally comes from rules | §5.3 |
| requires | prerequisites | explicit, even when empty/zero | §5.1–§5.3 |
| source | string | 1–240; source/rationale pointer, no hidden outcomes | §5.1 |

`cross_app_history` uses SET_WEEKS; `diagnosis` uses SET_LEVEL; pick/sales capacity, retention, outlet acquisition and marketing efficiency use ADD_BPS; other metrics reduce the eligible remainder. The catalogue supplies actual coefficients and prerequisites; the schema does not fabricate missing baseline economics. In particular, schema capacity supports DWH 4/12/52 and BI 1/2/3 without granting future data access.

### `ActiveStarSchema` (nested)
| Field | Type | Bounds | GDD |
|---|---|---|---|
| weeklyFeeVnd | VND | safe integer, ≥0 | §5.2 |
| features | feature[] | 1–5; exactly that family's **new** permissions at this star; duplicates, wrong-family and free features rejected | §5.1–§5.2, §15 |

### `PassiveStarSchema` (nested)
| Field | Type | Bounds | GDD |
|---|---|---|---|
| weeklyFeeVnd | VND | safe integer, ≥0 | §5.2 |
| effects | effect[] | 1–2; unique metrics; each star replaces the preceding vector | §5.2–§5.3 |

### `TechFamilySchema`
| Field | Type | Bounds | GDD |
|---|---|---|---|
| id / name | family / string | canonical ID; display name 1–120 | §5.1–§5.2 |
| kind | enum | ACTIVE iff DMS/ERP/HRMS; otherwise PASSIVE | §5.1 |
| tier | tier | 1–4, independent of stars | §5.1–§5.2 |
| enabled | boolean | explicit profile/scenario switch | §6.7 |
| basePriceVnd | positive VND | cumulative maximum purchase total must fit safe integer (6P passive; floor(6.25P) ACTIVE including possible direct first markup) | §5.5, §5.7 |
| applicability | Id[] | 0–20 unique content-defined business/exposure gates; empty = no extra gate | §5.3, §5.6, §6.5 |
| requires | prerequisites | explicit | §5.2 |
| stars | tuple | exactly three ACTIVE or PASSIVE star objects, ordered 1★ / 2★ / 3★ | §5.2 |

### `TechVendorThresholdSchema`
| Field | Type | Bounds | GDD |
|---|---|---|---|
| count | integer | 2–9 distinct eligible equipped families | §6.2–§6.3 |
| enabled | boolean | explicit; can disable unreachable S3 milestones | §6.7 |
| effects | effect[] | 1–2 unique metrics, **total** at threshold, not a delta | §6.2–§6.3 |

### `TechVendorSchema`
| Field | Type | Bounds | GDD |
|---|---|---|---|
| id / publicName | vendor / string | internal key; fictional display name 1–120 | §6.1 |
| enabled | boolean | explicit | §6.7 |
| thresholds | threshold[] | 1–4, strictly increasing counts; no duplicate milestones | §6.2–§6.3 |

### `TechProductSchema`
| Field | Type | Bounds | GDD |
|---|---|---|---|
| id | Id | must equal `<vendorId>_<familyId>` | §5.1, §6.4 |
| familyId / vendorId | family / vendor | references pinned catalogue rows; no product-specific economics | §6.4 |
| publicName | string | 1–120; fictional player-facing label | §6.1 |
| enabled | boolean | explicit, independent of current ownership | §5.7, §6.7 |

### `TechRulesSchema`

These literals freeze the documented default, not new tuning knobs. A balance change needs a reviewed new contract/content version; no fallback gate/focus settings are silently mixed in.

| Field | Type | Bounds / exact default | GDD |
|---|---|---|---|
| starRule / purchaseMultipliers | literal / tuple | REPURCHASE_UPGRADES / [1,2,3]; paid-star maximum 3 | §5.5 |
| star3MinWeek | strict object | weeks12: 6; weeks26And52: 10 | §5.5 |
| benchSize / sellRefundBps / oneEquippedPerFamily | literals | 8 / 4000 / true | §5.5 |
| capacitySlots | tuple | [4,6,8,10,12,15] | §5.6 |
| capacityUpgradeCostsVnd | tuple | [50M,90M,150M,230M,350M] integer VND | §5.6 |
| capacityUnlockWeeks | tuple | [5,10,17,26,36] | §5.6 |
| sliceMaxSlots | literal | 8, S3 only | §5.6 |
| shopSlots / activeSlot | literals | 5 / 1 | §5.7 |
| rerollCostVnd / maxRerollsPerWeek | literals | 5M / 3 | §5.7 |
| lockDurationWeeks | literal | 1 | §5.7 |
| focusSlot / focusChanceBps / focusGuaranteeAfterMisses | literals | 5 / 2500 / 3 | §5.7 |
| directFirstActivePriceBps | literal | 12500 (125%, not +125%) | §5.7 |
| tierWeightsByWeek | tuple of strict objects | starts 1/5/13/26; four-tier bps [7500,2500,0,0], [5500,3500,1000,0], [3500,4000,2000,500], [2000,3500,3000,1500] | §5.7 |
| caps | strict object | cost reduction 4500, process loss 7500, theft loss 8500, capacity bonus 6000, retention probability 9500, cyber prevention 9500, cyber impact reduction 9700, recovery reduction 8500, outlet acquisition probability 8500 (all bps) | §5.3, §6.3 |

### `TechContentSchema`
| Field | Type | Bounds | GDD |
|---|---|---|---|
| profile | enum | S3 / BETA; independent of match length | §6.7 |
| rules | rules | required opt-in configuration | §5–§6 |
| families | family[] | 1–20, unique IDs | §5.2 |
| vendors | vendor[] | 1–8, unique IDs | §6.3 |
| products | product[] | 1–76, unique IDs/pairs; existing family/vendor references | §6.4 |

Full BETA requires exactly 20 families, 8 vendors, 76 products and 28 thresholds. S3 permits subset fixtures/catalogues; T214 supplies its five-family seed. Shape/cardinality checks do not prove the §6.4 matrix, per-family prices, effect coefficients or exact prerequisite values: content validation/tests must compare the approved seed to that source. Prerequisite references inside family effects and vendor effects must exist.

## Persisted state and owner projection

### `TechUpkeepArrearSchema`
| Field | Type | Bounds | GDD |
|---|---|---|---|
| payableId | Id | reference to authoritative ledger obligation, not a second payable balance | §5.5 |
| week | integer | 1–52, original billed period | §5.5 |
| outstandingVnd | positive VND | remaining balance, not original amount to charge again | §5.5 |

### `TechOwnedProductSchema`
| Field | Type | Bounds | GDD |
|---|---|---|---|
| productId / familyId / vendorId | product / family / vendor | must agree canonically | §5.5, §6.4 |
| stars | stars | 1–3 | §5.5 |
| purchasePaymentsVnd | positive VND[] | 1–3; count = stars; sum safe; actual payments only, excludes upkeep/rerolls | §5.5 |
| equipped | boolean | bench if false; suspended/inapplicable equipped products still occupy slots | §5.5–§5.6 |
| lastUpkeepWeek | integer | 0–52, last recorded billing period; survives arrears repayment | §5.5 |
| suspendedFromWeek | integer or null | 1–53; suspension starts at boundary; can remain set with zero arrears until next lock reactivation | §5.5 |
| arrears | arrear[] | 0–52, unique weeks/payable IDs; billed weeks only; safe total; nonempty requires scheduled suspension | §5.5 |

### `TechOfferSchema`
| Field | Type | Bounds | GDD |
|---|---|---|---|
| offerId | Id | immutable, distinct per slot generation | §5.7 |
| slot | integer | 1–5 | §5.7 |
| generatedWeek / refreshIndex | integer / integer | 1–52 / 0–3; kept on preserved locked offers | §5.7 |
| status | enum | AVAILABLE / SOLD / EMPTY | §5.7; U11/U13 |
| productId / targetStars / priceVnd | product / stars / positive VND | required for AVAILABLE and SOLD; forbidden on EMPTY | §5.5, §5.7 |
| reason | enum, EMPTY only | NO_ELIGIBLE_PRODUCT / INVALIDATED | U11/U13 |

SOLD retains its purchase-time terms; other AVAILABLE duplicates are repriced to current next star without changing offer ID. EMPTY has no purchasable price or product.

### `TechShopStateSchema`
| Field | Type | Bounds | GDD |
|---|---|---|---|
| week / rerollsUsed | integer / integer | 1–52 / 0–3 | §5.7 |
| lockedForWeek | integer or null | exactly week+1 if set, ≤53; lock is consumed/reset when advancing | §5.7 |
| focusProductId / focusMisses | product or null / integer | owned target; 0–3; no target requires zero misses | §5.7 |
| offers | offer[] | exactly five ordered slots 1–5, unique offer IDs; duplicate products allowed | §5.7 |

Slot 1 must name an ACTIVE product unless EMPTY. Offer provenance cannot be future; an offer generated this week cannot exceed the current reroll index. After any current-week reroll, every slot must belong to that latest current-week generation; older locked offers cannot survive. AVAILABLE duplicates must agree on their live price. Saved RNG derives from existing match seed + company/week/refresh/slot; there is no finite shared pool or extra mutable pool in this slice.

### `TechCompanyStateSchema`
| Field | Type | Bounds | GDD |
|---|---|---|---|
| companyId | company Id | owner binding remains server responsibility | §5.7–§5.8 |
| capacityLevel | integer | 1–6; ≤corresponding slot count equipped | §5.6 |
| capacityUpgradeWeek | integer | 0 if level 1, otherwise last upgrade week at/after that level's gate, not future; engine additionally enforces one level/week | §5.6 |
| everOwnedActiveFamilies | active-family[] | 0–3 unique; must contain all currently owned paid ACTIVE families; never cleared by sale | §5.7 |
| products | owned[] | 0–23; ≤8 benched, ≤15 equipped, one equipped per family; unique product IDs; payable IDs unique company-wide | §5.5–§5.6 |
| shop | shop state | owner-specific; focus must be owned; AVAILABLE target = owned stars+1 or 1 if unowned | §5.5–§5.7 |

Arrears must schedule suspension no later than the first unpaid week's next boundary; future billing is rejected. Paid histories and suspension metadata survive bench moves, vendor swaps, reload and normal draft undo. Sale removes the owned product but not lifetime ACTIVE history.

### `TechMatchStateSchema`
| Field | Type | Bounds | GDD |
|---|---|---|---|
| profile / durationWeeks | enum / literal union | S3 or BETA / 12,26,52 | §5.5–§5.7, §6.7 |
| companies | company[] | 1–8, unique company IDs; each shop week ≤duration | §5.7–§5.8 |

S3 caps level at 3/eight slots. BETA has no duration-based slice cap. Neither owned 3★ nor a priced 3★ offer is legal before week 6 (12-week match) or 10 (26/52). This schema is internal; **never send it as an owner DTO**.

### `TechFeatureFlagSchema`
| Field | Type | Bounds | GDD |
|---|---|---|---|
| feature | feature enum | known feature only | §5.1–§5.2 |
| enabled | boolean | effective permission in this projection, not an editable client flag | §5.3, §5.8 |

### `TechVendorStackDtoSchema`
| Field | Type | Bounds | GDD |
|---|---|---|---|
| vendorId | vendor | internal reference to public-name catalogue | §6.1 |
| count | integer | 0–15 eligible equipped families, never sum of stars | §6.2 |
| activeThreshold | integer or null | 2–9 and ≤count, or null | §6.2–§6.3 |
| effects | effect[] | 0–2; empty iff no threshold; otherwise current threshold's total | §6.2–§6.3 |

### `TechOwnerProjectionSchema`
| Field | Type | Bounds | GDD |
|---|---|---|---|
| company | company state | exactly one company's visible shop, equipment, own purchase payments, own arrears and capacity | §5.8 |
| features | feature-flag[] | exactly 45 unique flags; all three free flags enabled; paid flags exactly match cumulative equipped, unsuspended license star unlocks | §5.1–§5.3 |
| vendors | vendor-stack DTO[] | 0–8 unique vendors; no rival-private data | §6.2 |

No seeds, hidden pools, rival companies, future offers or future simulation results are accepted. A vendor count cannot exceed that vendor's equipped, unsuspended families. Applicability/prerequisites and exact highest threshold/effect matching still require catalogue + business-state validation at projection construction. ACTIVE features are cumulative; free tools can never be disabled.

## Command schemas

All command objects are exported through the readonly tuple `TechCommandSchemas`, suitable for spreading into T206's `z.discriminatedUnion('type', ...)`. No command accepts company IDs, price, refund, star count, vendor stack, effect, cash or RNG from the client. Existing draft/version/idempotency envelopes remain coordinator-owned.

### `TechCommandSchema` / `TechCommandSchemas`
| Field | Type | Bounds | GDD |
|---|---|---|---|
| value / tuple entries | discriminated union / ten strict Zod objects | exactly the ten command shapes below; tuple can extend the shared union without nested wrappers | §5.5–§5.8 |

### `BUY_OFFER`
| Field | Type | Bounds | GDD |
|---|---|---|---|
| type / offerId / equip | literal / Id / boolean | live offer ID; buy-and-equip or bench; authoritative current price/next star | §5.5, §5.7 |

### `REROLL_SHOP`
| Field | Type | Bounds | GDD |
|---|---|---|---|
| type | literal | commit 5M, increment reroll generation ≤3, remove lock; not undoable | §5.7 |

### `LOCK_SHOP`
| Field | Type | Bounds | GDD |
|---|---|---|---|
| type / locked | literal / boolean | set or clear following-week lock; no free refresh on unlock | §5.7 |

### `SET_TECH_FOCUS`
| Field | Type | Bounds | GDD |
|---|---|---|---|
| type / productId | literal / product or null | owned product; null clears; applies next generation; actual target changes reset misses | §5.7 |

### `BUY_DIRECT_ACTIVE`
| Field | Type | Bounds | GDD |
|---|---|---|---|
| type / productId / equip | literal / ACTIVE product / boolean | only first lifetime paid-family ownership, enabled matrix pair; price floor(P×12500/10000) | §5.7 |

### `EQUIP_TECH`
| Field | Type | Bounds | GDD |
|---|---|---|---|
| type / productId / sellReplaced | literal / product / boolean | atomically swap owned SKU; true explicitly confirms whole replaced-product sale instead of bench | §5.5 |

### `UNEQUIP_TECH`
| Field | Type | Bounds | GDD |
|---|---|---|---|
| type / productId | literal / product | atomic move to bench; full bench refuses with no side effects | §5.5 |

### `SELL_TECH`
| Field | Type | Bounds | GDD |
|---|---|---|---|
| type / productId | literal / product | entire owned product; preparation only; floor(sum(actual purchase payments)×4000/10000) | §5.5 |

### `UPGRADE_IT_CAPACITY`
| Field | Type | Bounds | GDD |
|---|---|---|---|
| type | literal | next level only, at most once/week; gated cost; no ERP-star prerequisite, resale, stack or Cloud recursion | §5.6 |

### `PAY_TECH_ARREARS`
| Field | Type | Bounds | GDD |
|---|---|---|---|
| type / productId | literal / product | settle all remaining linked arrears if affordable; no client amount; do not create/charge a second payable | §5.5; U19 |

## Proposed deterministic decisions U09–U20

These are recorded here for coordinator review per T202's ownership restriction; `decisions.md` itself is not edited.

- **U09:** canonical lowercase snake-case family IDs above, existing vendor keys, product `<vendor>_<family>`; names are separate public text, enabled is content data, applicability is evaluated from content-defined business/exposure gates.
- **U10:** ordinary slots draw tier by source bps then uniformly among eligible families then uniformly among eligible vendors; slot 1 bypasses tier odds and draws uniformly among eligible ACTIVE families then vendors (explicit deterministic gameplay default, not a market measurement).
- **U11:** when a slot's eligible set is exhausted, emit EMPTY/NO_ELIGIBLE_PRODUCT with stable ID, never loop forever, charge a purchase or violate ACTIVE slot 1; ineligible focus falls back to the normal slot draw.
- **U12:** only an eligible newly generated slot 5 updates misses; hits in slots 1–4 do not count, ineligible target freezes counter, target change/clear resets it, identical target is a no-op; ordinary undo does not rewind focus or committed reroll history and reload/kept lock never advances them.
- **U13:** preserve unsold valid locked offers once; sold slots regenerate on next week, not immediately; duplicates reprice to next star retaining ID; maxed/newly invalid offers become EMPTY/INVALIDATED without refill until actual next generation, and buy revalidates live terms.
- **U14:** iPaaS counts only equipped, applicable, unsuspended paid ACTIVE vendor licenses (not free apps); unmet prerequisites exclude from draws and disable effects/stack, though retained products can stay equipped and consume slots.
- **U15:** SOC/SIEM's source recovery-time parameter represents one combined detection/handling/recovery duration modifier, applied once, never independently to multiple stages.
- **U16:** S3 is an explicit profile (max eight slots); BETA uses all six capacity levels and scenario-enable data independently of 12/26/52 duration, truncated only by week gates.
- **U17:** select one current star vector and highest enabled vendor threshold; group by metric/scope, multiply remaining fractions for reductions (exact integer/rational intermediate), add bps for increases/probabilities, then clamp once to metric caps and eligible base, floor final VND/packs once; retain fractional carry for controllable collection delay and do not round intermediate discounts or double-count recovery damage.
- **U18:** no eligible business/exposure or unmet prerequisites means no effect/stack but equipped slot remains consumed; defense with exposure counts even without an incident; Forecast needs equipped active DWH plus four observed weeks; CMC licenses may count when applicable while absent infra-cost/recovery models expose conditional, zero-effect bonuses rather than inventing economics.
- **U19:** unpaid upkeep records exactly one linked payable per product/week, suspends next week and never bills the recorded amount twice; partial ledger repayment retains suspension, all arrears cleared permits reactivation only at the next lock; no penalty/interest, and the dedicated command pays all arrears atomically or refuses unaffordable settlement.
- **U20:** floor(40% of actual purchase payments) includes the direct-purchase markup and actual discounts, excludes reroll/upkeep, refunds no individual stars, retains lifetime ACTIVE purchase history after sale; IT-capacity purchases are not Vin-discounted facility expansion.

## Freeze handoff / limits

T206: export the schemas and types from `tech.ts`, spread `TechCommandSchemas` into the shared command union, add optional/versioned tech content/state/DTO fields without changing absent legacy-field semantics, bind shared fixtures and validate old-save replay. T201 owns any shared duration wiring. Schema fixtures intentionally use a small S3-shaped subset, not a replacement Beta catalogue. Content owners must provide the real 20/8/76/28 seed, approved fictional aliases and documented applicability/effect baseline references.

Transition tests (seeded draw/focus/lock/undo, authoritative prices/refunds, payable conservation, timing, atomic capacity/bench swaps, projection ownership and NPC parity) belong to the upcoming engine/server tasks; these contracts do not claim to implement those systems or run Beta balance gates.
