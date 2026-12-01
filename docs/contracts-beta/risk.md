# T204 — Beta risk contracts

Source: GDD §§7.1–7.5, 8.4, 15; `docs/content-beta/risk.md`; decisions U06, U08, U15. Implementation: `packages/contracts/src/risk.ts`. These are new, opt-in interfaces, not additions to the legacy root schemas. No defaults are materialized. All incidents are abstract game-state changes: no addresses, traffic, executable payloads or real network actions.

## Shared bounds and notation

Every object is strict, including nested objects and commands. Unknown fields are rejected, not stripped. IDs use the existing `IdSchema`/company/region aliases (1–80 characters, machine-safe). Money uses integer nonnegative VND through `Number.MAX_SAFE_INTEGER`; packs use the same safe nonnegative integer range. BigInt comparisons and the existing `mulDivFloor` avoid overflow/precision loss in products. Refinements do not perform money arithmetic until base validation succeeds.

| Local schema / notation | Type and bounds | GDD section |
|---|---|---|
| `Round` | Integer 1–52 | §12 / Beta duration decision |
| `RoundBoundary` | Integer 0–56; individual fields narrow to 51, 52 or 54 | §7.5 timers |
| `Day` | Integer 0–378, zero-based; days 0–363 are simulation days, end 364 exclusive; allow final claims after play | §8.4 |
| `IncidentDay` | Integer 0–363 | §7.3, §8.4 |
| `DefenseFamily` | Anti-DDoS, WAF, EDR, Backup/DR, NGFW, SOC/SIEM, Cloud; internal family keys, not vendor display names | §7.2 |
| `Exposure` | digital_order_channel, d2c_web, vendor_app, business_endpoints, business_network | §7.2–7.5 |
| `Band` | thin / medium / thick; defense only | §7.5 |
| `RiskLevel` | low / medium / high; warning only | §8.4 |
| `Threat` | Four card IDs plus network_incident | §7.2 |

Bounds are storage limits, not new frequency distributions. Catalogue seed amounts are literals from the GDD. T239 must not silently tune them without coordinator contract approval.

## Content schemas

### `RiskCardIdSchema`
| Field | Type | Bounds | GDD section |
|---|---|---|---|
| value | Enum | channel_jam, web_break, malware, data_lock | §7.5, §15 |

### `RiskHazardIdSchema`
| Field | Type | Bounds | GDD section |
|---|---|---|---|
| value | Enum | storm_flood, warehouse_flood, power_outage, datacenter_outage | §8.4, §15 |

### `RiskCounterSchema`
| Field | Type | Bounds | GDD section |
|---|---|---|---|
| family | DefenseFamily | Seven internal family keys | §7.2 |
| stage | Enum | prevention / impact / recovery; WAF/EDR/NGFW prevention only; Anti-DDoS impact only; SOC recovery only; Backup/DR and Cloud impact or recovery | §7.4, U08/U15 |

### `RiskCardContentSchema`
Discriminated by `id`; every variant has its own strict fields. Counters must be distinct family×stage pairs and correct for that card; the content must still supply the intended available counters, not simply every defense in the game.

| Field | Type | Bounds | GDD section |
|---|---|---|---|
| id | RiskCardId | Four variants | §7.5 |
| name | Trimmed string | 1–120 characters, fictional/player-safe text | §7.5 |
| counters | RiskCounter[] | 1–5, no duplicate or wrong-threat counter | §7.2, §7.4 |
| needs | Literal by ID | digital_order_channel / d2c_web / any / vendor_app, respectively | §7.5 |
| costVnd | Literal by ID | 6M / 6M / 8M / 12M | §7.5, §15 |
| recoveryFeeVnd | Literal by ID | 4M / 4M / 6M / 10M | §7.5, §15 |
| days | Literal by ID | 2 / 2 / 3 / 3 | §7.5 |
| throughputCutBps | Literal, channel_jam only | 6000 | §7.5 |
| stopsNewOrders | Literal, web_break only | true | §7.5 |
| capacityCutBps | Literal, malware only | 5000 | §7.5 |
| manualMode, disablesAutomation | Literals, data_lock only | Both true; free 0★ manual functions remain | §7.5 |

