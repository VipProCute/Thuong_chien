# T203 — Channel and site contracts

Implementation: `packages/contracts/src/channels.ts`; local valid/invalid fixtures: `packages/contracts/test/channels.test.ts`.
These are isolated Beta interfaces, not changes to legacy schemas or activated engine behaviour. T206 owns barrel exports and command composition; T201/T206 own shared content/state/API/inventory/ledger integration. No package version or legacy fixture is changed here.

## Conventions and integration boundary

- Every object is strict; unknown properties fail, including nested command fields. No defaults materialize new state in old saves.
- `Id` means existing `IdSchema` (1–80 ASCII letters/digits/underscore/hyphen, first character alphanumeric). Semantic IDs import their existing aliases.
- `Money`/`Qty` mean existing nonnegative safe-integer VND/packs, maximum `Number.MAX_SAFE_INTEGER`. `Bps` is integer 0–10,000. No money or pack coercion.
- `Week` = integer 1–52; `ActivationWeek` = 1–53 (a week-52 commitment may remain pending beyond match end; it does not create a playable week 53). `Day` = integer 0–10,000, matching existing simulation-day limits. `Delay` = integer 0–365. Delay/collection caps are serialization safety limits, not calibrated economics.
- Four explicit handling values: ambient, chilled, frozen, fresh. This does not modify legacy `StorageSchema`.
- A required nullable content measurement is **to measure**, never implicitly zero/free/disabled. T238 must supply calibrated content before dependent economics run; online execution must reject unresolved required fees/timing rather than use `null` as zero. There are no new production numeric defaults.
- GDD §15 starting seeds are demonstrated in fixtures: owned opening 60M / 7 days / 6M fixed weekly; marketplace 18% / 7 days; D2C 20M / 7 days / 2M weekly / 2% / prepaid 2 days. Fee amounts remain versioned content fields, not engine category branches. Fixture site rent/capacity/coordinates and order packing/return costs are synthetic test values, not Beta calibration. The 12k/16k/12k worked example is not a shipping/marketing schedule.
- Content FK checks to regions/clusters/cohorts/SKUs, SKU/category/handling consistency, real large-pack classification, active technology, phase, current week, stock/picking capacity, cash reservations, settlement delay versus pinned content, and authorization require the composed content/state/engine context. A standalone command schema cannot authorize an opening.
- GT retains existing outlet-owned inventory, sell-in orders/receivables and attributed sell-out. Do not change those rows to company-owned shelves or replay new channel behaviour when the new slice is absent.

## Content schemas

### `ChannelKindSchema`
| Field | Type | Bounds | GDD section |
|---|---|---|---|
| value | enum | GT / OWNED_STORE / MARKETPLACE / D2C | §4.1, §4.4, §4.12 |

### `OnlineChannelKindSchema`
| Field | Type | Bounds | GDD section |
|---|---|---|---|
| value | enum | MARKETPLACE / D2C | §4.12 |

### `RetailSiteContentSchema`
| Field | Type | Bounds | GDD section |
|---|---|---|---|
| id | Id | unique in catalogue | §4.1, §10.2 |
| name | string | 1–120 characters | §4.1 |
| regionId, clusterId | existing IDs | composed content validates location FKs | §4.2, §10.2 |
| position | strict `{x,y}` | each integer 0–100,000 | §4.1, §15 map |
| shelfCapacityPacks, dailyServiceCapacityPacks | Qty | positive integer packs | §4.2, §10.2 |
| permittedHandling | handling[] | 1–4 unique entries | §4.6, §10.2; U04 |
| openingCostVnd | Money | capex, not inventory purchase or recurring expense | §4.4, §15 channels |
| weeklyRentVnd | Money | ≤ weeklyFixedCashCostVnd | §4.4, §10.2 |
| weeklyFixedCashCostVnd | Money | total fixed cost **including rent** | §15 channels |
| buildDays | literal | 7; activation next week | §15 channels |

