# Beta technology catalog — source draft

## Scope, units, and identifiers

| Item | Draft rule / count | Source |
|---|---|---|
| Coverage | 20 families × 3 paid stars = 60 family/star configurations; 8 vendors; 76 vendor × family products; 228 product/star configurations (derived arithmetic); 28 vendor synergy milestones | GDD §5.2 L444–469; §6.3–6.4 L536–606 |
| Money | Integer VND. GDD table unit M means 1,000,000 VND; conversions below are arithmetic, not new balance values | §5.2 L444–467; §15 `families.*.base_price_vnd`, `weekly_fee_vnd`, L1632–1968 |
| Star-vector notation | Every three-value cell is explicitly ordered 1★ / 2★ / 3★. Thus each family row specifies all three stars, not a range | §5.2 L446–467; §15 `families`, L1632–1968 |
| Percentages | Relative reductions unless marked percentage points (pp). 100 bps = 1%; +100 bps to a probability = +1 pp | §5.2 L451–467; §6.3 L540–578; §15 effect keys |
| Family identifiers | Preserve the source YAML keys, including spaces, slashes, and capitalization. Machine-safe family IDs: `to measure` (contract-owner decision); no invented IDs in this draft | §15 `families`, L1632–1968 |
| Vendor identifiers | Source YAML keys: `viettel`, `vnpt`, `fpt`, `cmc`, `misa`, `vin`, `bkav`, `vng`; these are source identifiers, not proposed new IDs | §15 `vendors`, L1331–1524 |
| Product identifiers | Source defines a product as vendor × family, but does not enumerate `product_id` strings. Product IDs/display names beyond the family and vendor: `to measure`; any future concatenated IDs are provisional until contracts approve them | §5.5 L484–500; §6.4 L580–606 |
| Contract boundary | Current `ContentSchema` has no technology, vendor, or shop fields. GDD YAML paths below are source references, not claims that these fields already exist in the runtime contract | `packages/contracts/src/content.ts` L110–130 |
| Scope exclusions | Tier 5 has no Beta offers. EAM/CMMS, IoT, MES, POS, OMS, CDP, and standalone AI Agent are LATER | §5.2 L469 |

## Purchase prices and recurring fees — all 20 families × 3 stars

`P` is the original 1★ base price. Buying the same product again upgrades it directly: target-star purchase prices are P / 2P / 3P; cumulative purchase spend is P / 3P / 6P. Upgrade and cumulative columns are **derived arithmetic**, excluding rerolls and recurring fees. Base prices and fees are direct source values. All enabled vendors use the same family base price, fee, and effects.

Sources: §5.2 L444–467; §5.5 L484–496; §6.4 L582; §15 `technology.upgrade_price_multiplier_by_target_star`, L1563–1568; `families.<family>.base_price_vnd` and `weekly_fee_vnd` at the row-specific lines below.

| Family | Type | Tier | Base P (VND) | Purchase to reach 1★ / 2★ / 3★ (VND; derived) | Cumulative purchases to 1★ / 2★ / 3★ (VND; derived) | Weekly fee at 1★ / 2★ / 3★ (VND) | GDD §5.2 / §15 lines |
|---|---|---:|---:|---|---|---|---|
| DMS | Active | 1 | 15,000,000 | 15,000,000 / 30,000,000 / 45,000,000 | 15,000,000 / 45,000,000 / 90,000,000 | 400,000 / 800,000 / 1,600,000 | L448 / L1633–1661 |
| ERP | Active | 2 | 25,000,000 | 25,000,000 / 50,000,000 / 75,000,000 | 25,000,000 / 75,000,000 / 150,000,000 | 600,000 / 1,200,000 / 2,400,000 | L449 / L1662–1690 |
| HRMS | Active | 1 | 15,000,000 | 15,000,000 / 30,000,000 / 45,000,000 | 15,000,000 / 45,000,000 / 90,000,000 | 400,000 / 800,000 / 1,600,000 | L450 / L1691–1719 |
| WMS | Passive | 2 | 20,000,000 | 20,000,000 / 40,000,000 / 60,000,000 | 20,000,000 / 60,000,000 / 120,000,000 | 500,000 / 1,000,000 / 2,000,000 | L451 / L1720–1737 |
| TMS | Passive | 2 | 20,000,000 | 20,000,000 / 40,000,000 / 60,000,000 | 20,000,000 / 60,000,000 / 120,000,000 | 500,000 / 1,000,000 / 2,000,000 | L452 / L1738–1751 |
| CRM | Passive | 1 | 15,000,000 | 15,000,000 / 30,000,000 / 45,000,000 | 15,000,000 / 45,000,000 / 90,000,000 | 300,000 / 600,000 / 1,200,000 | L453 / L1752–1765 |
| Camera AI | Passive | 2 | 20,000,000 | 20,000,000 / 40,000,000 / 60,000,000 | 20,000,000 / 60,000,000 / 120,000,000 | 300,000 / 600,000 / 1,200,000 | L454 / L1766–1779 |
| SCM | Passive | 3 | 35,000,000 | 35,000,000 / 70,000,000 / 105,000,000 | 35,000,000 / 105,000,000 / 210,000,000 | 700,000 / 1,400,000 / 2,800,000 | L455 / L1780–1793 |
| DWH | Passive | 3 | 40,000,000 | 40,000,000 / 80,000,000 / 120,000,000 | 40,000,000 / 120,000,000 / 240,000,000 | 700,000 / 1,400,000 / 2,800,000 | L456 / L1794–1807 |
| BI | Passive | 2 | 25,000,000 | 25,000,000 / 50,000,000 / 75,000,000 | 25,000,000 / 75,000,000 / 150,000,000 | 500,000 / 1,000,000 / 2,000,000 | L457 / L1808–1822 |
| AI Forecast | Passive | 4 | 60,000,000 | 60,000,000 / 120,000,000 / 180,000,000 | 60,000,000 / 180,000,000 / 360,000,000 | 1,000,000 / 2,000,000 / 4,000,000 | L458 / L1823–1840 |
| RPA | Passive | 3 | 35,000,000 | 35,000,000 / 70,000,000 / 105,000,000 | 35,000,000 / 105,000,000 / 210,000,000 | 600,000 / 1,200,000 / 2,400,000 | L459 / L1841–1854 |
| Cloud | Passive | 2 | 25,000,000 | 25,000,000 / 50,000,000 / 75,000,000 | 25,000,000 / 75,000,000 / 150,000,000 | 500,000 / 1,000,000 / 2,000,000 | L460 / L1855–1868 |
| iPaaS | Passive | 3 | 35,000,000 | 35,000,000 / 70,000,000 / 105,000,000 | 35,000,000 / 105,000,000 / 210,000,000 | 600,000 / 1,200,000 / 2,400,000 | L461 / L1869–1884 |
| Anti-DDoS | Passive | 1 | 10,000,000 | 10,000,000 / 20,000,000 / 30,000,000 | 10,000,000 / 30,000,000 / 60,000,000 | 150,000 / 300,000 / 600,000 | L462 / L1885–1898 |
| WAF | Passive | 1 | 10,000,000 | 10,000,000 / 20,000,000 / 30,000,000 | 10,000,000 / 30,000,000 / 60,000,000 | 150,000 / 300,000 / 600,000 | L463 / L1899–1912 |
| EDR | Passive | 2 | 20,000,000 | 20,000,000 / 40,000,000 / 60,000,000 | 20,000,000 / 60,000,000 / 120,000,000 | 200,000 / 400,000 / 800,000 | L464 / L1913–1926 |
| Backup/DR | Passive | 2 | 20,000,000 | 20,000,000 / 40,000,000 / 60,000,000 | 20,000,000 / 60,000,000 / 120,000,000 | 200,000 / 400,000 / 800,000 | L465 / L1927–1940 |
| NGFW | Passive | 2 | 20,000,000 | 20,000,000 / 40,000,000 / 60,000,000 | 20,000,000 / 60,000,000 / 120,000,000 | 200,000 / 400,000 / 800,000 | L466 / L1941–1954 |
| SOC/SIEM | Passive | 3 | 35,000,000 | 35,000,000 / 70,000,000 / 105,000,000 | 35,000,000 / 105,000,000 / 210,000,000 | 400,000 / 800,000 / 1,600,000 | L467 / L1955–1968 |

## Effect parameters — all stars

Active-feature cells list **new permissions at that star**; higher stars retain lower-star permissions. Active entries are feature unlocks, not invented efficiency multipliers. Source feature tokens are in §15 `families.<family>.features_by_star`; numerical business-policy limits behind those permissions are `to measure` in this catalog, not inferred from their names.

| Family | 1★ effect / added permissions | 2★ effect / added permissions | 3★ effect / added permissions | Scope / conditions / source YAML key | Source |
|---|---|---|---|---|---|
| DMS | SKU pricing; region expansion; sales assignment; discount | Regional pricing; promotion; segmentation; marketing; credit policy | Segment pricing; competitor rule; exclusivity; auto-pricing; auto-expansion | `features_by_star`; free 0★ token `dms.basic` remains distinct from vendor technology | §5.2 L448; §15 L1633–1661 |
| ERP | Multiple suppliers; credit; loan; cost view | Long contracts; budget; asset buying; source mix; margin view | Auto purchase orders; investment plan; refinance; cash floor; auto-budget | `features_by_star`; free 0★ token `erp.manual` | §5.2 L449; §15 L1662–1690 |
| HRMS | Role hiring; wage; transfer; productivity view | Expert; KPI; training; manager; retention | Executive; auto-hiring; budget; auto-allocation; delegation | `features_by_star`; free 0★ token `hrms.manual` | §5.2 L450; §15 L1691–1719 |
| WMS | Process loss −15%; pick capacity +5% | Process loss −35%; pick capacity +12% | Process loss −65%; pick capacity +25% | `effects_by_star.process_loss_reduction_bps`, `pick_capacity_bonus_bps` | §5.2 L451; §15 L1720–1737 |
| TMS | Variable freight cost −8% | Variable freight cost −20% | Variable freight cost −35% | `transport_cost_reduction_bps`; not a blanket reduction of all logistics costs | §5.2 L452; §15 L1738–1751 |
| CRM | Retention +2 pp | Retention +5 pp | Retention +10 pp | `retention_bonus_bps`; retention cap below | §5.2 L453; §15 L1752–1765 |
| Camera AI | Theft loss −20% | Theft loss −45% | Theft loss −80% | `theft_loss_reduction_bps` | §5.2 L454; §15 L1766–1779 |
| SCM | Supplier lateness risk −10% | Supplier lateness risk −25% | Supplier lateness risk −50% | `supplier_delay_risk_reduction_bps`; relative reduction; earliest ETA cannot precede lead time; does not create goods or ERP permissions | §5.2 L455, L469; §15 L1780–1793 |
| DWH | 4 weeks of cross-app history | 12 weeks of cross-app history | 52 weeks of cross-app history | `cross_app_history_weeks`; feeds analysis; unequipping narrows advanced queries, never deletes the ledger | §5.2 L456, L469; §15 L1794–1807 |
| BI | Consolidated dashboard; diagnosis level 1 | Automatic bottleneck warnings; diagnosis level 2 | Deeper automatic cause analysis; diagnosis level 3 | `diagnosis_level`; only currently available data; higher stars add information in existing apps, not new app screens | §5.2 L457, L469; §15 L1808–1822 |
| AI Forecast | Forecast error −10% | Forecast error −30% | Forecast error −60% | `forecast_error_reduction_bps`; `requires.equipped_families: [DWH]`, `requires.min_history_weeks: 4`; observed information and simulated error only, never future RNG | §5.2 L458, L469; §15 L1823–1840 |
| RPA | Admin workload −10% | Admin workload −25% | Admin workload −50% | `admin_workload_reduction_bps`; no direct reduction to wages already owed | §5.2 L459; §15 L1841–1854 |
| Cloud | Eligible infrastructure cost −5% | Eligible infrastructure cost −12% | Eligible infrastructure cost −25% | `infra_cost_reduction_bps`; equipping does not directly grant an IT slot | §5.2 L460; §15 L1855–1868 |
| iPaaS | Data-sync latency −10% | Data-sync latency −30% | Data-sync latency −60% | `sync_latency_reduction_bps`; latency floor 0; `requires.min_active_apps: 2`; prose says at least 2 active vendor apps | §5.2 L461; §15 L1869–1884 |
| Anti-DDoS | DDoS impact −40% | DDoS impact −70% | DDoS impact −95% | `ddos_impact_reduction_bps`; impact, not prevention probability | §5.2 L462; §15 L1885–1898 |
| WAF | Web-incident risk −35% | Web-incident risk −60% | Web-incident risk −90% | `web_incident_risk_reduction_bps` | §5.2 L463; §15 L1899–1912 |
| EDR | Malware risk −30% | Malware risk −55% | Malware risk −85% | `malware_risk_reduction_bps` | §5.2 L464; §15 L1913–1926 |
| Backup/DR | Data loss −30% | Data loss −60% | Data loss −90% | `data_loss_reduction_bps`; includes ordinary non-cyber data incidents | §5.2 L465; §15 L1927–1940 |
| NGFW | Network-incident risk −20% | Network-incident risk −45% | Network-incident risk −75% | `network_risk_reduction_bps` | §5.2 L466; §15 L1941–1954 |
| SOC/SIEM | Detection/handling time −20% | Detection/handling time −40% | Detection/handling time −70% | YAML key is `cyber_recovery_time_reduction_bps`; detection/handling versus recovery wording needs reconciliation, not a second invented modifier | §5.2 L467; §15 L1955–1968 |

### Shared source caps

These are GDD seed values, not current `ContentSchema` fields. Probability ceilings are distinct from relative reduction caps. The supplied catalog excerpts do not define a complete global composition/rounding algorithm; do not infer one from this table.