Correct stage sets: jam → Anti-DDoS impact / Cloud impact or recovery; web → WAF prevention / SOC recovery; malware → EDR prevention / SOC recovery / Backup impact on damaged data only; data lock → EDR prevention / Backup impact or recovery / SOC recovery. Listing stages never authorizes applying an effect twice.

### `RiskHazardContentSchema`
| Field | Type | Bounds | GDD section |
|---|---|---|---|
| id, name | Hazard ID, string | Four IDs; name 1–120 characters | §8.4 |
| scope | Literal/enum by ID | storm: REGION or ROUTE; flood: WAREHOUSE; power: REGION; DC: COMPANY | §8.4 |
| days | Tuple of literals | storm [2,4], power [1,2], DC [1,3]; absent on one-time stock flood | §8.4, §15 |
| routeCapacityCutBps | Literal, storm only | 5000 | §8.4 |
| inventoryLossCapBps | Literal, flood only | 1500 | §8.4 |
| affectsStorage | Tuple, power only | [chilled, frozen] | §8.4 |
| needs | Literal, DC only | vendor_app | §8.4 |
| orderCapacityCutBps | Literal, DC only | 4000 | §8.4 |
| manualMode, disablesAutomation, stopsNewD2cOrders | Literals, DC only | All true | §8.4 |

### `RiskContentSchema`
| Field | Type | Bounds | GDD section |
|---|---|---|---|
| cards | RiskCardContent[] | Exactly four, distinct IDs (complete catalogue) | §7.5 |
| disruption | Strict rules object below | Required, no defaults | §7.5 |
| cyber | Strict rules object below | Required, one total hazard, not per-threat rates | §7.3–7.4 |
| hazards | Strict rules object below | Required | §8.4 |
| insurance | Strict rules object below | Required | §8.4 |

### `RiskContentSchema.disruption` and `.trace`
| Field | Type | Bounds | GDD section |
|---|---|---|---|
| enabledFromRound, baseSuccessBps | Literals | 8, 7000 | §7.5 |
| attackerCooldownRounds, attackerSpendCapBpsOfOpeningCash | Literals | 3, 1000 | §7.5 |
| targetShieldRounds, maxImpactIncidentsPerTargetPerRound | Literals | 2, 1 | §7.5 |
| impactCapBpsOfAffectedWeeklyVolume | Literal | 2500; affected part only, not total company volume | §7.5 |
| trace.baseBps, trace.socBpsByStar | Literal, tuple | 1000; [3000,5000,7000] | §7.5 |
| trace.fineMultiplier, trace.trustPenaltyRounds | Literals | 3, 2 | §7.5 |

### `RiskContentSchema.cyber`
| Field | Type | Bounds | GDD section |
|---|---|---|---|
| totalWeeklyBaseHazardBps | Literal | 15 across eligible threats in total | §7.3–7.4 |
| exposureMultiplierBps | Tuple | [5000,20000]; no eligible exposure → zero hazard | §7.3 |
| earlyProtectionRounds, majorIncidentCooldownRounds | Literals | 3, 4 | §7.3 |
| weeklyCapacityLossCapBps | Literal | 3000 | §7.3 |
| directLossCapBpsOfPositiveEquity, directLossCapBpsOfOpeningCash | Literals | 500, 3000; take the stricter cap, also reserve mandatory obligations | §7.3, U08 |

### `RiskContentSchema.hazards`
| Field | Type | Bounds | GDD section |
|---|---|---|---|
| events | RiskHazardContent[] | Exactly four distinct IDs | §8.4 |
| seasonWindowRounds, seasonEveryRounds | Literals | 6, 26 | §8.4 |
| warningLeadRounds, warningHitBps | Literals | 1, 7000 | §8.4 |
| earlyProtectionRounds, majorEventCooldownRounds | Literals | 3, 4 | §8.4 |
| directLossCapBpsOfPositiveEquity | Literal | 1000 | §8.4 |

### `RiskContentSchema.insurance`
| Field | Type | Bounds | GDD section |
|---|---|---|---|
| weeklyPremiumBpsOfAverageInventory | Literal | 30 = 0.3% | §8.4 |
| payoutBpsOfLostCost | Literal | 8000 = 80% of eligible cost, never revenue | §8.4 |
| payoutDelayDays | Literal | 14 | §8.4 |

## State slices