### `ChannelOpeningRulesSchema`
| Field | Type | Bounds | GDD section |
|---|---|---|---|
| gt | strict object | startAvailable=true; receivableDays integer 7–14 | §4.4, §15 channels |
| ownedStore.requiredActiveStars | strict object | DMS=2, ERP=2, TMS=2; minimum active opening levels | §15 channels |
| ownedStore.existingCommitmentsSurviveDowngrade | literal | true | §15 channels |

### `OnlineFulfilmentContentSchema`
| Field | Type | Bounds | GDD section |
|---|---|---|---|
| packingPerOrderVnd | Money or null | to measure when null | §4.12; D17 |
| sellerShippingPerOrderVnd | Money or null | seller-paid freight, to measure | §4.12; D17 |
| returnHandlingPerOrderVnd | Money or null | to measure | §4.12; D17 |
| returnRateBps | Bps or null | to measure | §4.12; B13 |
| returnDelayDays | Delay or null | time back to warehouse, to measure | §4.12; D17/B13 |
| newCustomerMarketingPerOrderVnd | Money or null | to measure; new-customer acquisition only | §4.12; D18 |
| deliveryDays | integer or null | 1–3 when measured | §4.12 |

### `CodContentSchema`
| Field | Type | Bounds | GDD section |
|---|---|---|---|
| refusalBps | Bps or null | to measure | §4.12; D17 |
| settlementDaysAfterDelivery | Delay or null | clock starts at successful delivery, to measure | §4.12; D17 |

### `OnlineChannelContentSchema`
Strict discriminated union; only the fields of the chosen kind are allowed.
| Field | Type | Bounds | GDD section |
|---|---|---|---|
| kind | online kind | MARKETPLACE / D2C | §4.12 |
| requiredActiveStars | strict object | marketplace `{ERP:0}` (manual); D2C `{DMS:1,CRM:1}` | §4.12 |
| setupVnd | Money | marketplace literal 0; D2C seed 20M | §4.12, §15 |
| buildDays | literal | marketplace 0; D2C 7 | §4.12, §15 |
| weeklyFixedVnd | Money | marketplace also allows null (to measure); D2C seed 2M | §4.12, §15; B14 |
| platformFeeBps | Bps | marketplace only; seed 1,800 | §4.12, §15 |
| settlementDays | Delay | marketplace only; seed 7 | §4.12, §15 |
| paymentFeeBps | Bps | D2C only; seed 200 | §4.12, §15 |
| prepaidSettlementDays | Delay | D2C only; seed 2 | §4.12, §15 |
| cod | CodContent | D2C only | §4.12 |
| createsWebExposure | literal boolean | marketplace false; D2C true | §4.12, §7.5 |
| fulfilment | OnlineFulfilmentContent | required, including nullable measurements | §4.12 |

### `OnlineSkuEligibilitySchema`
| Field | Type | Bounds | GDD section |
|---|---|---|---|
| skuId, categoryId | existing IDs | SKU key unique in catalogue; FK consistency checked at composition | §4.6, §4.12 |
| handling | enum | ambient / chilled / frozen / fresh | §4.12, §15; U04 |
| packClass | enum | STANDARD / LARGE; LARGE = category's largest catalogue pack | §4.12; U05 |
| onlineAllowed | boolean | true requires ambient; false for C04/C06/C14/C15; C01/C02/C07–C13 require LARGE | §4.12; U05 |

### `OnlineReachSchema` (engine content, not public DTO)
| Field | Type | Bounds | GDD section |
|---|---|---|---|
| cohortId, categoryId | existing IDs | unique with occasion | §4.12 |
| occasion | enum | PLANNED / IMMEDIATE_USE | §4.12 |
| reachBps | Bps | IMMEDIATE_USE requires 0; region seeds 600/1,200 are content values | §4.12, §15 |