| Source key under §15 `effects` | Value (bps) | Plain English | Source |
|---|---:|---|---|
| `reduction_cost_cap_bps` | 4,500 | Cost-reduction cap 45% | L1322–1323 |
| `process_loss_cap_bps` | 7,500 | Process-loss reduction cap 75% | L1324 |
| `theft_loss_cap_bps` | 8,500 | Theft-loss reduction cap 85% | L1325 |
| `capacity_bonus_cap_bps` | 6,000 | Capacity-bonus cap 60% | L1326 |
| `retention_max_bps` | 9,500 | Retention probability ceiling 95% | L1327; §6.3 L578 |
| `cyber_prevention_cap_bps` | 9,500 | Cyber-prevention reduction cap 95% | L1328 |
| `cyber_impact_cap_bps` | 9,700 | Total cyber-impact reduction cap 97% versus no defense | L1329; §6.3 L577 |
| `recovery_time_cap_bps` | 8,500 | Recovery-time reduction cap 85% | L1330 |
| No corresponding key in this YAML block | 8,500 | Outlet-acquisition probability ceiling 85%, specified in prose | §6.3 L572 |

## All 8 vendors and 28 synergy milestones

Each milestone is the **total effect at that count**, not added to earlier milestones. Counts refer to equipped, applicable vendor family products, not star levels; one family can equip only one product. A non-applicable passive still uses an IT slot if equipped but supplies no stack. Base family effects and prices do not vary by vendor.

Sources: §5.5 L498; §5.6 L505; §6.3 L538–578; §6.4 L582. YAML paths: `vendors.<vendor>.tiers[]` and each named effect key, §15 L1331–1524.

| Vendor key / display name | Equipped family count | Total synergy effect | Source §6.3 / §15 |
|---|---:|---|---|
| `viettel` / Viettel | 3 | IT fees −5% (`it_fee_reduction_bps: 500`) | L540 / L1352–1354 |
| `viettel` / Viettel | 5 | IT fees −10%; variable admin cost −3% | L541 / L1355–1357 |
| `viettel` / Viettel | 7 | IT fees −15%; variable admin cost −5% | L542 / L1358–1360 |
| `viettel` / Viettel | 9 | IT fees −20%; variable admin cost −8% | L543 / L1361–1363 |
| `vnpt` / VNPT | 2 | Outlet-acquisition probability +3 pp | L544 / L1381–1383 |
| `vnpt` / VNPT | 4 | Outlet-acquisition probability +6 pp | L545 / L1384–1385 |
| `vnpt` / VNPT | 6 | Outlet-acquisition probability +9 pp; sales capacity +5% | L546 / L1386–1388 |
| `vnpt` / VNPT | 8 | Outlet-acquisition probability +12 pp; sales capacity +10% | L547 / L1389–1391 |
| `fpt` / FPT | 2 | Forecast residual error −5% | L548 / L1409–1411 |
| `fpt` / FPT | 4 | Forecast residual error −10%; admin workload −5% | L549 / L1412–1414 |
| `fpt` / FPT | 6 | Forecast residual error −20%; admin workload −10% | L550 / L1415–1417 |
| `fpt` / FPT | 8 | Forecast residual error −30%; admin workload −15% | L551 / L1418–1420 |
| `cmc` / CMC | 2 | Digital infrastructure cost −10% | L552 / L1434–1436 |
| `cmc` / CMC | 3 | Digital infrastructure cost −15%; infrastructure recovery time −15% | L553 / L1437–1439 |
| `cmc` / CMC | 5 | Digital infrastructure cost −20%; infrastructure recovery time −30% | L554 / L1440–1442 |
| `misa` / MISA | 2 | Variable admin cost −5% | L555 / L1453–1455 |
| `misa` / MISA | 3 | Variable admin cost −10%; controllable receivable-collection delay −5% | L556 / L1456–1458 |
| `misa` / MISA | 4 | Variable admin cost −15%; controllable receivable-collection delay −10% | L557 / L1459–1461 |
| `vin` / Vin (Vingroup) | 2 | Facility-expansion cost −5% | L558 / L1474–1476 |
| `vin` / Vin (Vingroup) | 4 | Facility-expansion cost −10%; warehouse pick capacity +5% | L559 / L1477–1479 |
| `vin` / Vin (Vingroup) | 6 | Facility-expansion cost −15%; warehouse pick capacity +10% | L560 / L1480–1482 |
| `bkav` / Bkav | 2 | Eligible residual cyber loss −10% | L561 / L1493–1495 |
| `bkav` / Bkav | 3 | Eligible residual cyber loss −20% | L562 / L1496–1497 |
| `bkav` / Bkav | 4 | Eligible residual cyber loss −30%; cyber recovery time −15% | L563 / L1498–1500 |
| `bkav` / Bkav | 5 | Eligible residual cyber loss −40%; cyber recovery time −25% | L564 / L1501–1503 |
| `vng` / VNG | 2 | Retention +2 pp | L565 / L1515–1517 |
| `vng` / VNG | 3 | Retention +4 pp; marketing efficiency +5% | L566 / L1518–1520 |
| `vng` / VNG | 5 | Retention +7 pp; marketing efficiency +10% | L567 / L1521–1523 |

### Vendor applicability and exclusions

| Vendor | Eligible effect / restrictions | YAML effect keys | Source |
|---|---|---|---|
| Viettel | Recurring eligible licenses/IT services only; not acquisition prices, wages, taxes, or interest. Admin-variable bucket excludes fixed wages and fees already in another bucket | `it_fee_reduction_bps`, `admin_cost_reduction_bps` | §6.3 L571; §15 L1352–1363 |
| VNPT | Applies to conversion of prospective outlets; ceiling 85%. Still requires capital, sales capacity, and demand; existing capacity caps apply | `outlet_acquisition_bonus_bps`, `sales_capacity_bonus_bps` | §6.3 L572; §15 L1381–1391 |
| FPT | Forecast reduction applies to residual error of an active Forecast module, with DWH and 4 weeks of data; stack alone does not make forecasting useful. Admin workload, not wages, falls | `forecast_error_reduction_bps`, `admin_workload_reduction_bps` | §6.3 L573; §15 L1409–1420 |
| CMC | Operating digital-infrastructure bucket excludes recurring software already discounted as IT fees. Cost effect stays disabled until buckets are separated. Recovery concerns ordinary service/sync/data incidents; conditional and disclosed if that model is absent, never increases cyber hazard | `infra_cost_reduction_bps`, `infra_recovery_time_reduction_bps` | §6.3 L574; §15 L1434–1442 |
| MISA | Same eligible admin-variable bucket as Viettel; multiplicative combination and cap. Collection reduces controllable administrative delay only, not contractual minimum terms or customer debt. Daily substep or fractional carry avoids rounding 5% into a fixed day; cash sales get no collection effect | `admin_cost_reduction_bps`, `receivable_collection_time_reduction_bps` | §6.3 L575; §15 L1453–1461 |
| Vin | Company-paid warehouse/outlet expansion investment only; not inventory purchase, outside-game property, resale, or refunds. Pick bonus requires a warehouse. Expansion pricing uses final valid equipment at lock; no liquidation discount or buy/refund exploit | `facility_expansion_cost_reduction_bps`, `pick_capacity_bonus_bps` | §6.3 L576; §15 L1474–1482 |
| Bkav | Residual-loss reduction requires an active, correctly scoped counter; does not change prevention probability. Recovery reduces actual duration where supported; recompute damage once without double-counting downtime. Multiplicative reductions; total impact reduction capped at 97% versus no defense | `residual_cyber_loss_reduction_bps`, `cyber_recovery_time_reduction_bps` | §6.3 L577; §15 L1493–1503 |
| VNG | Retention applies to eligible repeat customers, capped at 95%. Marketing effect means prospects per budget unit, bounded by market demand; not a revenue multiplier. No repeat customers/spend means the corresponding bonus has no effect | `retention_bonus_bps`, `marketing_efficiency_bonus_bps` | §6.3 L578; §15 L1515–1523 |

### Complete Beta product matrix

`Yes` = one fictional vendor × family product. `—` = no product, not a missing measurement. All enabled cells inherit the family economics and all three star effects above. Products are gameplay fiction, not claims about real vendor portfolios.

| Family | Viettel | VNPT | FPT | CMC | MISA | Vin (Vingroup) | Bkav | VNG | Products (derived) | Source §6.4 |
|---|---|---|---|---|---|---|---|---|---:|---|
| DMS | Yes | Yes | Yes | — | Yes | Yes | — | Yes | 6 | L586 |
| ERP | Yes | — | Yes | — | Yes | Yes | — | — | 4 | L587 |
| HRMS | Yes | Yes | Yes | — | Yes | — | — | — | 4 | L588 |
| WMS | Yes | Yes | Yes | — | — | Yes | — | — | 4 | L589 |
| TMS | Yes | Yes | — | — | — | Yes | — | — | 3 | L590 |
| CRM | — | Yes | Yes | — | Yes | — | — | Yes | 4 | L591 |
| Camera AI | Yes | Yes | — | — | — | Yes | — | — | 3 | L592 |
| SCM | Yes | Yes | Yes | — | — | Yes | — | — | 4 | L593 |
| DWH | Yes | Yes | Yes | Yes | — | — | — | Yes | 5 | L594 |
| BI | — | Yes | Yes | Yes | Yes | — | — | Yes | 5 | L595 |
| AI Forecast | — | Yes | Yes | — | — | — | — | Yes | 3 | L596 |
| RPA | Yes | — | Yes | — | Yes | — | — | — | 3 | L597 |
| Cloud | Yes | Yes | Yes | Yes | — | Yes | — | Yes | 6 | L598 |
| iPaaS | Yes | Yes | Yes | Yes | — | — | — | Yes | 5 | L599 |
| Anti-DDoS | Yes | — | — | Yes | — | — | Yes | — | 3 | L600 |
| WAF | Yes | — | — | Yes | — | — | Yes | — | 3 | L601 |
| EDR | Yes | — | — | — | — | — | Yes | — | 2 | L602 |
| Backup/DR | Yes | — | — | Yes | — | — | Yes | — | 3 | L603 |
| NGFW | Yes | — | — | Yes | — | — | Yes | — | 3 | L604 |
| SOC/SIEM | Yes | — | — | Yes | — | — | Yes | — | 3 | L605 |
| Family count / total products | 17 | 12 | 12 | 9 | 6 | 7 | 6 | 7 | 76 | L606; total derived |

YAML mirror: §15 `vendors.<vendor>.families`, L1334–1351, L1368–1380, L1396–1408, L1424–1433, L1446–1452, L1466–1473, L1486–1492, L1507–1514. Full Beta requires NGFW and SOC/SIEM if Bkav 5 is enabled (§6.4 L582).

## Ownership, upgrades, equipment, fees, and capacity