### `RiskSettingsSchema`
| Field | Type | Bounds | GDD section |
|---|---|---|---|
| disruptionEnabled, cyberEnabled, hazardsEnabled | Boolean | Explicit opt-ins; absent parent risk field keeps legacy behavior | §7.3, §7.5, §8.4 |
| peace | Boolean | Suppresses cards and hazards regardless of their enabled flags; Tutorial/Casual eligibility checked against host match mode | §7.5, U06 |

Peace is a setup/scenario setting, not a preparation command. It cannot be toggled to escape an already locked incident. Background cyber remains independently controlled; Tutorial disables destructive background events too.

### `RiskScopeSchema`
| Field | Type | Bounds | GDD section |
|---|---|---|---|
| kind | Discriminator | REGION / ROUTE / WAREHOUSE / COMPANY | §8.4 |
| regionId | RegionId | REGION, ROUTE, WAREHOUSE only | §8.4 |
| routeId | Id | ROUTE only | §8.4 |
| companyId | CompanyId | WAREHOUSE, COMPANY only | §7.5, §8.4 |
| warehouseId | Id | WAREHOUSE only | §8.4 |

### `RiskCounterWindowSchema`
| Field | Type | Bounds | GDD section |
|---|---|---|---|
| resolveRound | Round | 1–52 | §7.5 |
| equipmentThroughRound | Integer | 0–51, exactly resolveRound − 1; purchase/equipment changes locked through the preceding week | §7.5, U08 |
| counters | Strict {family,star}[] | 0–7, unique family; star integer 1–3 | §7.2, §7.5 |

Purchases locked in week r−1 and activated at the start of r can defend r. Purchases made during r cannot. This snapshot is private to its company.

### `RiskInsuranceClaimSchema`
| Field | Type | Bounds | GDD section |
|---|---|---|---|
| id, eventId | Id | One aggregate claim per company/event | §8.4 |
| peril | Enum | warehouse_flood / power_outage only | §8.4 |
| incurredDay, dueDay | IncidentDay, Day | dueDay = incurredDay + 14 | §8.4 |
| coveredLostCostVnd | Money | Positive actual loss after event/financial caps | §8.4 |
| payoutVnd | Money | Exactly floor(coveredLostCostVnd × 8000 / 10000) | §8.4 |
| paidDay | Day or null | Null pending, otherwise ≥ dueDay; paid once | §8.4 |

### `RiskInsuranceStateSchema`
| Field | Type | Bounds | GDD section |
|---|---|---|---|
| enabled | Boolean | Enrollment setting for the next locked week | §8.4, U08 |
| coveredRound | Round or null | Current paid coverage week; null if no coverage | §8.4 |
| averageInventoryCostVnd | Money | Floor of the previous completed week's seven daily company-owned inventory cost values / 7; first week uses opening cost | §8.4, U08 |
| premiumVnd | Money | Floor(average × 30 / 10000) if coveredRound present, otherwise zero | §8.4 |
| claims | RiskInsuranceClaim[] | 0–52, unique claim IDs AND event IDs | §8.4 |

Turning enrollment off does not retroactively erase paid coverage or existing claims. At lock, insufficient premium cash means no coverage for that week, not free insured losses or retroactive purchase after a warning/event.

### `RiskIncidentSchema.source` (private nested discriminator)
| Field | Type | Bounds | GDD section |
|---|---|---|---|
| kind | Literal | CYBER / CARD / HAZARD | §7.3, §7.5, §8.4 |
| threat | Threat | CYBER only | §7.2 |
| cardId, playId | RiskCardId, Id | CARD only; opaque reference, no attacker identity/roll | §7.5 |
| hazardId, eventId | RiskHazardId, Id | HAZARD only | §8.4 |

### `RiskIncidentSchema`
| Field | Type | Bounds | GDD section |
|---|---|---|---|
| id, source, scope | Id, source union, RiskScope | Cyber/card COMPANY scope; hazards enforce their declared scope | §7.3, §7.5, §8.4 |
| startedDay, endsDayExclusive | IncidentDay, integer ≤364 | End > start; cards start ≥49 (week 8), cyber/hazards ≥21 (week 4) | §7.3, §7.5, §8.4 |
| affectedWeeklyVolumePacks, lostVolumePacks | Qty | Card loss ≤25%, cyber ≤30%, hazard ≤100% of the affected baseline | §7.3, §7.5 |
| lostStockPacks | Qty | Physical write-off, not unsold throughput | §8.4 |
| exposedStockCostVnd, lostStockCostVnd | Money | Lost cost ≤ exposed value; warehouse flood additionally ≤15% | §8.4 |
| recoveryFeeVnd, directLossCapVnd | Money | Lost stock cost + recovery fee ≤ financial cap, compared with BigInt | §7.3–7.5, §8.4 |