### `PublicChannelContentSchema`
| Field | Type | Bounds | GDD section |
|---|---|---|---|
| openingRules | ChannelOpeningRules | required | §4.12, §15 |
| retailSites | RetailSiteContent[] | 0–1,000; unique id | §4.1, §10.2 |
| onlineChannels | OnlineChannelContent[] | exactly 2, distinct kinds | §4.12 |
| onlineSkuEligibility | OnlineSkuEligibility[] | 0–100, unique SKU | §4.12; U02/U05 |

### `ChannelContentSchema`
| Field | Type | Bounds | GDD section |
|---|---|---|---|
| all public catalogue fields | PublicChannelContent fields | same constraints | §4.12, §15 |
| onlineReach | OnlineReach[] | 0–10,000; unique cohort/category/occasion | §4.12 |

## State and inventory schemas

### `RetailSiteStateSchema`
| Field | Type | Bounds | GDD section |
|---|---|---|---|
| siteId, companyId | existing IDs | one active signature per site in match | §4.1, §10.2 |
| status | enum | BUILDING / OPEN / CLOSED | §10.2 |
| signedWeek | Week | stored commitment week | §4.3 |
| activationWeek | ActivationWeek | exactly signedWeek + 1 | §15 channels |
| closedWeek | Week or null | non-null iff CLOSED; ≥ signedWeek | §10.2 |
| openingCostVnd, weeklyRentVnd, weeklyFixedCashCostVnd | Money | signed values survive later catalogue/downgrade changes; rent ≤ fixed total | §4.4, §15 |

### `OnlineChannelStateSchema`
| Field | Type | Bounds | GDD section |
|---|---|---|---|
| companyId | CompanyId | owner | §10.2 |
| kind | OnlineChannelKind | MARKETPLACE / D2C | §4.12 |
| status | enum | BUILDING / OPEN / CLOSED; marketplace cannot BUILDING | §4.12 |
| openedWeek | Week | previously signed opening | §4.12 |
| activationWeek | ActivationWeek | marketplace openedWeek; D2C openedWeek + 1 | §4.12, §15 |
| closedWeek | Week or null | non-null iff CLOSED; ≥ openedWeek | §4.12 |

### `OwnedShelfLocationSchema`
| Field | Type | Bounds | GDD section |
|---|---|---|---|
| kind | literal | OWNED_SHELF, distinct from existing GT SHELF | §4.4 |
| companyId, siteId | existing IDs | company owns the location and signs the site | §4.4, §10.2 |

### `OwnedShelfLotSchema`
| Field | Type | Bounds | GDD section |
|---|---|---|---|
| id, skuId | existing lot/SKU IDs | unique lot in company slice | §4.4, §10.2 |
| owner | strict object | `{kind:'COMPANY',companyId}`; company matches location | §4.4 |
| location | OwnedShelfLocation | signed company site required in company slice | §4.4 |
| supplierCompanyId | literal | null; no GT supplier-attribution revenue | §4.4 |
| qty | Qty | integer packs; zero requires zero remainder | §4.4 |
| unitCostVnd, costRemainderVnd | Money | BigInt check: qty × unit cost + remainder ≤ MAX_SAFE_INTEGER | §4.4 |
| receivedDay, expiryDay | Day | expiry ≥ receipt | §4.4 |

### `ChannelMixSchema`
| Field | Type | Bounds | GDD section |
|---|---|---|---|
| skuId | SkuId | unique SKU policy | §4.3, §10.4 |
| gtBps, ownedStoreBps, marketplaceBps, d2cBps | Bps | sum exactly 10,000 | §4.3, §4.12, §15 split presets |

### `OnlinePriceSchema`
| Field | Type | Bounds | GDD section |
|---|---|---|---|
| skuId | SkuId | price policy key together with kind | §4.12 |
| kind | OnlineChannelKind | MARKETPLACE / D2C | §4.12 |
| priceVnd | Money | ≤ 1,000,000,000,000, matching existing command cap | §4.12, §10.4 |