| Rule | Source value / behavior | Source |
|---|---|---|
| Paid-star progression | Purchases 1 / 2 / 3 of exactly the same product yield 1★ / 2★ / 3★. No combining families or vendors; maximum 3 purchases per product | §5.5 L484–492; §15 `technology.star_rule`, `purchases_to_stars`, `max_purchases_per_sku`, L1563–1568 |
| Upgrade offer | Owned product, whether equipped or benched, appears as the next-star upgrade. A 3★ product is excluded. If the shop contains duplicates, buying one reprices and updates the other to the next target star | §5.5 L490 |
| 3★ gate | Before the configured minimum round, already-2★ products are excluded from new draws; redraw from the valid set. A 1★→2★ upgrade is not this gate | §5.5 L494 |
| Effect timing | Preview updates in preparation; equipment and upgrades take effect at the start of the resolved week after lock | §5.5 L496, L501 |
| Equipped family limit | At most 1 product per family; swapping vendor keeps the old product's stars on the bench, transfers no stars, and changes vendor stacks/effect to the new product | §5.5 L498; §15 `technology.one_equipped_per_family`, L1571 |
| Bench | 8 unequipped products (proposed in prose; YAML `bench_piles: 8`). Upgrading a benched product uses no extra position. Swap/unequip is atomic; needs bench space or confirmed sale; refusal loses no money. Immediate buy-and-equip allowed if a slot exists | §5.5 L499; §15 L1569 |
| Sale | Refund floor(40% × that product's actual purchase payments); no fee/reroll refund; sell whole product only during preparation. Product returns to draw pool as unowned. Undo restores draft without extra offers or RNG changes | §5.5 L500; §15 `technology.sell_refund_bps: 4000`, L1570 |
| Fee basis | Only the equipped product's current star, using the final locked equipment set. Temporary unequip/re-equip does not evade fees; unequipped products have no ongoing fee/effect | §5.5 L496, L500–501 |
| Unpaid fee | Record payable for the correct period, suspend from the following week, never charge the same recorded amount again; free survival tools remain. Reactivation requires arrears resolution; extra penalty/interest: `to measure`, not assumed | §5.5 L501 |
| IT slot use | Every equipped paid product uses 1 slot regardless of star; free apps use none. Non-applicable passives still consume a slot and warn, but give no vendor stack | §5.6 L505 |
| Capacity purchase | Separate ERP infrastructure purchase; no vendor stack, no ERP-star requirement; at most 1 level per round; no resale. Cloud never directly adds slots | §5.6 L505 |

| Capacity level | Equipped slots | Cost to enter level (VND) | Earliest round | Reachable by duration, from stated round gates (derived; not an affordability claim) | Source |
|---:|---:|---:|---:|---|---|
| 1 | 4 | Starting level; purchase price not specified | Starting level | 12 / 26 / 52 weeks | §5.6 L505; §15 `technology.it_capacity`, L1572–1592 |
| 2 | 6 | 50,000,000 | 5 | 12 / 26 / 52 weeks | Same |
| 3 | 8 | 90,000,000 | 10 | 12 / 26 / 52 weeks | Same |
| 4 | 10 | 150,000,000 | 17 | 26 / 52 weeks | Same |
| 5 | 12 | 230,000,000 | 26 | 26 / 52 weeks | Same |
| 6 | 15 | 350,000,000 | 36 | 52 weeks | Same |

`slice_max_slots: 8` is a slice restriction, not a separate Beta duration rule (§5.6 L505; §15 L1592). Source does not explicitly equate every 12-week match with the slice; resolve that distinction before applying a slice cap to the 12-week profile.

## Shop rules — 12 / 26 / 52 weeks

### Duration profiles and tier odds

Weights are percentages for tiers 1 / 2 / 3 / 4 before valid-set renormalization; all rows sum to 100% (derived). Source supplies a single round schedule, not a duration-scaled schedule. Rows below only truncate that schedule at match end. Slot 1 is always active-family; slots 2–5 use the tier schedule, except an eligible focus override in slot 5.

| Match length | Rounds | Tier 1 | Tier 2 | Tier 3 | Tier 4 | `star3_min_round` | Source |
|---|---|---:|---:|---:|---:|---:|---|
| 12 weeks | 1–4 | 75% | 25% | 0% | 0% | 6 | §5.5 L494; §5.7 L511; §15 L1567, L1607–1613 |
| 12 weeks | 5–12 | 55% | 35% | 10% | 0% | 6 | §5.7 L511; §15 L1614–1619 |
| 26 weeks | 1–4 | 75% | 25% | 0% | 0% | 10 | §5.5 L494; §5.7 L511; §15 L1567, L1607–1613 |
| 26 weeks | 5–12 | 55% | 35% | 10% | 0% | 10 | §5.7 L511; §15 L1614–1619 |
| 26 weeks | 13–25 | 35% | 40% | 20% | 5% | 10 | §5.7 L511; §15 L1620–1625 |
| 26 weeks | 26 | 20% | 35% | 30% | 15% | 10 | §5.7 L511; §15 L1626–1631 |
| 52 weeks | 1–4 | 75% | 25% | 0% | 0% | 10 | §5.5 L494; §5.7 L511; §15 L1567, L1607–1613 |
| 52 weeks | 5–12 | 55% | 35% | 10% | 0% | 10 | §5.7 L511; §15 L1614–1619 |
| 52 weeks | 13–25 | 35% | 40% | 20% | 5% | 10 | §5.7 L511; §15 L1620–1625 |
| 52 weeks | 26–52 | 20% | 35% | 30% | 15% | 10 | §5.7 L511; §15 L1626–1631 |

AI Forecast is the only tier-4 family. Consequently the ordinary tier-weighted slots cannot draw it in a 12-week profile (derived from §5.2 L458 and §5.7 L511); this is a reachability issue, not permission to invent earlier tier-4 odds.

### Shared shop, focus, reroll, and direct-purchase rules

| Item | Rule for all three durations | Source / YAML path |
|---|---|---|
| Offers | 5 per preparation round; each is a single purchase. New product starts at 1★, owned eligible product is next-star upgrade. Purchase marks SOLD; no immediate refill | §5.7 L509; §15 `shop.slots: 5`, L1597–1598 |
| Active guarantee | Slot 1 always an active family (DMS, ERP, HRMS). Exact conditional distribution among these families/tiers/vendors: `to measure`; do not silently assume uniform or ordinary tier weights | §5.7 L511; §15 `shop.active_slot: 1`, L1605; `technology.active_families`, L1593–1596 |
| Normal draw | Tier → family → vendor within enabled/applicable choices, not uniform across 76 products. Empty tiers renormalize; absent eligible family causes deterministic redraw. Exact within-family/vendor weighting: `to measure` | §5.7 L511; §15 `shop.tier_weights_by_round`, L1607–1631 |
| Pools | Per-company independent pool; duplicates within a shop allowed. No finite shared pool in either PvE or Beta PvP | §5.7 L511, L514 |
| RNG and persistence | Separate seed by match/company/round/refresh_index/slot. Reload/save/undo/navigation do not generate new lists. Offer ID immutable; BUY_OFFER validates stock, price, and funds; duplicate command is idempotent | §5.7 L510 |
| Reroll | Whole shop; 5,000,000 VND each; maximum 3 per round (tuning). Thus up to 15,000,000 VND/round in reroll fees (derived). Reroll discards lock and is not undoable to fish RNG | §5.7 L509–510; §15 `shop.reroll_cost_vnd`, `max_rerolls_per_round`, L1599–1600 |
| Lock | Keeps unsold offers to next round; sold slots refill. Lasts 1 round and must be renewed; reroll discards it | §5.7 L509; §15 `shop.lock_duration_rounds: 1`, L1601 |
| Focus selection | Choose one owned product in ERP. From the next refresh, eligible not-yet-3★ target has a 25% chance in slot 5; the 3★ minimum-round gate still applies | §5.5 L494; §5.7 L512; §15 `shop.focus_chance_bps: 2500`, `focus_slot: 5`, L1602–1604 |
| Focus guarantee | After 3 consecutive newly generated slot-5 misses, guarantee target on the 4th eligible new slot-5 generation. Count actual generation only, not reload or preserved locked offer; never overwrite locked slot 5. Changing focus resets counter | §5.7 L512; §15 `shop.focus_guarantee_after_misses: 3`, L1603 |
| Focus unresolved cases | Handling an ineligible target's miss counter, and whether a target appearing in slots 1–4 counts as a focus hit: `to measure`; source does not settle these cases | §5.5 L494; §5.7 L512 |
| Fallback, not default | If B-3 rejects the 3★ gate as frustrating: remove gate and lower slot-5 focus to 15%. Do not apply fallback alongside the default gate | §5.5 L494 |
| Direct active purchase | DMS/ERP/HRMS only; choose any vendor enabled in matrix; price is 125% of base, not a +125% surcharge. Once per family per match, only if company has never owned that family's paid version; first purchase only. Further upgrades use shop | §5.7 L513; §15 `shop.direct_first_active_markup_bps: 12500`, L1606 |
| Direct active prices | DMS 18,750,000 VND; ERP 31,250,000 VND; HRMS 18,750,000 VND (derived: 1.25 × base). No direct passive purchase in v1 | §5.2 L448–450; §5.7 L513 |
| NPC parity and funding | Same shop, prices, slots, focus, funds, and permissions as players; different heuristics only; no scripted 3★. No weekly free currency: operating business, valid loans, or asset sales fund purchases | §5.7 L509, L514 |

## Source tensions and unresolved catalog inputs

The source supplies every family base price, weekly fee, star effect coefficient, vendor threshold, and ordinary tier-weight row. There are no missing cells in those source tables. The following are missing operational inputs, conditional effects, or ambiguities, not fabricated replacement values. Baselines may belong to economy/risk tasks or other GDD sections; “not supplied here” does not claim that the entire GDD lacks them. Gap IDs below are local tracking labels, not content IDs; all are mapped into the owner-grouped register in [gaps.md](gaps.md#consolidation-and-counts).

### Data research — 10 gap groups

| Gap | Missing input / number | Required value | Source boundary / consolidation target |
|---|---|---|---|
| DR-T01 | WMS process-loss baseline; Camera AI theft-loss baseline; warehouse pick baseline and applicable units | `to measure` | §5.2 L451, L454; §6.3 L576; cross-reference economy/map work, do not invent baseline loss or capacity here |
| DR-T02 | TMS eligible variable freight baseline/bucket; SCM supplier lateness probability, delay distribution, and supplier-specific lead-time reference | `to measure` | §5.2 L452, L455; §15 L1738–1751, L1780–1793; coordinate logistics/supplier content |
| DR-T03 | Forecast residual-error baseline/distribution, metric, horizon, and observed-data granularity; DWH history availability at match start and treatment of historical gaps | `to measure` | §5.2 L456, L458–469; §6.3 L573; §15 L1794–1840; 4-week requirement and 4/12/52 history windows are already specified |
| DR-T04 | Retention baseline, repeat-customer eligibility, marketing prospects per VND, and saturation/demand reference | `to measure` | §5.2 L453; §6.3 L578; coordinate market model; source retention ceiling remains 95% |
| DR-T05 | Admin workload units and baseline, eligible variable admin-cost amounts, exclusions distinguishing fixed wages and recurring IT fees | `to measure` | §5.2 L459; §6.3 L571, L573, L575; coordinate HR/finance data |
| DR-T06 | Eligible recurring IT-service and digital-infrastructure ledger buckets/amounts; baseline sync latency and ordinary infrastructure recovery duration/distribution | `to measure` | §5.2 L460–461; §6.3 L571, L574; CMC cost effect conditional until buckets separate |
| DR-T07 | Receivable delay's controllable administrative component, contractual minimum reference, and fractional timing/carry units | `to measure` | §6.3 L575; coordinate finance data; source already forbids reducing contractual minimum |
| DR-T08 | Eligible warehouse/outlet expansion investment amounts and which investments affect pick capacity | `to measure` | §6.3 L576; coordinate map/facility data; does not imply an IT-capacity discount |
| DR-T09 | Cyber risk/impact/recovery baselines, correctly scoped counter mapping, downtime-to-loss conversion, ordinary data-incident references | `to measure` | §5.2 L462–467; §6.3 L574, L577; request references from risk owner rather than duplicate risk catalog |
| DR-T10 | Numerical business-policy inputs behind active features; BI bottleneck alert thresholds and level-1/2/3 diagnostic criteria | `to measure` | §5.2 L448–450, L457; §15 `features_by_star`, L1642–1719, `diagnosis_level`, L1818–1822; feature names/levels alone do not define these numbers |

### Balance experiments — 6 gap groups

| Gap | Decision / measurement | Source default to preserve | Source |
|---|---|---|---|
| BAL-T01 | Validate focused-upgrade pacing and whether to replace minimum-round gating with the documented fallback; duration-specific outcomes `to measure` | 3★ at round 6 for 12 weeks, round 10 for 26/52; focus 25%; fallback no gate +15% focus is alternative only | §5.5 L494 |
| BAL-T02 | Validate focus probability and miss-counter cadence; final tuned values `to measure` | 25% in slot 5; guaranteed after 3 misses | §5.7 L512; §15 L1602–1604 |
| BAL-T03 | Reroll advantage, affordability, and tuned cap/cost `to measure` | 5,000,000 VND; at most 3 rerolls/round | §5.7 L509; §15 L1599–1600 |
| BAL-T04 | Capacity affordability and reachability of highest vendor milestones by duration; tuned costs/gates `to measure` | 4/6/8/10/12/15 slots, 50/90/150/230/350M upgrades, gates 5/10/17/26/36 | §5.6 L505; §15 L1572–1592 |
| BAL-T05 | Bench pressure and vendor-switch friction; final bench size `to measure` | 8 unequipped products; prose explicitly labels this proposed | §5.5 L499; §15 L1569 |
| BAL-T06 | Duration-specific tech usefulness/ROI, especially no tier-4 ordinary draw in 12 weeks, 4-week Forecast prerequisite, and 52-week DWH window in shorter matches; any revised odds/pricing `to measure` | Preserve all catalog prices/fees/effects and single round-based odds schedule until approved changes | §5.2 L456–458; §5.7 L511; §15 L1607–1631 |

### User / coordinator / contract decisions — 12 gap groups

| Gap | Ambiguity / decision | Current treatment; unresolved value | Source |
|---|---|---|---|
| U-T01 | Canonical product/family IDs, human-readable product names, enabled/applicable catalog flags, and future schema fields | Source vendor keys and family names preserved; machine-safe IDs/names/contract mapping `to measure`; no provisional ID silently canonized | §6.4 L580–606; §15 `vendors`, `families`; current `content.ts` L110–130 |
| U-T02 | Exact normal family/vendor weights and guaranteed-active slot distribution | Tier→family→vendor hierarchy and active slot fixed; within-stage weights and active-slot tier treatment `to measure` | §5.7 L511; §15 L1605–1631 |
| U-T03 | All candidates exhausted/inapplicable, all active products maxed, or owned focus not eligible | Empty-set fallback/offer count and focus counter behavior `to measure`; deterministic redraw alone does not specify an empty-set result | §5.5 L490, L494; §5.7 L511–512 |
| U-T04 | Focus hit counting outside slot 5; ineligible-target miss handling; focus changes/undo within a draft | Exact reset/increment behavior for these edge cases `to measure`; do not overwrite locked slot 5 or count reloads | §5.7 L510–512 |
| U-T05 | Locked offers or duplicates becoming 3★/otherwise invalid after another purchase; 2★→3★ offer carried across rounds | Source says reprice duplicates and exclude 3★ from draw; stale-slot invalidation, replacement, and validation policy `to measure` | §5.5 L490, L494; §5.7 L509–510 |
| U-T06 | iPaaS applicability versus prerequisite wording | Prose requires at least 2 active vendor apps; YAML says `min_active_apps: 2` without a vendor condition. Free/suspended apps and unmet-prerequisite draw eligibility `to measure` | §5.2 L461; §15 L1877–1884 |
| U-T07 | SOC/SIEM parameter meaning | Prose detection/handling time versus YAML recovery-time reduction; whether one duration encompasses both stages `to measure`; never apply twice | §5.2 L467; §15 L1963–1968 |
| U-T08 | Slice versus Beta enablement profiles | `slice_max_slots: 8` and `slice_enabled_tiers` coexist with full Beta. Whether a 12-week Beta match is slice-restricted, and explicit Beta enable flags `to measure`; do not disable full Beta vendor milestones from slice flags | §5.6 L505; §15 L1364–1365, L1392–1393, L1421, L1443, L1462–1463, L1483, L1504, L1524, L1592 |
| U-T09 | Cross-effect composition/cap ordering and integer rounding outside MISA's explicit fractional-delay rule | Complete per-target algorithm `to measure` in this draft; source gives caps, multiplicative MISA/Bkav conditions, and pp ceilings, not a complete implementation in these excerpts. Coordinator should reconcile with the broader effect contract rather than invent a rule here | §6.3 L575, L577–578; §15 `effects`, L1322–1330 |
| U-T10 | Ownership/applicability versus conditional effect availability | Source permits non-applicable passives to equip and consume a slot without a stack, while shop draws use enabled/applicable choices. Per-family eligibility, DWH/Forecast warm-up, and CMC no-model stack/effect treatment `to measure` | §5.6 L505; §5.7 L511; §6.3 L573–574 |
| U-T11 | Fee suspension, arrears recovery, and optional penalties | Payable now/suspend next week and arrears prerequisite are specified; reactivation timing, partial-payment behavior, and any extra penalty/interest `to measure`; no extra charge presumed | §5.5 L501 |
| U-T12 | Refund basis for direct-purchase markup/discounted purchases and discount eligibility for IT capacity | Source says 40% of actual product purchase payments and Vin applies only to eligible facility expansion; confirm actual cash-paid basis includes direct markup, history survives sale for the direct-purchase ban, and IT capacity is not silently treated as facility expansion. Explicit edge-case policy `to measure` | §5.5 L500; §5.7 L513; §5.6 L505; §6.3 L576 |

**Gap count:** 28 grouped entries = 10 data research + 6 balance experiments + 12 user/coordinator decisions. Some contain multiple linked fields; these are grouped issues, not 28 scalar missing coefficients. Base catalog tables and vendor matrix agree with their §15 mirrors; wording mismatches and slice/profile ambiguity are retained above rather than silently resolved.

## T226 / T214 encoded catalogue and value provenance

Implementation: `packages/content/src/beta-tech.ts`; regression fixtures: `packages/content/test/beta-tech.test.ts`. This section records the actual encoding and supersedes the draft's pre-contract ID/schema uncertainties; it does **not** resolve the economic baseline gaps by inventing numbers. The strict boundary is now `TechContentSchema` from `packages/contracts/src/tech.ts`, documented in `docs/contracts-beta/tech.md`.

### Exports and readiness boundary

- `betaTech`: parsed full `BETA` catalogue, exactly 20 families, 60 family/star configurations, 8 vendors, 76 products and 28 thresholds. All full-catalogue family/vendor/product/threshold `enabled` fields are `true`: full Beta, not the YAML's restricted slice (§5.2, §6.3–6.4; profile distinction in the tech contract).
- `S3_FAMILIES`: five **family objects** filtered from `betaTech.families`, in order `dms, erp, hrms, wms, tms`. No second balance seed.
- `betaTechS3`: parsed `S3` profile, same five family rows, only internal vendor keys `viettel, vnpt, misa`, and the 12 products at their matrix intersection. Family economics, effects, labels and rules are unchanged. Vendor thresholds retain their full values; only `viettel:3`, `vnpt:2`, `misa:2` are enabled, matching §15 `slice_enabled_tiers` L1364–1365, L1392–1393, L1462–1463. The other 8 retained milestones are disabled, not deleted. The `sliceMaxSlots:8` rule is S3-only; Beta duration does not turn it on.
- `techToMeasure`: separate named operational-input placeholders, each literally `to measure`, listed below. They are not zero-valued economics or properties silently added to a strict contract.
- `isPlayable(content)`: requires successful `TechContentSchema` parsing **and no remaining `to measure` entry** in that register. Both exported profiles currently return `false`. This is a catalogue-wide readiness check, not a runtime entitlement/exposure evaluator, and not a claim that the corresponding engine modules exist. Structural validity alone never authorizes playing this draft. Completing the register and integration is coordinator work; no measurement-resolution API or schema change is introduced here.

These five exports need coordinator wiring in `packages/content/src/index.ts`; this task does not edit that file or register a new legacy content version.

### Family encoding — every price, fee and star vector

All amounts below are integer VND. Fee/effect vectors are ordered 1★ / 2★ / 3★. Target purchase prices are exactly `[P,2P,3P]` and cumulative spend `[P,3P,6P]` using the shared rules (§5.5 L484–492; §15 L1563–1568), not new per-product overrides. Full numerical purchase vectors are also listed in the earlier purchase-price table. Names in this table are the public **family** names; IDs come from the frozen tech contract's canonical mapping, not a new naming convention.

| ID / public family name | Kind / tier | P (VND) | Weekly fees (VND) | Metric → all three values | GDD source |
|---|---|---:|---|---|---|
| `dms` / DMS | ACTIVE / 1 | 15000000 | 400000 / 800000 / 1600000 | Paid feature lists below | §5.2 L448; §15 L1633–1661 |
| `erp` / ERP | ACTIVE / 2 | 25000000 | 600000 / 1200000 / 2400000 | Paid feature lists below | §5.2 L449; §15 L1662–1690 |
| `hrms` / HRMS | ACTIVE / 1 | 15000000 | 400000 / 800000 / 1600000 | Paid feature lists below | §5.2 L450; §15 L1691–1719 |
| `wms` / WMS | PASSIVE / 2 | 20000000 | 500000 / 1000000 / 2000000 | `process_loss` → 1500 / 3500 / 6500; `pick_capacity` → 500 / 1200 / 2500 | §5.2 L451; §15 L1720–1737 |
| `tms` / TMS | PASSIVE / 2 | 20000000 | 500000 / 1000000 / 2000000 | `transport_cost` → 800 / 2000 / 3500 | §5.2 L452; §15 L1738–1751 |
| `crm` / CRM | PASSIVE / 1 | 15000000 | 300000 / 600000 / 1200000 | `retention` → 200 / 500 / 1000 | §5.2 L453; §15 L1752–1765 |
| `camera_ai` / Camera AI | PASSIVE / 2 | 20000000 | 300000 / 600000 / 1200000 | `theft_loss` → 2000 / 4500 / 8000 | §5.2 L454; §15 L1766–1779 |
| `scm` / SCM | PASSIVE / 3 | 35000000 | 700000 / 1400000 / 2800000 | `supplier_delay_risk` → 1000 / 2500 / 5000 | §5.2 L455; §15 L1780–1793 |
| `dwh` / DWH | PASSIVE / 3 | 40000000 | 700000 / 1400000 / 2800000 | `cross_app_history` → 4 / 12 / 52 **weeks** | §5.2 L456; §15 L1794–1807 |
| `bi` / BI | PASSIVE / 2 | 25000000 | 500000 / 1000000 / 2000000 | `diagnosis` → 1 / 2 / 3 **levels** | §5.2 L457; §15 L1808–1822 |
| `ai_forecast` / AI Forecast | PASSIVE / 4 | 60000000 | 1000000 / 2000000 / 4000000 | `forecast_error` → 1000 / 3000 / 6000 | §5.2 L458; §15 L1823–1840 |
| `rpa` / RPA | PASSIVE / 3 | 35000000 | 600000 / 1200000 / 2400000 | `admin_workload` → 1000 / 2500 / 5000 | §5.2 L459; §15 L1841–1854 |
| `cloud` / Cloud | PASSIVE / 2 | 25000000 | 500000 / 1000000 / 2000000 | `infra_cost` → 500 / 1200 / 2500 | §5.2 L460; §15 L1855–1868 |
| `ipaas` / iPaaS | PASSIVE / 3 | 35000000 | 600000 / 1200000 / 2400000 | `sync_latency` → 1000 / 3000 / 6000 | §5.2 L461; §15 L1869–1884 |
| `anti_ddos` / Anti-DDoS | PASSIVE / 1 | 10000000 | 150000 / 300000 / 600000 | `ddos_impact` → 4000 / 7000 / 9500 | §5.2 L462; §15 L1885–1898 |
| `waf` / WAF | PASSIVE / 1 | 10000000 | 150000 / 300000 / 600000 | `web_incident_risk` → 3500 / 6000 / 9000 | §5.2 L463; §15 L1899–1912 |
| `edr` / EDR | PASSIVE / 2 | 20000000 | 200000 / 400000 / 800000 | `malware_risk` → 3000 / 5500 / 8500 | §5.2 L464; §15 L1913–1926 |
| `backup_dr` / Backup/DR | PASSIVE / 2 | 20000000 | 200000 / 400000 / 800000 | `data_loss` → 3000 / 6000 / 9000 | §5.2 L465; §15 L1927–1940 |
| `ngfw` / NGFW | PASSIVE / 2 | 20000000 | 200000 / 400000 / 800000 | `network_risk` → 2000 / 4500 / 7500 | §5.2 L466; §15 L1941–1954 |
| `soc_siem` / SOC/SIEM | PASSIVE / 3 | 35000000 | 400000 / 800000 / 1600000 | `cyber_recovery_time` → 2000 / 4000 / 7000 | §5.2 L467; §15 L1955–1968 |

Paid ACTIVE stars contain **new** feature tokens only, retaining earlier permissions at consumption time. None of the free 0★ tokens is a paid feature (§15 `features_by_star`; same line ranges as the ACTIVE rows above):

| Family | 1★ | 2★ | 3★ |
|---|---|---|---|
| DMS | `dms.sku_price`, `dms.region_expand`, `dms.sales_assignment`, `dms.discount` | `dms.region_price`, `dms.promotion`, `dms.segment`, `dms.marketing`, `dms.credit_policy` | `dms.segment_price`, `dms.competitor_rule`, `dms.exclusive`, `dms.auto_price`, `dms.auto_expand` |
| ERP | `erp.multi_supplier`, `erp.credit`, `erp.loan`, `erp.cost_view` | `erp.long_contract`, `erp.budget`, `erp.asset_buy`, `erp.source_mix`, `erp.margin_view` | `erp.auto_po`, `erp.investment_plan`, `erp.refinance`, `erp.cash_floor`, `erp.auto_budget` |
| HRMS | `hrms.role_hire`, `hrms.wage`, `hrms.transfer`, `hrms.productivity` | `hrms.expert`, `hrms.kpi`, `hrms.training`, `hrms.manager`, `hrms.retention` | `hrms.executive`, `hrms.auto_hire`, `hrms.budget`, `hrms.auto_allocate`, `hrms.delegate` |

### Effect scopes, caps and prerequisites

The following mapping applies identically to family and synergy effects. `REDUCE_REMAINDER_BPS` means relative reduction; `ADD_BPS` means additive bonus (percentage points for probability metrics). History/diagnosis are not percentages. `source` on each passive effect points to its §5.2 family and §15 family block; each synergy effect points to its §6.3 vendor/count and §15 vendor tiers. These are provenance strings, not public display-name fields.

| Metric | Encoded scope / eligible bucket | Operation | Cap | GDD source / boundary |
|---|---|---|---:|---|
| `process_loss` | `process_loss` | REDUCE_REMAINDER_BPS | 7500 | §5.2 WMS; §5.3; §15 L1324 |
| `pick_capacity` | `warehouse_pick` | ADD_BPS | 6000 | §5.2 WMS; §6.3 Vin; §5.3; §15 L1326 |
| `transport_cost` | `variable_freight` | REDUCE_REMAINDER_BPS | 4500 | §5.2 TMS; §5.3; §15 L1323; not fixed logistics costs |
| `retention` | `repeat_customers` | ADD_BPS | 9500 | §5.2 CRM; §6.3 VNG; §15 L1327; ceiling applies to resulting probability, not just bonus |
| `theft_loss` | `theft_loss` | REDUCE_REMAINDER_BPS | 8500 | §5.2 Camera AI; §5.3; §15 L1325 |
| `supplier_delay_risk` | `supplier_orders` | REDUCE_REMAINDER_BPS | 10000 | §5.2 SCM; mathematical bound only; never advance ETA before supplier lead time |
| `cross_app_history` | `observed_history` | SET_WEEKS | 52 | §5.2 DWH; §15 L1804–1807, maximum source window; no ledger deletion |
| `diagnosis` | `observed_data` | SET_LEVEL | 3 | §5.2 BI; §15 L1819–1822, maximum source level; no new screen |
| `forecast_error` | `forecast_residual` | REDUCE_REMAINDER_BPS | 10000 | §5.2 Forecast; §6.3 FPT; mathematical bound only; no future RNG access |
| `admin_workload` | `admin_workload` | REDUCE_REMAINDER_BPS | 10000 | §5.2 RPA; §6.3 FPT; mathematical bound only; not paid wages |
| `infra_cost` | `digital_infrastructure` | REDUCE_REMAINDER_BPS | 4500 | §5.2 Cloud; §6.3 CMC; §5.3 / §15 L1323; distinct from recurring software |
| `sync_latency` | `data_sync` | REDUCE_REMAINDER_BPS | 10000 | §5.2 iPaaS; mathematical bound / zero latency floor |
| `ddos_impact` | `digital_orders` | REDUCE_REMAINDER_BPS | 9700 | §5.2 Anti-DDoS; §5.3; §15 L1329; impact, not hazard probability |
| `web_incident_risk` | `web` | REDUCE_REMAINDER_BPS | 9500 | §5.2 WAF; §5.3; §15 L1328 |
| `malware_risk` | `endpoint` | REDUCE_REMAINDER_BPS | 9500 | §5.2 EDR; §5.3; §15 L1328 |
| `data_loss` | `data` | REDUCE_REMAINDER_BPS | 10000 | §5.2 Backup/DR includes ordinary data incidents; mathematical bound, with the separate 9700 global impact cap additionally applying to cyber incidents |
| `network_risk` | `network` | REDUCE_REMAINDER_BPS | 9500 | §5.2 NGFW; §5.3; §15 L1328 |
| `cyber_recovery_time` | `cyber_incidents` | REDUCE_REMAINDER_BPS | 8500 | §5.2 SOC/SIEM; §6.3 Bkav; §15 L1330; contract U15 treats detection/handling/recovery as one modifier, never twice |
| `it_fee` | `recurring_it` | REDUCE_REMAINDER_BPS | 4500 | §6.3 Viettel; §5.3 / §15 L1323; excludes purchase price, wages, tax and interest |
| `admin_cost` | `variable_admin` | REDUCE_REMAINDER_BPS | 4500 | §6.3 Viettel/MISA; §5.3 / §15 L1323; excludes fixed wages and IT fees |
| `outlet_acquisition` | `prospective_outlets` | ADD_BPS | 8500 | §6.3 VNPT L572; ceiling on resulting probability; funding, sales and demand constraints remain |
| `sales_capacity` | `sales` | ADD_BPS | 6000 | §6.3 VNPT; §5.3 / §15 L1326; existing asset/personnel bottlenecks remain |
| `infra_recovery_time` | `ordinary_infra_incidents` | REDUCE_REMAINDER_BPS | 8500 | §6.3 CMC; §5.3 / §15 L1330; ordinary infrastructure incidents only |
| `receivable_collection_time` | `controllable_collection_delay` | REDUCE_REMAINDER_BPS | 10000 | §6.3 MISA; mathematical bound only; contractual minimum remains, fractional carry required |
| `facility_expansion_cost` | `facility_investment` | REDUCE_REMAINDER_BPS | 4500 | §6.3 Vin; §5.3 / §15 L1323; company-paid warehouse/outlet investment, never IT capacity, inventory or refunds |
| `residual_cyber_loss` | `countered_cyber_loss` | REDUCE_REMAINDER_BPS | 9700 | §6.3 Bkav; §5.3 / §15 L1329; requires applicable active counter, total cap versus no defense |
| `marketing_efficiency` | `marketing_prospects` | ADD_BPS | 10000 | §6.3 VNG; contract mathematical bound only, **not** a sourced balance cap; prospects per budget, bounded by market demand |

10000 is the existing contract's 100%-scale representational bound for metrics with no narrower GDD cap, not an invented efficiency coefficient. Effect consumers must additionally clamp to the eligible base and the shared rules' context-specific caps. In particular the cyber-impact cap is not a new cap on ordinary data loss, and retention/outlet caps apply after adding the baseline probability.

- Default family/effect prerequisites: `{equippedFamilyIds:[], minHistoryWeeks:0, minPaidActiveApps:0}` (no extra prerequisite supplied by source).
- Forecast family **and each of its three effects**: `{equippedFamilyIds:['dwh'], minHistoryWeeks:4, minPaidActiveApps:0}` (§5.2 L458; §15 L1837–1840).
- iPaaS family **and each of its three effects**: `{equippedFamilyIds:[], minHistoryWeeks:0, minPaidActiveApps:2}` (§5.2 L461; §15 L1883–1884; contract counts equipped, applicable, unsuspended paid ACTIVE apps, not free tools).
- FPT forecast synergy effect at **every threshold**: `{equippedFamilyIds:['dwh','ai_forecast'], minHistoryWeeks:4, minPaidActiveApps:0}` (§6.3 L573). This gates the forecast effect, not ownership or the independent workload effect. All other synergy effects use the default numeric prerequisites; their business/counter/exposure conditions remain in their scopes and must be checked by consumers.
- ACTIVE `applicability` is `[]`. Each PASSIVE `applicability` lists its effect scopes in the order above (WMS has `['process_loss','warehouse_pick']`; every other passive has its single scope). These are content-defined eligible-base/exposure keys using the contract's existing scope vocabulary, not industry exclusions or assertions that a baseline is positive. The business-state predicate mapping remains explicitly `to measure`; until it is wired, `isPlayable` prevents treating these keys as unconditional applicability. No engine gate vocabulary is silently changed.

### Vendors, all 28 threshold values, products and public aliases

Aliases below are newly authored **fictional display labels** to satisfy GDD Q20, not researched companies, GDD numerical values or claims of rights clearance. Real names remain internal IDs/provenance only. Product names are exactly `<public vendor alias> <public family name>`, with one ASCII space; product IDs are exactly `<vendorId>_<familyId>` per the frozen contract. No vendor-specific price, fee or base-effect override exists (§6.4 L582).

| Internal key → public alias | Threshold count → total metric values (bps) | GDD source |
|---|---|---|
| `viettel` → Tre Xanh | 3 → `it_fee:500`; 5 → `it_fee:1000, admin_cost:300`; 7 → `it_fee:1500, admin_cost:500`; 9 → `it_fee:2000, admin_cost:800` | §6.3 L540–543, L571; §15 L1352–1363 |
| `vnpt` → Mây Biếc | 2 → `outlet_acquisition:300`; 4 → `outlet_acquisition:600`; 6 → `outlet_acquisition:900, sales_capacity:500`; 8 → `outlet_acquisition:1200, sales_capacity:1000` | §6.3 L544–547, L572; §15 L1381–1391 |
| `fpt` → Sao Khuê | 2 → `forecast_error:500`; 4 → `forecast_error:1000, admin_workload:500`; 6 → `forecast_error:2000, admin_workload:1000`; 8 → `forecast_error:3000, admin_workload:1500` | §6.3 L548–551, L573; §15 L1409–1420 |
| `cmc` → Đá Tảng | 2 → `infra_cost:1000`; 3 → `infra_cost:1500, infra_recovery_time:1500`; 5 → `infra_cost:2000, infra_recovery_time:3000` | §6.3 L552–554, L574; §15 L1434–1442 |
| `misa` → Sổ Ngọc | 2 → `admin_cost:500`; 3 → `admin_cost:1000, receivable_collection_time:500`; 4 → `admin_cost:1500, receivable_collection_time:1000` | §6.3 L555–557, L575; §15 L1453–1461 |
| `vin` → Cánh Buồm | 2 → `facility_expansion_cost:500`; 4 → `facility_expansion_cost:1000, pick_capacity:500`; 6 → `facility_expansion_cost:1500, pick_capacity:1000` | §6.3 L558–560, L576; §15 L1474–1482 |
| `bkav` → Khiên Đồng | 2 → `residual_cyber_loss:1000`; 3 → `residual_cyber_loss:2000`; 4 → `residual_cyber_loss:3000, cyber_recovery_time:1500`; 5 → `residual_cyber_loss:4000, cyber_recovery_time:2500` | §6.3 L561–564, L577; §15 L1493–1503 |
| `vng` → Cầu Vồng | 2 → `retention:200`; 3 → `retention:400, marketing_efficiency:500`; 5 → `retention:700, marketing_efficiency:1000` | §6.3 L565–567, L578; §15 L1515–1523 |

The complete 76 encoded product IDs are the expansion of these exact internal-key lists. Every cell is checked independently against the earlier §6.4 family-oriented matrix, not just the total count:

| Vendor key | Encoded family IDs | Count | GDD §15 source |
|---|---|---:|---|
| `viettel` | `dms, erp, hrms, wms, tms, camera_ai, scm, dwh, rpa, cloud, ipaas, anti_ddos, waf, edr, backup_dr, ngfw, soc_siem` | 17 | L1334–1351 |
| `vnpt` | `dms, hrms, wms, tms, crm, camera_ai, scm, dwh, bi, ai_forecast, cloud, ipaas` | 12 | L1368–1380 |
| `fpt` | `dms, erp, hrms, wms, crm, scm, dwh, bi, ai_forecast, rpa, cloud, ipaas` | 12 | L1396–1408 |
| `cmc` | `dwh, bi, cloud, ipaas, anti_ddos, waf, backup_dr, ngfw, soc_siem` | 9 | L1424–1433 |
| `misa` | `dms, erp, hrms, crm, bi, rpa` | 6 | L1446–1452 |
| `vin` | `dms, erp, wms, tms, camera_ai, scm, cloud` | 7 | L1466–1473 |
| `bkav` | `anti_ddos, waf, edr, backup_dr, ngfw, soc_siem` | 6 | L1486–1492 |
| `vng` | `dms, crm, dwh, bi, ai_forecast, cloud, ipaas` | 7 | L1507–1514 |

### Every shared rule encoded

| Contract field | Encoded value | GDD source |
|---|---|---|
| `starRule`, `purchaseMultipliers` | `REPURCHASE_UPGRADES`, `[1,2,3]` | §5.5 L484–492; §15 L1563–1568 |
| `star3MinWeek` | `{weeks12:6,weeks26And52:10}` | §5.5 L494; §15 L1567; no fallback mixed in |
| `benchSize`, `sellRefundBps`, `oneEquippedPerFamily` | `8`, `4000`, `true` | §5.5 L498–500; §15 L1569–1571 |
| `capacitySlots` | `[4,6,8,10,12,15]` | §5.6 L505; §15 L1572–1579 |
| `capacityUpgradeCostsVnd` | `[50000000,90000000,150000000,230000000,350000000]` | §5.6 L505; §15 L1580–1585 |
| `capacityUnlockWeeks`, `sliceMaxSlots` | `[5,10,17,26,36]`, `8` | §5.6 L505; §15 L1586–1592 |
| `shopSlots`, `activeSlot` | `5`, `1` | §5.7 L509–511; §15 L1598,L1605 |
| `rerollCostVnd`, `maxRerollsPerWeek` | `5000000`, `3` | §5.7 L509; §15 L1599–1600 |
| `lockDurationWeeks` | `1` | §5.7 L509; §15 L1601 |
| `focusSlot`, `focusChanceBps`, `focusGuaranteeAfterMisses` | `5`, `2500`, `3` | §5.7 L512; §15 L1602–1604 |
| `directFirstActivePriceBps` | `12500` | §5.7 L513; §15 L1606; 125% of base, not a surcharge |
| `tierWeightsByWeek` | week 1 `[7500,2500,0,0]`; week 5 `[5500,3500,1000,0]`; week 13 `[3500,4000,2000,500]`; week 26 `[2000,3500,3000,1500]` | §5.7 L511; §15 L1607–1631; percent ×100 → bps, arithmetic only |
| `caps.costReductionBps` | `4500` | §5.3; §15 L1323 |
| `caps.processLossReductionBps` | `7500` | §5.3; §15 L1324 |
| `caps.theftLossReductionBps` | `8500` | §5.3; §15 L1325 |
| `caps.capacityBonusBps` | `6000` | §5.3; §15 L1326 |
| `caps.retentionBps` | `9500` | §5.3; §6.3 L578; §15 L1327 |
| `caps.cyberPreventionBps` | `9500` | §5.3; §15 L1328 |
| `caps.cyberImpactReductionBps` | `9700` | §5.3; §6.3 L577; §15 L1329 |
| `caps.recoveryTimeReductionBps` | `8500` | §5.3; §15 L1330 |
| `caps.outletAcquisitionBps` | `8500` | §6.3 L572 |

There is no new draw-distribution field or draw implementation. In particular this catalogue does not adjudicate the earlier proposed U10 bypass of tier odds versus the later coordinator decision that slot 1 uses the open tiers; the shop owner must follow `decisions.md`. Likewise no command, timing, refund or effect-composition implementation is claimed by merely exporting these constants.

### Explicit `to measure` operational inputs

Each field below has the encoded value **`to measure`**. These are references needed before safe playability, not omissions from the sourced coefficient tables. Their grouping preserves the earlier DR-T01–DR-T10 gaps without inventing units, rates, ledger amounts or exposure defaults.

| Exported `techToMeasure` field | Missing operational reference / why it blocks readiness | Source |
|---|---|---|
| `processLossBaselineAndWarehousePickUnits` | Eligible process loss and warehouse pick base/units | DR-T01; §5.2 WMS |
| `theftLossBaseline` | Eligible theft-loss base distinct from process loss and expiry | DR-T01; §5.2 Camera AI; §5.3 |
| `variableFreightBaselineAndSupplierDelayDistribution` | Eligible variable freight, supplier lateness probability/distribution and lead-time references | DR-T02; §5.2 TMS/SCM |
| `forecastResidualModelAndObservedHistoryAvailability` | Residual-error model, observed-data granularity and history availability | DR-T03; §5.2 DWH/Forecast; §6.3 FPT |
| `retentionEligibilityAndMarketingProspectsPerVnd` | Repeat-customer baseline/eligibility and market-bounded prospects per VND | DR-T04; §5.2 CRM; §6.3 VNG |
| `adminWorkloadUnitsAndVariableAdminLedgerBucket` | Workload base/units and variable admin bucket excluding wages/IT | DR-T05; §5.2 RPA; §6.3 Viettel/FPT/MISA |
| `recurringItAndDistinctDigitalInfrastructureLedgerBuckets` | Eligible recurring IT and non-overlapping infrastructure buckets; CMC cost stays conditional until separated | DR-T06; §5.3; §6.3 Viettel/CMC |
| `syncLatencyAndOrdinaryInfrastructureRecoveryModel` | Sync latency and ordinary recovery duration/model; missing CMC recovery is conditional, not cyber hazard | DR-T06; §5.2 iPaaS; §6.3 CMC |
| `controllableCollectionDelayAndFractionalCarryUnits` | Administrative delay, contractual minimum and fractional timing/carry | DR-T07; §6.3 MISA |
| `eligibleFacilityInvestmentAndWarehousePickBase` | Company-paid eligible expansion costs and warehouse pick base | DR-T08; §6.3 Vin |
| `cyberExposureCounterAndDamageRecoveryModels` | Exposure/counter mapping, risk/impact/recovery bases, ordinary data-loss base and non-duplicated duration damage | DR-T09; §5.2 defenses; §6.3 Bkav |
| `activePolicyLimitsAndBiDiagnosticCriteria` | Numerical policies behind ACTIVE permissions and diagnostic/alert criteria for BI levels | DR-T10; §5.2 ACTIVE/BI; §15 feature/diagnosis lists |
| `applicabilityScopeToBusinessExposureMapping` | Consumer predicates joining the exported scope keys to actual eligible business/exposure state | U-T01/U-T10; §5.3 L476; §5.6 L505; §6.3 conditions |

Content/engine owners must link approved existing baselines or explicitly approve measured assumptions; do not replace these placeholders with zero or enable unconditional effects. Applicability keys, conditional CMC bonuses, active-counter checks, demand/bottleneck limits, fractional collection carry and total cyber-impact clamping must be integrated by their respective engine owners. No dependencies, legacy defaults, package versions, golden fixtures or existing content exports change in T226.

## T342 — isolated price/upkeep candidate (2026-12-05)

### Reachability diagnosis

T337 did **not** find all high-tier families impossible: SCM reached 3★ in **11/20 focused** and **2/20 unfocused** runs; Forecast reached **0/20** in both. Its buyer draws down cash, not a replenishing operating business. Opening cash is **500M VND**, payroll **9M/week** (two sales at 2M, two warehouse at 1.6M, one admin at 1.8M) and the permanent-abandonment reserve **18M**. Opening stock sales are finite; no loans, NPCs or replenishment fund later buys.

| Constraint | Original catalogue / buyer implication |
|---|---|
| Tier 3 opening | W1–4 weight 0; W5–12 10%, W13–25 20%, W26–52 30% before eligible-set renormalization. |
| Tier 4 opening | W1–12 weight 0; W13–25 5%, W26–52 15%. Only Forecast is tier 4. No active-slot draw, no direct passive buy. |
| First exact SKU | Tier→eligible family→vendor, not uniform over all 76 products. SCM has four vendors; DWH five; Forecast three. Focus requires ownership, so cannot accelerate the first copy. Eligibility changes these probabilities; do not treat tier odds as an exact SKU hit rate. |
| Focus / searches | 25% slot-5 override after ownership; fourth eligible generation guaranteed after three misses. At most 3 paid rerolls/week × 5M = 15M/week, plus the free shop; no rerolls while all targets are tier/history/star blocked. |
| Star gate | 2★→3★ cannot draw before W10 in 26/52 weeks, W6 in 12 weeks. Tier-4's W13 tier opening already dominates its star gate. |
| Equipment/history | Forecast needs equipped DWH and four completed observations, not four weeks after buying DWH. The buyer acquires DWH1 through the real shop. iPaaS needs two paid active apps; SCM has no equipment/history prerequisite. |
| SCM affordability | P/2P/3P = 35/70/105M; total **210M**, upkeep 0.7/1.4/2.8M per week. Final purchase needs **123M** including reserve; T337 focused median rerolls among successes cost 50M, among all outcomes 137.5M. |
| Forecast affordability | P/2P/3P = 60/120/180M; total **360M**, plus DWH1 **40M**, upkeep Forecast 1/2/4M plus DWH1 0.7M per week. Final purchase needs **198M** including reserve. The 400M purchases leave 100M before rent/rerolls/upkeep/reserve, while W1–12 payroll alone costs **108M**; T337 median failed rerolls cost another **127.5M**. Finite opening sales do not make this an ROI experiment. |

### Candidate values and replay boundary

Every value below is a **game assumption, to measure**, not a market quote or a balance PASS. See the single T342 [decision record](decisions.md#t342-candidate-record--high-tier-affordability-2026-12-05). A uniform tier-3 P of 20M avoids fitting only SCM; halved high-tier upkeep reduces the recurring Q06 burden without raising effects. All unchanged tier-1/2 prices/fees and shop rules retain their original values.

| Family | P old → candidate (M VND) | Purchases 1★ / 2★ / 3★ (M VND) | Cumulative 3★ old → candidate (M VND) | Weekly 1★ / 2★ / 3★ fee old → candidate (M VND) |
|---|---:|---|---:|---|
| SCM | 35 → 20 | 20 / 40 / 60 | 210 → 120 | 0.7/1.4/2.8 → 0.35/0.7/1.4 |
| DWH | 40 → 20 | 20 / 40 / 60 | 240 → 120 | 0.7/1.4/2.8 → 0.35/0.7/1.4 |
| RPA / iPaaS | 35 → 20 | 20 / 40 / 60 | 210 → 120 | 0.6/1.2/2.4 → 0.3/0.6/1.2 |
| SOC/SIEM | 35 → 20 | 20 / 40 / 60 | 210 → 120 | 0.4/0.8/1.6 → 0.2/0.4/0.8 |
| AI Forecast | 60 → 25 | 25 / 50 / 75 | 360 → 150 | 1/2/4 → 0.5/1/2 |

Forecast3+DWH1 purchases fall **400M→170M**, leaving another **230M** for search/operations; SCM3 purchases fall **90M**. Fees, rerolls, payroll and rent still cost cash, so this is not a guarantee of success/payback.

- New opt-in export: `betaTechT342` in `packages/content/src/beta-tech.ts`. Legacy `betaTech`, S3 and registered `loadContent('an-phu-beta')` remain byte-for-byte equivalent; tests retain their original price fixtures. No content/package version, engine, contracts, loader/export wiring or goldens are changed.
- `beta-tech-timing --catalogue baseline|t342` selects an experiment-only catalogue (default `t342`); manifest includes selection and effective content hash. Outputs default to `results/beta-tech-timing/<catalogue>/`. It does not register a playable content version. Coordinator must approve/version/wire the candidate before deployment.
- The shop contract freezes odds/focus/reroll/gates as literals. None is loosened here. Effects, family prerequisites, tiers, product/vendor matrix and capacity stay unchanged.

### B-2 measurement definition and limit

`beta-tech-value` retains paired 52-week seeds, eight participants, four sampled seats and identical baseline 100/14 operations. It buys/equips DMS1 once in W1; **no paid DMS controls are used**. Strict paired cumulative P&L delta > 0 counts as a win; ties stay in the denominator. Report Wilson 95% CI **per seat**, not 12 correlated seat observations as 12 independent seeds. A profit comparison is labeled explicitly; it is not a canonical-score gate result.

Tier-1 payback is the first week cumulative paired P&L since purchase covers actual capitalized acquisition payments. Fees are already inside P&L and are not subtracted again. Purchase week is elapsed 0; following week elapsed 1. Never-paid runs remain right-censored at W52; report paid n/N, censored n and full-cohort arithmetic median only when its middle order statistic(s) are observed, otherwise `n/a`. Do not report the median of successful paybacks alone as the gate's median.

The trial is a **negative/holding control, not a useful-tech B-2 acceptance trial**. Changing only high-tier economics cannot rescue an arm owning only unchanged DMS1. A benefit-using policy and shared-runner candidate-content injection need their owner's change; no engine benefit or free-money effect is fabricated.

### Three-seed baseline evidence

Completed baseline: `npm run experiment -w packages/test-harness -- beta-tech-timing --seeds 3 --catalogue baseline` → **3 seeds / 24 runs, exit 0**, 909,244 ms. Seeds **1,2,3**; Node **v25.0.0**, contracts **0.12.8**, checkout **29fdf90** plus the T342 working changes, logit-v3 / stateRules v2 / neutral / integer, events/risks off. Effective baseline content SHA-256 `4ca00f209395ddd78943137ce5a5394b5d5819c4c43b55c036870aca3dcbc8e7`. Artifacts: `packages/test-harness/results/beta-tech-timing/baseline/{rows.csv,summary.json,manifest.json}`.

| Family | Arm | Reached 3★ | Success week median / p90 | Abandoned | Median rerolls / spend until outcome |
|---|---|---:|---|---:|---|
| DMS | Focused | 3/3 | 10 / 10 | 0/3 | 2 / 10M |
| DMS | Unfocused | 3/3 | 10 / 11 | 0/3 | 7 / 35M |
| ERP | Focused | 3/3 | 10 / 10 | 0/3 | 2 / 10M |
| ERP | Unfocused | 3/3 | 12 / 13 | 0/3 | 12 / 60M |
| SCM | Focused | 1/3 | 11 / 11 | 2/3 | 50 / 250M |
| SCM | Unfocused | 0/3 | n/a | 3/3 | 50 / 250M |
| Forecast | Focused | 0/3 | n/a | 3/3 | 35 / 175M |
| Forecast | Unfocused | 0/3 | n/a | 3/3 | 35 / 175M |

The raw rows isolate a **first-copy search bottleneck**, not merely upgrade pricing: SCM seeds 2 and 3 stop W22 with **zero ownership/payments**, **50 rerolls / 250M**, and ending cash **34,591,600 VND** (below 35M+18M next-purchase reserve). Focus cannot act before ownership. Seed 1 reaches W11 focused but stops W15 at 2★ unfocused. Forecast's three focused baseline failures end at 1★: seeds 1 and 3 stop W21 with **14,791,600 VND**, seed 2 stops W18 with **113,291,600 VND**; each paid **100M** for DWH1+Forecast1. Their next purchase needs **138M** including reserve. This explains why cheaper upgrades alone cannot guarantee most-seed midmatch reachability; odds/first-copy controls would require a contract-owner decision.

### Three-seed candidate comparison

Candidate: `npm run experiment -w packages/test-harness -- beta-tech-timing --seeds 3` → **3 seeds / 24 runs, exit 0**, 1,315,238 ms. Same seeds, configuration and timing-source SHA-256 `663900ec9a73e711b79574c09a5877e5069ca105ad0442a6a73044324907c1ef` as baseline. Candidate effective content SHA-256 `81bdf4b80a01c1dd71f40554d99ece6ba40cfff18ededf3f28ed911be3778163`. Artifacts: `packages/test-harness/results/beta-tech-timing/t342/{rows.csv,summary.json,manifest.json}`. These uncommitted working-tree measurements are identified by effective hashes, not the base Git SHA alone.

| Family / arm | Reached 3★ baseline → candidate | Success week median/p90 baseline → candidate | Abandoned baseline → candidate | Median reroll spend baseline → candidate |
|---|---|---|---|---|
| DMS focused | 3/3 → 3/3 | 10/10 → 10/10 | 0/3 → 0/3 | 10M → 10M |
| DMS unfocused | 3/3 → 3/3 | 10/11 → 10/11 | 0/3 → 0/3 | 35M → 35M |
| ERP focused | 3/3 → 3/3 | 10/10 → 10/10 | 0/3 → 0/3 | 10M → 10M |
| ERP unfocused | 3/3 → 3/3 | 12/13 → 12/13 | 0/3 → 0/3 | 60M → 60M |
| SCM focused | 1/3 → 1/3 | 11/11 → 11/11 | 2/3 → 2/3 | 250M → 255M |
| SCM unfocused | 0/3 → 0/3 | n/a → n/a | 3/3 → 3/3 | 250M → 255M |
| Forecast focused | 0/3 → 1/3 | n/a → 17/17 | 3/3 → 2/3 | 175M → 180M |
| Forecast unfocused | 0/3 → 0/3 | n/a → n/a | 3/3 → 3/3 | 175M → 190M |

All 12 DMS/ERP raw rows match baseline exactly, including cash, purchases, upkeep and rerolls: no low-tier speedup is observed. Forecast seed 2 now reaches focused 3★ at W17 after **170M** purchases (DWH1 included), **115M** rerolls and **6M** upkeep, ending with **49,091,600 VND**. The same seed remains unfocused 1★ and abandons W22. Focused Forecast seed 1 abandons W22 at 1★; seed 3 reaches 2★ before abandoning W21. The small sample supports an affordability improvement, not a population-rate or B-3 PASS.

**Tier-3 target is not met:** SCM seeds 2 and 3 still never find the target; they now abandon W23 after **51 rerolls / 255M**, zero purchases and **18,491,600 VND** ending cash. Seed 1's focused W11 success costs **120M** purchases instead of 210M and ends with **194,241,600 VND** instead of 101,791,600. Lower prices help owned upgrades but buy only one extra failed search in the other seeds. Stop here rather than changing literal-constrained shop rules or overfitting three seeds: request coordinator/contracts review of first-copy availability/search rules, then repeat at 20+ seeds. No candidate production adoption or gate acceptance is claimed.

### Three-seed value-control results

Baseline command `npm run experiment -w packages/test-harness -- beta-tech-value --seeds 3` produced completed artifacts after its wrapper's 600-second timeout (child reported **696,144 ms**); do not count that wrapper as exit 0. Final rerun `npm run experiment -w packages/test-harness -- beta-tech-value --seeds 3 --threads 4 --output-dir results/beta-tech-value/after` completed **24 matches, exit 0**, **1,432,113 ms**. Baseline `results/beta-tech-value/rows.csv` and rerun `results/beta-tech-value/after/rows.csv` are byte-identical: both SHA-256 `eedbaaa085effc3b9f56e6bf89801540c74ce63e03c8355660851292e8cc4dfa`. The extended summary therefore measures the same saved outcomes before/after, not a changed-policy treatment.

Both value runs use the **registered baseline catalogue**, effective content SHA-256 `4ca00f209395ddd78943137ce5a5394b5d5819c4c43b55c036870aca3dcbc8e7`; the shared value runner cannot select `betaTechT342` within this task's ownership. High-tier tuning does not change DMS1 economics, and neither arm buys high-tier tech. This is a confirmed unchanged holding-control comparison, **not a full candidate-versus-baseline B-2 test**.

| Seat | Median paired annual profit delta, before → after (VND) | Median terminal cash delta, before → after (VND) | Profit wins, before → after | Wilson 95% CI, each run | Paid back by W52, each run | Full-cohort median payback |
|---|---|---|---|---|---|---|
| industrial-C01 | −20,400,000 → −20,400,000 | −39,150,000 → −39,150,000 | 0/3 → 0/3 | [0.0000, 0.5615] | 0/3 | n/a; 3 censored |
| residential-C02 | −20,400,000 → −20,400,000 | −39,150,000 → −39,150,000 | 0/3 → 0/3 | [0.0000, 0.5615] | 0/3 | n/a; 3 censored |
| central_market-C03 | −20,400,000 → −20,400,000 | −39,150,000 → −39,150,000 | 0/3 → 0/3 | [0.0000, 0.5615] | 0/3 | n/a; 3 censored |
| new_urban-C04 | −173,768,140 → −173,768,140 | −166,203,252 → −166,203,252 | 0/3 → 0/3 | [0.0000, 0.5615] | 0/3 | n/a; 3 censored |

Every seat's median acquisition is **18,750,000 VND**, median 52-week fees **20,400,000 VND**, with no profit ties. The first three seats' profit/cash deltas equal fees / (fees+acquisition); the fourth shows additional adverse operating divergence, not a paid-control benefit. The per-seat point estimate remains **0%**, not nearer 55–70%, and no observed median supports the ≤6-week payback target. With only three seeds, the wide intervals are diagnostic only. Full B-2 acceptance remains blocked on a benefit-using paired policy/runner change; making an unused DMS free would not establish its value.

### Verification and coordinator follow-up

Local targeted checks:

```text
npm test -w @tc/content
Test Files  15 passed (15)
     Tests  227 passed (227)

npm test -w @tc/test-harness -- test/beta-tech-timing.test.ts test/beta-tech-value.test.ts test/beta-experiments.test.ts
Test Files  3 passed (3)
     Tests  41 passed (41)

npm run typecheck
exit 0
```

Initial concurrent timing/value experiment wrappers hit their 600-second limits, and initial CLI-test runs timed out under contention; the unchanged tests passed on retry. Completed output artifacts must be distinguished from wrapper exit status. No full harness, engine suite or golden regeneration was run; no golden failure is observed in the allowed tests, not a claim that the golden suite passed.

After coordinator commit/push, replace `MERGED_SHA` with that published revision. Commands below are **handoff only, not executed by T342**. Kaggle clones the published commit, so dirty local changes are not included. Same seeds 1–20, four family targets and effective policies must be retained for comparison:

```sh
python scripts/kaggle/run_kaggle.py push --ref MERGED_SHA --label t342-base --cmd "npm run experiment -w packages/test-harness -- beta-tech-timing --seeds 20 --catalogue baseline"
python scripts/kaggle/run_kaggle.py push --ref MERGED_SHA --label t342-timing --cmd "npm run experiment -w packages/test-harness -- beta-tech-timing --seeds 20 --catalogue t342"
python scripts/kaggle/run_kaggle.py push --ref MERGED_SHA --label t342-value --cmd "npm run experiment -w packages/test-harness -- beta-tech-value --seeds 20 --threads 4"
```

The last command confirms the DMS1 holding control only. A useful-tech B-2 trial still needs competent, benefit-using paired policies, score/profit definitions, candidate-content routing and the required larger confirmation stage. Tier-3 families beyond SCM, security value, operating-company affordability, max-vs-one reroll dominance and full 52-week ROI remain unmeasured here.

## T345 — adopted prices and content-driven shop availability (2026-12-05)

This section supersedes T342's candidate-only boundary and `--catalogue t342` instructions above. T345 explicitly permits overwriting Beta content before live users exist. The [single T345 decision record](decisions.md#t345-adoption-record--content-driven-high-tier-availability-2026-12-05) records every old → new price, fee and tier weight as a **game assumption, to measure**, not a balance PASS.

### Effective content and replay

- `betaTech` / registered `an-phu-beta` now use the T342 lower high-tier prices and halved high-tier upkeep, plus optional `TechContent.shopTierWeightsByWeek`. The original full catalogue remains `betaTechBaseline` for experiment-only comparisons. `betaTechT342` is removed. Contracts package version is **0.12.9**; local `main` was 0.12.8 when checked.
- `shopTierWeightsByWeek` is an optional array of strict `{ fromWeek, weightsBps: [tier1, tier2, tier3, tier4] }` bands. Weeks are integers 1–52, first band W1, later bands strictly increasing; each weight is an integer 0–10000 and every band has a positive weight. Zero closes a tier; its first positive band unlocks it. No parse-time default field is inserted into old content; the shop falls back to the original exact `rules.tierWeightsByWeek` literals, without changing RNG calls or seeding. `betaTechS3` has no override; M1 remains without tech.
- Current bands: W1 **[7500,2500,0,0]**; W5 **[5500,3500,10000,0]**; W9 **[5500,3500,10000,5000]**; W13 **[3500,4000,10000,5000]**; W26 **[2000,3500,10000,5000]**. Tier 3 still opens W5, but gets more exposure; tier 4 opens **W9 instead of W13**. Focus still requires the exact owned product; the week-10 3★ gate, Forecast's equipped DWH/four completed observations, 25% focus/pity and 3×5M rerolls are unchanged.
- These are **relative weights normalized over eligible tiers**, not four independent percentages. Tier-1/2 weights/timing and all low-tier-only same-seed draws remain identical; their absolute probabilities in a mixed pool necessarily fall when high-tier probability increases. ACTIVE-slot draws remain unchanged. This interpretation is explicit for coordinator review; exact mixed-pool low-tier probability preservation plus increased high-tier probability is impossible for one categorical tier draw.
- Timing now accepts `--catalogue baseline|current`, default **current**. Its search gate reads the effective schedule, including W9 Forecast; the baseline arm uses original prices, upkeep and tier table. Default outputs remain separated under `packages/test-harness/results/beta-tech-timing/<catalogue>/`. Content/source hashes and seeds remain in each manifest. Generated evidence is ignored by git; no golden arrays are changed.

### Seeds 1–3: before / after timing

Both runs executed the required `npm run experiment -w packages/test-harness -- beta-tech-timing --seeds 3`, first before changes (default baseline), then after changes (default current). Each completed **3 seeds, 24 runs**, exit **0**. Same target SKUs (`fpt_dms`, `fpt_erp`, `fpt_scm`, `fpt_ai_forecast`), fixed industrial/C07 seat, empty opening portfolio, 52-week horizon, logit-v3, utility-v2 configuration, neutral capacity, integer prices, stateRules v2 and events/risks off. All timing is purchase week; median/p90 conditions on successes, never-reached runs remain in shares and until-outcome spending. Spend below is median paid rerolls until success/abandonment/censoring, not total acquisition or upkeep.

| Family / arm | Reached 3★ before → after | Success week median/p90 before → after | Abandoned before → after | Median rerolls before → after | Median reroll spend before → after (M VND) |
|---|---|---|---|---|---|
| DMS focused | 3/3 → 3/3 | 10/10 → 10/10 | 0/3 → 0/3 | 2 → 2 | 10 → 10 |
| DMS unfocused | 3/3 → 3/3 | 10/11 → 10/11 | 0/3 → 0/3 | 7 → 5 | 35 → 25 |
| ERP focused | 3/3 → 3/3 | 10/10 → 10/10 | 0/3 → 0/3 | 2 → 2 | 10 → 10 |
| ERP unfocused | 3/3 → 3/3 | 12/13 → 13/15 | 0/3 → 0/3 | 12 → 21 | 60 → 105 |
| SCM focused | 1/3 → 3/3 | 11/11 → 10/11 | 2/3 → 0/3 | 50 → 13 | 250 → 65 |
| SCM unfocused | 0/3 → 3/3 | n/a → 11/12 | 3/3 → 0/3 | 50 → 21 | 250 → 105 |
| Forecast focused | 0/3 → 3/3 | n/a → 14/15 | 3/3 → 0/3 | 35 → 14 | 175 → 70 |
| Forecast unfocused | 0/3 → 3/3 | n/a → 15/16 | 3/3 → 0/3 | 35 → 17 | 175 → 85 |

Focused SCM reaches 3★ at **W10/W11/W10** and Forecast at **W11/W14/W15**, so all three seeds necessarily acquired their first copy before mid-match; the runner does not separately log first-copy weeks. Unfocused SCM reaches **W11/W12/W11**, Forecast **W12/W16/W15**. The old default baseline, not T342's price-only candidate, is the measured before arm. This experiment combines availability and adopted economics; it does not isolate their causal contributions. Tier-1/2 focused 3★ timing is unchanged here, but the mixed-pool trade-off is visible: unfocused ERP median/p90 worsens **12/13→13/15** and reroll spend **60M→105M**. Do not describe low-tier mixed-pool draws or costs as identical.

Provenance: both manifests report checkout **e0d5bb2**, Node **v25.0.0**, contentVersion **an-phu-beta**, seeds **[1,2,3]**; the after-run includes the uncommitted T345 source/content changes, not a new committed snapshot. Before contracts **0.12.8**, effective content SHA-256 **4ca00f209395ddd78943137ce5a5394b5d5819c4c43b55c036870aca3dcbc8e7**, runner SHA-256 **e49404b035d6eb4b4133d18a3ba9fd5447904c1662d1f73c1c5a914fa60c7778**, elapsed **645050 ms**. After contracts **0.12.9**, effective content SHA-256 **a5351756f373595c742c14e1bf836c3a1349c0c916436f8796509564b73c0e92**, runner SHA-256 **7890fad5f43ae161bd71055b84c23286c3066425046433fdcdbac1023ed3a8f1**, elapsed **542115 ms**. Artifacts: `packages/test-harness/results/beta-tech-timing/{baseline,current}/{rows.csv,summary.json,manifest.json}`. The baseline foreground wrapper crossed 600 seconds, continued in the background and completed with exit 0; there was no duplicate baseline run.

### Verification scope and owner handoff

- Contracts: `npm test -w @tc/contracts` → `Tests 612 passed, 0 failed, 0 skipped; 26 files; 0 errors`. Includes absent-field old literal defaults, strict schedule validation and the 0.12.9 release assertion. The first run found the old release assertion plus an overstrict raw object-key-order assertion in the new test; both were corrected before the passing rerun.
- Content: `npm test -w @tc/content` → `Test Files 15 passed (15); Tests 228 passed (228)`. Tests pin adopted economics, unchanged effects/vendors/products/low-tier economics, the new schedule and absent-field S3/baseline content.
- Shop and existing tech regressions: `npm test -w @tc/sim-core -- test/tech*.test.ts test/tech/shop.test.ts test/tech-capacity.test.ts test/tech-dms.test.ts test/tech-equipment.test.ts test/tech-erp.test.ts test/tech-hrms.test.ts test/tech-inventory.test.ts test/tech-lifecycle.test.ts test/tech-platform.test.ts test/tech-roi.test.ts test/tech-round.test.ts test/tech-supply.test.ts test/tech-vendor-applicability.test.ts test/tech-vendors.test.ts` → `Test Files 14 passed (14); Tests 536 passed (536)`. On this Windows invocation the literal glob alone did not select the top-level files, so they were named explicitly. New tests cover deterministic seeded schedule draws, same-seed low-tier-only/S3 parity through all 52 weeks, and ownership/history/DWH/star gates under the earlier tier-4 opening.
- Existing M1 pinned hashes: `npm test -w @tc/test-harness -- test/conformance.test.ts -t "ERROR golden-(default|logit-v1) seed=1 "` → `Test Files 1 passed (1); Tests 2 passed | 310 skipped (312)`. These are the seed-1 default/logit-v1 12-week legacy golden sequences; not the full golden pack. No golden failure was observed in this selected run. The coordinator must run/reconcile Beta/tech 52-week goldens against the intentionally changed Beta content; those heavier cases were not run here.
- **Blocked outside ownership:** `npm test -w @tc/test-harness -- test/beta-tech-timing.test.ts` → `Test Files 1 failed (1); Tests 2 failed | 5 passed (7)`. The two stale options/CLI tests still expect default `baseline` and accept `t342` (lines 41–42, 126–130); the harness test owner must update them to default `current`, test `baseline` explicitly and reject `t342`. `npm run typecheck` exits **1**, solely at `packages/test-harness/test/beta-tech-timing.test.ts(42,29): TS2322: Type '"t342"' is not assignable to type '"baseline" | "current" | undefined'`. All other workspace typechecks complete successfully. T345 owns the runner, not that test file, so it is left unchanged.
- **Other owners:** NPC catalogue-search eligibility (`packages/sim-core/src/npc/tech-policy.ts:148`) and the UI odds display (`apps/web/src/screens/tech-shop/index.tsx:171`) need `shopTierWeightsByWeek ?? rules.tierWeightsByWeek`. The UI must also normalize relative weights rather than treating each weight/100 as a probability, and distinguish full-pool weights from eligibility-conditioned odds. The shop itself applies the new schedule to both humans and NPCs, but NPC proactive search still treats Forecast as closed until W13. No dependencies or public contract-index exports are needed; `betaTechBaseline` is a new direct-module export used only by the timing runner. Coordinator synchronizes the lockfile for the explicit contracts patch bump.

### Kaggle follow-up (not executed locally)

After coordinator test/consumer fixes, commit and push, replace `MERGED_SHA` with that published revision. These are paired seeds **1–20**, not an S19/B-2/B-3 acceptance claim:

```sh
python scripts/kaggle/run_kaggle.py push --ref MERGED_SHA --label t345-base --cmd "npm run experiment -w packages/test-harness -- beta-tech-timing --seeds 20 --catalogue baseline"
python scripts/kaggle/run_kaggle.py push --ref MERGED_SHA --label t345-current --cmd "npm run experiment -w packages/test-harness -- beta-tech-timing --seeds 20 --catalogue current"
```

The fixed-seat buyer still has finite opening sales, no NPCs/replenishment/loans, two payrolls reserved and permanent abandonment; it measures first-copy search plus upgrade timing and affordability, not operating-company ROI, optimal policy, PvP balance or reroll dominance.

## T352 — real retention, process-loss, theft and workload consumers (2026-12-05)

The consumer gaps described in T352's T348 audit are now wired in `packages/sim-core/src/round.ts`, using existing `tech/platform.ts` and `tech/supply.ts` primitives and the previous-lock effect snapshot. This checkout had no appended T348 catalogue audit. The [single T352 decision record](decisions.md#t352-operating-consumer-record--optional-beta-bases-2026-12-05) records assumptions, accounting, validation, replay evidence and coordinator requests.

### Optional Beta operating bases — game assumptions, to measure

These are provisional gameplay inputs, **not researched rates or acceptance results**. They live in strict optional `Content.techOperatingBases`; only `an-phu-beta` supplies them. Missing object preserves historical behavior, including fully retained reorder requests and zero additional stock/admin costs. No parse defaults or saved-state migration are introduced.

| Content field | Beta value / units | Real consumer and rationale |
|---|---|---|
| `repeatOrderRetentionBps` | 9000 / 90% | Retained share of already allocated repeat GT reorder packs. Eligibility is a positive same supplier/outlet/SKU sale in the seam's trailing seven-day history; no new model or household-loyalty rule. Leaves room for the sourced CRM/VNG pp bonuses under the existing 95% ceiling. First trials and signed orders are unchanged. |
| `receivingProcessLossBps` | 50 / 0.5% | Small damage allowance on each received supplier PO. Floor the base packs, apply WMS, consume only the receipt lot and expense actual book value. The supplier invoice is not discounted. |
| `weeklyWarehouseTheftBps` | 20 / 0.2% | Small weekly share of usable warehouse packs, valued FEFO at book cost. Camera AI reduces this VND budget; only whole packs that fit are lost. No GT/owned shelf loss, expiry reduction or second revenue recognition. |
| `adminMinutesPerOrder` | 10 minutes | Incremental outsourced paperwork per supplier receipt, first positive GT shipment per order, and online dispatch. Split GT deliveries pay once. Workload reductions operate on seconds to retain sub-minute savings. |
| `variableAdminVndPerMinute` | 500 integer VND/minute | Converts reduced work into an eligible variable cost, 5,000 VND/order without tech. Existing admin-cost vendor reductions then compose separately. Fixed wages, recurring IT fees and TMS freight are untouched. |

These resolve the **consumer wiring**, not the measurement requirements of DR-T01/DR-T04/DR-T05. Their field names and units explicitly delimit the assumptions: process loss is receiving damage, theft is warehouse stock rather than shelf turnover, and paperwork is a variable outsourced cost rather than a reduction in employees' owed wages.

### Effects and caps retained

- CRM still adds **200/500/1000 bps**, and VNG still adds its highest eligible milestone. The 9000 base yields **9200/9500/9500** for CRM alone, bounded by allocated demand; no lost packs are redistributed to suppliers. No eligible repeat quantity means no retention benefit.
- WMS still reduces process loss **15/35/65%**, subject to its **75%** cap. At 2,000 received packs, ten base lost packs become **8/6/3** after final whole-pack flooring.
- Camera AI still reduces theft **20/45/80%**, with its distinct **85%** cap. At 10,000 equal-cost stored packs, twenty base lost packs become **16/11/4**. Partial-lot cost remainders stay with the remaining inventory.
- RPA still reduces workload **10/25/50%**; the per-order variable charges become **4,500/3,750/2,500 VND** before independent admin-cost vendor discounts. FPT workload stacks compose by remaining fractions, not by adding percentages. Neither lowers payroll. Admin costs use the existing `logistics` account under cause `tech.admin.variable`, outside the TMS freight base.
- All effects retain the existing equipment/suspension/applicability/prerequisite gates and frozen-week timing. Cloud infrastructure and iPaaS latency still need their own real host bases; no generic zero base was replaced with a fabricated effect. No magnitudes, prices or caps change.

### Evidence and replay boundary

`test/t352-tech-consumers.test.ts` covers all three stars of each family, fixed-seed money/inventory direction, deterministic JSON/schema replay, balanced entries and cash/AP/inventory reconciliation, capped repeat retention, unchanged first trials and signed repeat orders, VNG retention stacks, FPT workload/MISA variable-admin discounts, once-per-order partial-shipment paperwork, successful-only online paperwork, unpaid admin obligations, no-catalogue costs, frozen/benched/suspended effects, full receipt invoices and theft lot eligibility/remainders. `content/test/tech-operating-bases.test.ts` covers strict integer/range validation, completeness and absence of legacy defaults.

- Focused consumer + explicitly listed tech/shop regressions: **Test Files 15 passed (15); Tests 566 passed (566)**, including 30 T352 cases. The literal Windows `test/tech*.test.ts` filter alone selects no top-level tech files, so they were additionally named explicitly. Existing `t240-channels-round` / `t248-channels` integration regressions: **Test Files 2 passed (2); Tests 47 passed (47)**.
- Content: **Test Files 16 passed (16); Tests 230 passed (230)**, exit 0; Vitest also emitted a fork-worker shutdown timeout for `an-phu-beta.test.ts` after the passing summary. Root `npm run typecheck`: **exit 0**.
- Existing seed-1 default/logit-v1 legacy goldens: **Test Files 1 passed (1); Tests 2 passed | 310 skipped (312)**. Existing M1 12-week scoring snapshot passes unchanged in the paired snapshot run below.
- Running both existing scoring snapshots: **Tests 1 failed | 1 passed (2); Snapshots 1 failed**. The sole mismatch is `scoring-v1-replay an-phu-beta seed=316 week=12`, expected because registered Beta now pays these optional costs. No snapshot or golden array was edited. Harness 52-week `beta-golden`/`tech-golden` seed 1–3 arrays are also expected to change; heavy runs/regeneration remain coordinator work.
- These are **gross consumer-benefit direction tests**, using already-owned equipment in the final operating week to isolate the consumer; they are not proof that savings cover acquisition or upkeep. T353 owns the benefit-using buyer; the coordinator owns paired ROI/balance confirmation.
- New root exports: **none**. The proposed optional content schema needs coordinator adoption and the requested contracts patch **0.12.10→0.12.11** (including release assertion/lockfile), left to the coordinator under BETA-COMMON's ownership rule.

## T348 — active-app cost candidate and effect-consumer stop (2026-12-05)

### Cost / return audit

This supersedes only current Beta's DMS/ERP/HRMS economics, not the historical source tables, T342/T345 evidence or T345's availability schedule. All candidate values are **game assumptions, to measure**, not researched software prices or B-2 acceptance. Prices below are shop base P; upgrades still cost P/2P/3P, cumulative 3★ spend 6P (6.25P if the first copy is direct at 125%). Fees are 1★/2★/3★, in **M VND per week**. The paired rows expose portfolio acquisition/fees, not product IDs or separate labour/spoilage/freight ledger buckets: the KPI column is a verified consumer map, **not measured causal family ROI**.

| Family / tier | Base P before → candidate (M VND) | Weekly fees before → candidate (M VND) | Current techPlayer use / return boundary |
|---|---:|---|---|
| DMS / 1 | 15 → 3 | 0.4/0.8/1.6 → 0.04/0.08/0.16 | Buys/upgrades; 1★ assigns existing sales staff to one funded expansion; 3★ can sign an exclusive. Reach/order allocation can improve or harm throughput and stock-outs. No automatic price, labour or freight-rate gain; no paid pricing/marketing policy is used. |
| ERP / 2 | 25 → 5 | 0.6/1.2/2.4 → 0.06/0.12/0.24 | Full arm only: supplier-credit POs at unchanged suppliers/quantities and credit limits; 3★ cash floor. Liquidity, not cheaper stock/freight or faster supply. Most 2★ permissions are unused. |
| HRMS / 1 | 15 → 3 | 0.4/0.8/1.6 → 0.04/0.08/0.16 | 2★ training can improve labour capacity after downtime/cost. 1★ merely makes home-region hires explicit: ordinary home hiring already works without it, so no incremental wage/productivity benefit is established in tech1. 3★ leadership/automation is unused. |
| CRM / 1 | 15 → 15 | 0.3/0.6/1.2 → unchanged | Bought in both arms (upgrades in full). **Retention has no production consumer**, despite GT granting applicability. No D2C opening policy. Stop: do not make this inert purchase free or inflate an unused coefficient. |
| WMS / 2 | 20 → 20 | 0.5/1/2 → unchanged | Not purchased. Pick capacity has a live consumer if equipped and binding; process-loss base is zero in round integration. Not an expiry-spoilage reduction. |
| TMS / 2 | 20 → 20 | 0.5/1/2 → unchanged | Not purchased. A live consumer reduces variable GT freight only; does not reduce fixed freight or lead time. |
| Camera AI / 2 | 20 → 20 | 0.3/0.6/1.2 → unchanged | Not purchased; theft primitive has no production platform caller/positive loss base here. No measured spoilage benefit. |
| SCM / 3 | 20 → 20 | 0.35/0.7/1.4 → unchanged | Not purchased; supplier-delay risk effect cannot establish returns in this policy. |
| DWH / 3 | 20 → 20 | 0.35/0.7/1.4 → unchanged | Not purchased; policy does not read entitled multiweek information. |
| BI / 2 | 25 → 25 | 0.5/1/2 → unchanged | Not purchased; policy does not consume diagnoses; information is not an automatic operating buff. |
| AI Forecast / 4 | 25 → 25 | 0.5/1/2 → unchanged | Not purchased; no forecast-using policy, DWH/history prerequisites remain. |
| RPA / 3 | 20 → 20 | 0.3/0.6/1.2 → unchanged | Not purchased; no wage refund and no positive variable-admin cost/workload saving is measured here. |
| Cloud / 2 | 25 → 25 | 0.5/1/2 → unchanged | Not purchased; no D2C infrastructure exposure or IT-capacity purchases in this policy. |
| iPaaS / 3 | 20 → 20 | 0.3/0.6/1.2 → unchanged | Not purchased; no usable data-sync policy/model return in this run. |
| Anti-DDoS / 1 | 10 → 10 | 0.15/0.3/0.6 → unchanged | Not purchased with risks off; no defense return measured. |
| WAF / 1 | 10 → 10 | 0.15/0.3/0.6 → unchanged | Not purchased with risks off; no defense return measured. |
| EDR / 2 | 20 → 20 | 0.2/0.4/0.8 → unchanged | Not purchased with risks off; no defense return measured. |
| Backup/DR / 2 | 20 → 20 | 0.2/0.4/0.8 → unchanged | Not purchased; no modeled ordinary data-loss/active-risk return measured here. |
| NGFW / 2 | 20 → 20 | 0.2/0.4/0.8 → unchanged | Not purchased with risks off; no defense return measured. |
| SOC/SIEM / 3 | 20 → 20 | 0.2/0.4/0.8 → unchanged | Not purchased with risks off; no recovery-time return measured. |

No direct expiry-spoilage reduction exists in this portfolio. Higher throughput can change expiry, labour expense and total freight indirectly; those movements are not separable from aggregate BetaRow. Realised-price changes can be sales-mix effects: both arms keep index 10000 and use no SKU/region/segment pricing commands. No family-level numerical return is invented from the paired portfolio delta.

Evidence: `tech-player.ts:65–83` filters purchases to ACTIVE plus applicable tier-1 passives; `:91–145` lists used controls. `tech/platform.ts:95–99` requires an actual repeat-customer base; repository references to `applyPlatformEffects` are its definition and tests only. `round.ts:166–170` initializes process/theft/workload bases to zero. TMS's GT freight consumer is at `round.ts:1109–1118`; WMS pick at `:983–984`. Active feature lists are fixed by `contracts/src/tech.ts:24–39,104–120`: adding a passive multiplier to an ACTIVE family is not content-only tuning.

### Candidate rationale and replay boundary

- One common ACTIVE adjustment, not seat-specific fitting: **P ÷ 5; every weekly fee ÷ 10**. DMS/HRMS direct first purchase **18.75M→3.75M**, ERP **31.25M→6.25M**; shop cumulative 3★ DMS/HRMS **90M→18M**, ERP **150M→30M**. This reduces capital crowd-out and the fee burden of retaining mostly unused higher-star permissions; it does not manufacture operating benefits. The aim is a six-week tier-1 return and 55–70% full-plan wins, **not a promise those targets are reachable with this policy**.
- No effect magnitude changes: the only passive bought in this risk-off run is CRM, whose retention consumer is missing. Stop at that boundary and request engine-owner integration rather than increasing an inert vector. All passive prices/fees/effects, including security and unpurchased tier-2 families, stay positive/unchanged. HRMS1's policy-value gap also remains explicit.
- T345 tier-3/4 prices/fees, all availability weights, focus/gates/rerolls/capacity, products, vendors and permissions remain unchanged. No engine, contract, policy, dependency, package version or golden array changes.
- `betaTechBaseline` keeps the original full catalogue. `S3_FAMILIES` now explicitly selects the same original rows from it, preserving **byte-equivalent S3** rather than accidentally inheriting Beta tuning. Current registered `an-phu-beta` inherits the candidate under T345's pre-live content-overwrite exception; coordinator owns final adoption/versioning/golden regeneration. Old externally pinned Beta saves must continue using their original pinned content, not this changed source definition.
- Callers/fixtures audited before editing: `beta-tech.ts` → `an-phu-beta.ts`/loader → shared Beta runner and timing `current`; `beta-tech.test.ts` pins economics, effects, schedule and S3. `beta-risk.test.ts` only references family names. Tech-player and value-summary tests remain unchanged and are rerun. Public exports are unchanged; no coordinator export wiring is needed.

Before/after measured rows, provenance, uncertainty, verification and the paired 20-seed Kaggle handoff are in [tech-value-smoke.md](tech-value-smoke.md#t348--content-only-active-app-cost-candidate).