Lost throughput is an operational counter, not a second financial expense. No lost-revenue amount exists. Engine owners compute `directLossCapVnd` from authoritative opening finances and obligations, not from a client field.

### `RiskCardResolutionSchema`
| Field | Type | Bounds | GDD section |
|---|---|---|---|
| id, round | Id, integer | Round 8–52 | §7.5 |
| attackerCompanyId, targetCompanyId | CompanyId | Different companies; no human/NPC restriction | §7.5, U06 |
| cardId, outcome | CardId, enum | SUCCEEDED / FAILED / REFUNDED | §7.5 |
| chargedVnd, refundedVnd | Money | Charge exactly catalogue cost; full refund only for REFUNDED, zero otherwise | §7.5 |
| traced | Boolean | Cannot trace a refunded/unattempted card; failed attempts may be traced | §7.5, U08 |

A refund represents a charge and full reversal (net zero). Validation-rejected requests do not create resolution records. A traced attempt deterministically assesses a system fine of 3×cost and a two-round trust penalty; actual fine payment/payable belongs in the shared ledger, not an extra risk cash balance.

### `RiskCompanyStateSchema`
| Field | Type | Bounds | GDD section |
|---|---|---|---|
| companyId | CompanyId | Owner of this private slice | §7.5 |
| lastCardRound | Integer or null | 8–52 or never attempted | §7.5 |
| shieldThroughRound | Integer | 0–54 inclusive; zero = none | §7.5 |
| lastMajorIncidentRound | Integer or null | 4–52, shared destructive background/hazard cooldown marker | §7.3, §8.4 |
| counterWindow | RiskCounterWindow | Private snapshot | §7.5 |
| incidents | RiskIncident[] | 0–52, unique IDs, company-scoped rows must belong to owner; no overlapping same-threat incidents; damaging cyber/hazards spaced ≥4 rounds | §7.3, §8.4 |
| insurance | RiskInsuranceState | Claims must reference an observed hazard's matching peril and exact capped stock cost, with incurred day during that incident | §8.4 |

Retain these bounded loss records while their claims remain in the slice. Damaging background incidents mean positive lost volume, stock cost or recovery fee; even differing perils share the four-round guard. Cards have their separate per-target shield rule.

### `RiskHazardScheduleSchema` — engine-only
| Field | Type | Bounds | GDD section |
|---|---|---|---|
| id, hazardId, scope | Id, HazardId, RiskScope | Correct peril scope | §8.4 |
| startsDay | Integer | 21–363; not published | §8.4 |
| durationDays | Integer | Storm 2–4, power 1–2, DC 1–3; warehouse flood one-day bookkeeping marker for one-time loss; event ends ≤364 | §8.4, U08 |

### `RiskSeasonWindowSchema` — public
| Field | Type | Bounds | GDD section |
|---|---|---|---|
| startRound, endRound | Round | Exactly six inclusive weeks, contained in one 26-week block | §8.4 |

### `RiskMatchStateSchema`
| Field | Type | Bounds | GDD section |
|---|---|---|---|
| settings | RiskSettings | Match-level switches | §7.5, §8.4 |
| companies | RiskCompanyState[] | 1–8, unique companies | Beta boundary |
| seasonWindows | RiskSeasonWindow[] | 0–2; at most one per 26-week block | §8.4 |
| hazardSchedule | RiskHazardSchedule[] | 0–52, unique event IDs; company references must exist | §8.4 |
| cardResolutions | RiskCardResolution[] | 0–360 (8×45 eligible weeks), unique IDs, existing parties, one submission per attacker/week; non-refunded attempts ≥3 rounds apart; excess targeting refunded before rolls; successful target protected next two rounds | §7.5, U08 |

RNG seeds belong in authoritative match configuration; use separately keyed cyber, hazard and card streams. Neither seeds nor future stream state belongs in an owner projection. There is no hidden schedule field in a public DTO.

## Player-visible DTOs