### `OnlineOrderLineSchema`
| Field | Type | Bounds | GDD section |
|---|---|---|---|
| skuId | SkuId | unique in basket | §4.12 |
| qty | Qty | positive; whole packs | §4.12 |
| unitPriceVnd | Money | qty × price must fit safe integer | §4.4, §4.12 |

### `OnlineLotAllocationSchema`
| Field | Type | Bounds | GDD section |
|---|---|---|---|
| lotId, skuId | existing IDs | original warehouse lot; unique lot per order | §4.4, §4.12 |
| qty | Qty | positive; sum per SKU exactly shipped basket quantity | §4.12 |

### `OnlineOrderFeesSchema`
| Field | Type | Bounds | GDD section |
|---|---|---|---|
| platformVnd, paymentVnd | Money | mutually channel-specific: D2C platform=0, marketplace payment=0 | §4.12 |
| packingVnd, sellerShippingVnd, returnHandlingVnd, marketingVnd | Money | incurred costs; shipping may exceed basket value | §4.12 |
| sum of all fields | safe VND | BigInt overflow check; ≤ MAX_SAFE_INTEGER | §4.4 |

### `OnlineSettlementSchema`
| Field | Type | Bounds | GDD section |
|---|---|---|---|
| dueDay | Day | ≥ deliveredDay in order | §4.12 |
| amountVnd | Money | historical collection amount ≤ order gross; not revenue | §4.4, §4.12 |
| outstandingVnd | Money | ≤ amountVnd; full return requires 0 | §4.4, §4.12 |

### `OwnerOnlineOrderSchema`
| Field | Type | Bounds | GDD section |
|---|---|---|---|
| id, companyId | existing IDs | own order only | §10.2–§10.3 |
| kind | OnlineChannelKind | MARKETPLACE / D2C | §4.12 |
| payment | enum | marketplace PLATFORM; D2C PREPAID / COD | §4.12 |
| status | enum | PLACED / IN_TRANSIT / DELIVERED / REFUSED / RETURNED / CANCELLED | §4.12 |
| lines | OnlineOrderLine[] | 1–100; unique SKU; sum qty × price = gross | §4.12 |
| allocations | OnlineLotAllocation[] | 0–1,000; only dispatched orders; exact per-SKU quantity and no extra SKUs | §4.4, §4.12 |
| placedDay | Day | required | §4.12 |
| dispatchedDay | Day or null | present iff IN_TRANSIT/DELIVERED/REFUSED/RETURNED; ≥ placement | §4.12 |
| deliveredDay | Day or null | present iff DELIVERED/RETURNED; ≥ dispatch | §4.12 |
| refusedDay | Day or null | present iff REFUSED; ≥ dispatch | §4.12 |
| returnedDay | Day or null | required for RETURNED; optional for REFUSED while stock travels back; ≥ delivery/refusal | §4.12 |
| grossVnd | Money | exact basket total, overflow rejected | §4.4, §4.12 |
| recognizedRevenueVnd | Money | gross iff DELIVERED; otherwise 0 (full returns reverse prior revenue) | §4.4, §4.12 |
| fees | OnlineOrderFees | required; expenses separate from gross revenue | §4.12 |
| settlement | OnlineSettlement or null | present iff DELIVERED/RETURNED; refusal never earns collection | §4.12 |

### `OnlineOrderSchema` (engine only)
| Field | Type | Bounds | GDD section |
|---|---|---|---|
| all owner order fields | OwnerOnlineOrder fields | same constraints | §4.12 |
| cohortId | Id | internal demand cohort, never in owner DTO | §4.2, §4.12 |
| demandOriginId | Id | internal reference to shared-wallet purchase occasion | §4.2, §10.2 |