### `RiskPublicTargetSchema`
| Field | Type | Bounds | GDD section |
|---|---|---|---|
| companyId, defenseBand | CompanyId, Band | Rival identity and coarse defense only | §7.5 |
| exposures | Exposure[] | 0–5, distinct; no SKU, stars, cash buffer or exact defenses | §7.2, §7.5 |
| insolvent, shieldThroughRound | Boolean, integer | Public eligibility; shield 0–54 | §7.5 |

### `RiskWarningSchema`
| Field | Type | Bounds | GDD section |
|---|---|---|---|
| issuedRound, forRound | Integers | 3–51, 4–52; forRound = issuedRound + 1 | §8.4 |
| regionId, band | RegionId, RiskLevel | No event ID, true/false result or scheduled scope | §8.4 |

### `RiskEstimateSchema`
| Field | Type | Bounds | GDD section |
|---|---|---|---|
| threat, exposed | Threat, boolean | Own exposure only | §7.2–7.3 |
| residualRiskBand | Enum | none / low / medium / high; none iff no exposure | §7.3 |
| counterFamilies | DefenseFamily[] | 0–7 distinct own applicable counters, never rival equipment | §7.2–7.3 |
| lossPreventedVnd | Money | Observed, not future expected rolls | §7.3 |

### `RiskTraceNoticeSchema`
| Field | Type | Bounds | GDD section |
|---|---|---|---|
| round, attackerCompanyId, cardId | Integer, CompanyId, CardId | Round 8–52; public identity only after trace; fine and two-round penalty derive from catalogue | §7.5 |

### `RiskOwnerProjectionSchema`
Strictly extends **only the requesting company's** RiskCompanyState, preserving its refinements. It never embeds RiskMatchState.

| Field | Type | Bounds | GDD section |
|---|---|---|---|
| companyId, lastCardRound, shieldThroughRound, lastMajorIncidentRound, counterWindow, incidents, insurance | Own RiskCompanyState fields | Same bounds above; no rival/private company slices | §7.3, §7.5, §8.4 |
| matchWeeks | Literal union | 12 / 52, copied from host config | Beta boundary |
| asOfRound, asOfDay | Integers | Round 0–matchWeeks (0 = SETUP); day in current week, allow final claims through matchWeeks×7+14 | §8.4 |
| settings | RiskSettings | Public rules, not editable through this DTO | §7.5, §8.4 |
| targets | RiskPublicTarget[] | 0–7 distinct rivals, excludes self | §7.5 |
| estimates | RiskEstimate[] | 0–5, distinct threats | §7.3 |
| outgoingCards | RiskCardResolution[] | 0–45; only requester as attacker, round ≤ asOfRound | §7.5 |
| warnings | RiskWarning[] | 0–5, distinct regions; issued now, for next playable round only | §8.4 |
| seasonWindows | RiskSeasonWindow[] | 0–2, distinct blocks, ends within stored duration; intentionally public from SETUP | §8.4 |
| traceNotices | RiskTraceNotice[] | 0–120 (8×15 actual attempts); no future traces | §7.5 |

Own incidents must already have started, claims must already be incurred, and paid claims cannot show a future payment. Pending claims may expose their known due day/amount; this is not a hidden event roll. Timer histories cannot be future dated. At SETUP the counter snapshot is for week 1 with changes through round 0. DTO structure cannot authenticate ownership: the server must select the slice using the authenticated company ID, never a client-selected company ID.

## Commands

### `RiskCommandSchemas[0]` — play disruption card
| Field | Type | Bounds | GDD section |
|---|---|---|---|
| type | Literal | PLAY_DISRUPTION_CARD | §7.5 |
| cardId | RiskCardId | Four catalogue IDs | §7.5 |
| targetCompanyId | CompanyId | Stable game ID, no address or human/NPC distinction | §7.5, U06 |

### `RiskCommandSchemas[1]` — inventory insurance
| Field | Type | Bounds | GDD section |
|---|---|---|---|
| type | Literal | SET_INVENTORY_INSURANCE | §8.4 |
| enabled | Boolean | Enroll/cancel for next locked week | §8.4, U08 |

### `RiskCommandSchema`
| Field | Type | Bounds | GDD section |
|---|---|---|---|
| value | Discriminated union by type | Exactly the two strict objects above; no client cost, amount, chance, attacker identity or settlement date | §7.5, §8.4 |

## Edge decisions for coordinator review