### `OwnerChannelStateSchema`
| Field | Type | Bounds | GDD section |
|---|---|---|---|
| companyId | CompanyId | authenticated owner selected by server | §10.3 |
| retailSites | RetailSiteState[] | 0–1,000, unique siteId; each companyId matches owner | §10.2 |
| onlineChannels | OnlineChannelState[] | 0–2, unique kind; each companyId matches owner | §4.12 |
| ownedShelfLots | OwnedShelfLot[] | 0–10,000, unique lotId; own signed site required | §4.4 |
| channelMix | ChannelMix[] | 0–100, unique SKU | §4.3, §4.12 |
| onlinePrices | OnlinePrice[] | 0–200, unique kind/SKU | §4.12 |
| onlineOrders | OwnerOnlineOrder[] | 0–10,000, unique orderId; owner matches and channel previously opened (may now be closed) | §4.12, §10.3 |

### `CompanyChannelStateSchema`
| Field | Type | Bounds | GDD section |
|---|---|---|---|
| all owner state fields except onlineOrders | OwnerChannelState fields | same constraints | §10.2 |
| onlineOrders | OnlineOrder[] | 0–10,000; same ownership/key/channel constraints, with engine-only demand IDs | §4.12, §10.2 |

### `MatchChannelStateSchema`
| Field | Type | Bounds | GDD section |
|---|---|---|---|
| companies | CompanyChannelState[] | 0–8, unique companyId; no site with non-CLOSED signatures in two companies | §4.1, §10.2 |

Match membership and globally unique inventory/order IDs must also be checked against the composed match. Server builds owner DTOs explicitly: select only the authenticated company and remove `cohortId`/`demandOriginId` from orders. Public catalogue must omit `onlineReach`. Parsing private state as a public DTO fails; it does not strip secrets. There are no seeds, future random draws, hidden pools, rival holdings, or rival orders in the DTO shapes.

## Command schemas

Commands never accept actor IDs, capex quotes, arbitrary activation dates, authoritative fee amounts or settlements. Authority comes from the authenticated draft and pinned content.

### `OpenRetailSiteCommandSchema`
| Field | Type | Bounds | GDD section |
|---|---|---|---|
| type | literal | OPEN_RETAIL_SITE | §10.4 |
| siteId | Id | server checks site availability and active DMS2/ERP2/TMS2 | §15 channels |
| maxWeeklyRentVnd | Money | ≤ 1T; reject if signed quote exceeds user's rent ceiling | §10.4 |

### `CloseRetailSiteCommandSchema`
| Field | Type | Bounds | GDD section |
|---|---|---|---|
| type | literal | CLOSE_RETAIL_SITE | §10.4 |
| siteId | Id | server checks ownership; stock/debt not erased | §4.4, §10.4 |

### `SetChannelMixCommandSchema`
| Field | Type | Bounds | GDD section |
|---|---|---|---|
| type | literal | SET_CHANNEL_MIX | §10.4 |
| skuId, gtBps, ownedStoreBps, marketplaceBps, d2cBps | ChannelMix fields | same bounds and exact sum | §4.3, §4.12 |

### `OpenOnlineChannelCommandSchema`
| Field | Type | Bounds | GDD section |
|---|---|---|---|
| type | literal | OPEN_ONLINE_CHANNEL | §10.4 |
| kind | OnlineChannelKind | opening gates checked at final lock | §4.12 |

### `CloseOnlineChannelCommandSchema`
| Field | Type | Bounds | GDD section |
|---|---|---|---|
| type | literal | CLOSE_ONLINE_CHANNEL | §10.4 |
| kind | OnlineChannelKind | stop new orders, retain prior obligations | §4.12, §10.4 |

### `SetOnlinePriceCommandSchema`
| Field | Type | Bounds | GDD section |
|---|---|---|---|
| type | literal | SET_ONLINE_PRICE | §10.4 |
| skuId, kind, priceVnd | OnlinePrice fields | same bounds; DMS pricing authority checked by validator | §4.12 |

`ChannelCommandSchemas` is a readonly six-element tuple of these strict zod objects, each with a literal `type`; T206 can spread it into `z.discriminatedUnion('type', ...)`. It intentionally extends the illustrative two-way `SET_CHANNEL_MIX` to an explicit four-way mix so neither fulfilment nor stock is allocated twice. No legacy command shape is changed here.

## Accounting and deterministic edge rules for coordinator review

- **U04:** owned shelves use a separate `OWNED_SHELF` company-owned location; GT `SHELF` stays outlet-owned; four handling capabilities are explicit, not inferred from category names in engine code.
- **U05:** C04 is offline-only; LARGE marks only the largest catalogue pack of each industry; C01/C02/C07–C13 need LARGE, and C06/C14/C15 plus all non-ambient handling remain online-disabled.
- **Timing:** signed store and D2C projects activate next week; marketplace activates in the opening week; pending week 53 commitments never extend the match.
- **Downgrade/O02:** no active-star field is stored as a continuing site/channel existence prerequisite; signed sites, open channels, inventory, orders, fees and debt survive removing technology. Only new openings require current active stars.
- **Rent/D11:** weekly fixed cash cost includes rent; charge rent once and only the remaining fixed total as other fixed costs, not total plus rent. Region-specific rents remain catalogue data to measure.
- **D17/B13:** no invented COD refusal, COD delay, packing/freight/return charges, return delay or D2C acquisition cost; null means unresolved measurement and must block dependent execution. COD settlement starts at successful delivery.
- **B14:** marketplace recurring fee is unresolved/null, not silently free; setup is explicitly zero. Platform fee increases require new versioned content/event data, not mutable historical orders.
- **Returns/O04–O05:** this contract represents full-order returns only; retain original lot allocations, return to the original company's warehouse only at `returnedDay`, clear outstanding receivable and reverse recognized revenue exactly once; the ledger records any cash refund separately. REFUSED may be waiting for return transit, but never records revenue or a settlement.
- **Revenue/M02:** owned-shelf transfers retain lot value with no revenue/COGS; owned retail sale records retail revenue and COGS; GT records wholesale revenue/COGS only on accepted sell-in and never again on consumer sell-out. Online successful delivery records gross retail revenue once, with fees separately expensed; settlement only converts receivable to cash and never creates revenue. These posting rules need engine/ledger tests, not just schema parsing.
- **Shared demand/O01:** `demandOriginId` links online fulfilment to the same purchase occasion/wallet as GT/owned retail. Consumption uniqueness, shared picking capacity, stock reservations, one reallocation pass and sell-out attribution remain engine invariants; this schema does not manufacture separate online demand or expose cohort reach to players.
- **Privacy:** D2C repeat-customer history/marketplace ratings are not invented in this freeze; the order DTO exposes only own operational/economic fields and no demand cohort IDs. A future history DTO must respect the marketplace/D2C visibility difference.
- U08–U20 are risk/shop/effect edge bundles outside T203; no decision overrides are made for those owners. `decisions.md` remains coordinator-owned; the U04/U05 interpretations above are recorded here as the task requests.

## Export wiring requested from T206

All exported schemas in this document, plus `ChannelCommandSchemas`, live only in the new module. Exported inferred types: `ChannelKind`, `OnlineChannelKind`, `ChannelContent`, `PublicChannelContent`, `RetailSiteContent`, `OnlineChannelContent`, `RetailSiteState`, `OnlineChannelState`, `OwnedShelfLot`, `OnlineOrder`, `OwnerOnlineOrder`, `CompanyChannelState`, `MatchChannelState`, `OwnerChannelState`, `ChannelCommand`.

T201/T206 should opt in the new content and state slices only for Beta, compose the new location/lot alternative without altering legacy GT validation, wire the two public DTOs separately from private state, add needed capex/fee/refund ledger accounts under coordinator approval, and supply cross-package fixtures/consumer checks. Ledger postings, stock moves, channel reopening policy/archival beyond collection caps, and actual runtime openings are not implemented by this contracts-only task.