- **U06:** Humans and NPCs use the same target ID and checks from week 8; 52-week PvP is enabled by the host; Peace is setup-only for Tutorial/Casual and overrides card/hazard enablement, while 12-week scenarios remain explicit opt-ins.
- **U08 — ordering/refunds:** Validate against opening state, then choose the lexicographically smallest eligible attacker company ID per target before RNG; refund other cards completely, with no cooldown or trace; a rolled failure still pays and starts cooldown.
- **U08 — timing:** An attempt in r permits the next at r+3; a success shields r+1 and r+2 inclusive; pre-week equipment changes through r−1 form the counter snapshot, never purchases made in r.
- **U08 — precedence:** §7.4 typed prevention/impact/recovery wins over §7.5 generic wording; Backup/DR applies its coefficient once to duration-based loss via duration and once only to separate nonduration data-loss cost, never twice to the same bucket; §8.4 explicitly includes DC recovery duration.
- **U08 — duration:** Use zero-based half-open day intervals, ceil reduced duration to whole simulation days with a one-day minimum, and represent a one-time warehouse stock write-off with a one-day record, not a new invented flood duration distribution.
- **U08 — financial protection:** Clamp positive equity/cash bases at zero; hazards cap direct cost at floor(10% positive equity); background cyber uses min(max(0, ceil(5% positive equity)−1 VND), floor(30% opening cash)); all direct incident charges also reserve mandatory obligations, so zero/negative equity cannot produce a negative cap or forced incident bankruptcy.
- **U08 — ledger order:** Reserve mandatory obligations first, apply capped physical inventory loss then recovery cost from remaining cap/headroom, assess trace fines to the system (unaffordable remainder is a payable, not forced bankruptcy), and never transfer victim loss to an attacker or expense unearned revenue again.
- **U08 — insurance:** Price next week's coverage from the previous completed week's seven daily company-owned inventory cost snapshots (opening inventory cost for week 1), floor average and premium to VND, require paid coverage before loss, aggregate one claim per company/event at the actual stock-write-off day, and insure 80% of the post-cap cost without an additional deductible/ceiling absent a GDD basis; cancellation/unpaid future premiums preserve existing claims.
- **U08 — trace:** Trace only rolled attempts, including failures; never refunded or rejected cards; public notices reveal only already traced attackers and known card type.
- **U15:** SOC detection/handling and YAML cyber_recovery_time_reduction are the same recovery-duration multiplier (20/40/70% by star), applied once, not prevention and not an additional post-duration cost discount.

The above are proposed contract semantics, not claims that engine behavior has been implemented or calibrated. Unknown hazard frequency weights, closure shares, pantry/wallet effects, exposure/eligible-threat weighting, Cloud recovery coefficient and defense-band thresholds remain **to measure** in the content draft; no replacement probabilities or prices are invented here.

## Integration boundary / requests

No existing caller, root export, fixture or legacy schema is changed. New tests import directly from `src/risk.ts`. T201/T206 own all wiring:

1. Re-export the schemas listed in this document, `RiskCommandSchemas`, and types `RiskContent`, `RiskSettings`, `RiskCompanyState`, `RiskMatchState`, `RiskOwnerProjection`, `RiskCommand` from `index.ts`.
2. Spread `RiskCommandSchemas` into CommandSchema. Attach optional version-gated risk content/config/state/owner fields; an absent field must remain absent, preserving legacy parse/replay. Do not enable new economic behavior just because parsing succeeded.
3. Host state/config validation must enforce actual match duration, company/route/warehouse membership, mode/Peace permission, opening-cash spend limit, insolvency/exposure gates, shield/cooldown markers, catalogue availability, current premium coverage, and loss-cap derivation against authoritative finances/inventory. These contextual checks cannot be decided by a standalone client command schema.
4. T234/T235/T283/T236/T237 implement command resolution, canonical target ordering, separate RNG streams, capped stock/fee accounting, snapshot defense stages and exactly-once claim payment with ledger IDs. T242 must construct allowlisted projections and publish trace notices only from traced records, never serialize an engine match slice.
5. The 12-week hazard scenario owes exactly one eligible event in weeks 5–10; 52-week season schedules and expectation 2–3 events need T239's approved rates, not a fabricated per-week probability. Scenario/tutorial eligibility and final settlement/scoring cutoff belong to host integration, not new legacy defaults.
