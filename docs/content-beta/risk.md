# Beta risk content draft

| Convention | Value |
|---|---|
| Sources | [GDD v1.3](../Thuong_Chien_Online_GDD_TDD_v1.3_Final.md) §7.5, §8.4 and §15; supporting background-risk/resolve rules §7.3–7.4 |
| Scope | Abstract game-state incidents only; no real network actions, addresses, or technical attack procedures |
| Units | All money below is integer VND; bps values are copied from YAML, 10,000 bps = 100% |
| Status | Seed values for calibration, not measured incident probabilities; missing values are `to measure` |
| Counts | 4 disruption cards; 4 hazard definitions; inventory insurance is a policy, not a fifth event |
| Field names | Preserve §15 `risk`, `risk.disruption`, `hazards`, `hazards.inventory_insurance` keys as draft labels; existing `ContentSchema` has no typed risk/hazard/insurance fields |

## Disruption cards — 4 rows

All unlock at round 8 subject to scenario enablement. Card IDs are exactly §15 `risk.disruption.cards` (1541–1545). Target conditions, primary/secondary counters and impacts come from §7.5:681–688, not inferred from card names.

| Card ID | Display name / English description | Target must have | Unlock | `cost_vnd` | Undefended effect | Duration | `recovery_fee_vnd` | Main / secondary defense | Sources |
|---|---|---|---|---|---|---|---|---|---|
| channel_jam | Gây nghẽn kênh số / Digital-channel jam | D2C web OR DMS ≥1★ order portal (`digital_order_channel`) | Round 8 | 6,000,000 | Digital order throughput −60% (`throughput_cut_bps=6000`); other channels unaffected by this description | 2 days | 12,000,000 | Anti-DDoS / Cloud | §7.5:683; §15:1542 |
| web_break | Phá cổng web / Web-portal disruption | D2C web (`d2c_web`) | Round 8 | 6,000,000 | Web accepts no new orders; treatment of in-flight orders: to measure | 2 days | 12,000,000 | WAF / SOC | §7.5:684; §15:1543 |
| malware | Cài mã độc / Abstract malware incident | Any company (`any`, business workstations) | Round 8 | 8,000,000 | Admin and warehouse order-processing capacity −50% (`capacity_cut_bps=5000`) | 3 days | 18,000,000 | EDR / SOC, Backup | §7.5:685; §15:1544 |
| data_lock | Khóa dữ liệu / Data interruption | At least one vendor app ≥1★ (`vendor_app`) | Round 8 | 12,000,000 | Vendor apps temporarily use free 0★ manual mode; automatic policies off | 3 days (`manual_mode_days`) | 30,000,000 | EDR reduces success probability; Backup/DR reduces loss | §7.5:686; §15:1545 |

## Card rules and shields

| Draft field / rule | Seed value | Source |
|---|---|---|
| `enabled_from_round` | 8 | §7.5:679,692; §15:1531 |
| Match-length applicability | 12-week match: scenario-enabled; Tutorial/Casual have a Peace switch; explicit defaults for each Beta mode/length: to measure | §7.5:692; §15:1532 |
| `base_success_bps` | 7000 (70%), before correct-type prevention | §7.5:688; §15:1533 |
| Defense computation | Equipped defense at start of resolve; buying in the attacked week is too late. Only correct threat counters apply; prevention and impact/recovery are different stages | §7.5:688,697; §7.4:675 |
| `attacker_cooldown_rounds` | 3; at most one card each 3 rounds | §7.5:693; §15:1534 |
| `attacker_spend_cap_bps_of_cash` | 1000 = 10% opening-round cash; refundable excess cards do not establish spending-order precedence | §7.5:693; §15:1535 |
| `max_impact_incidents_per_target_per_round` | 1 | §7.5:694; §15:1537 |
| `target_shield_rounds` | 2 after each successful incident; exact inclusive timing: to measure | §7.5:694; §15:1536 |
| Excess targeting | Extra cards against same target refunded by a rule published before lock; ordering/refund algorithm: to measure | §7.5:694 |
| `impact_cap_bps_of_weekly_volume` | 2500 = 25% weekly output of affected part, not whole-company output by default | §7.5:695; §15:1538 |
| Cash/solvency floor | An incident must not pull cash below mandatory weekly obligations; no direct bankruptcy from one card. Fee/loss/fine priority: to measure | §7.5:695 |
| Attacker payment | Pay even on failure; victim loss is not transferred to attacker | §7.5:696 |
| Public defense bands | Thin / Medium / Thick (`thin`, `medium`, `thick`); count/star thresholds: to measure; exact SKUs hidden | §7.5:698; §15:1540 |
| Trace chance | Base 10%; target SOC/SIEM changes it to 30/50/70% at 1/2/3★ (`base_bps=1000`, `soc_bps_by_star=[3000,5000,7000]`) | §7.5:699; §15:1539 |
| Trace fine / reputation | Fine = 3 × card cost paid to system; outlet trust penalty lasts 2 weeks; penalty magnitude and trace-on-failure behavior: to measure | §7.5:699; §15:1539 |
| Immune targets | Insolvent, currently shielded, or lacking the card's exposure condition | §7.5:700 |
| NPC targeting | Same rules; score = expected damage × market overlap × rank distance; no preference for human seat. Numeric aggression/defense-band/cash-buffer functions: to measure | §7.5:702 |
| Defense effects | Family/star effect parameters and vendor synergies: [tech-catalog.md](tech-catalog.md); do not convert impact mitigation into prevention | §7.5:688; §7.4:675 |

§7.5:688 loosely describes multiplying success by defense, but §7.4 separates prevention from mitigation: Anti-DDoS is an impact counter, WAF/EDR are probability counters. Exact typed mapping for every secondary defense remains `to measure`, not a license to apply every counter twice.

## Hazards and DC incidents — 4 rows

IDs and YAML numbers follow §15 `hazards.events`:1555–1559. Qualitative impacts and countermeasures follow §8.4:747–752.

| Event ID | Scope / eligibility | Duration | Undefended effects | Non-technology response | Technology response | Unspecified numeric inputs | Sources |
|---|---|---|---|---|---|---|---|
| storm_flood | One region or one route; all companies there, including NPCs | 2–4 days | Route capacity −50% (`route_capacity_cut_bps=5000`); some GT outlets close; advance pantry buying; affected cohort wallets lower for 1–2 weeks afterward | Deliver early, outlet safety stock, alternate warehouse/route | No mandatory technology counter | Closure share/duration, pantry increase, wallet decrease, affected route weights: to measure | §8.4:749; §15:1556 |
| warehouse_flood | Company warehouse in affected region | to measure | Lose at most 15% warehouse inventory value (`inventory_loss_cap_bps=1500`), subject to global event cap | Insurance, split stock between warehouses, one-time elevated storage | No mandatory technology counter | Damage distribution, duration, elevation cost/effect: to measure | §8.4:750; §15:1557 |
| power_outage | One region; chilled/frozen C06/C14 affected | 1–2 days | Hour-dependent cold/frozen spoilage; owned stores reduce selling hours | Generator asset, reduce cold stock before warning | No specific software counter in hazard row | Spoilage/hour, generator capex/fuel/capacity, lost trading hours: to measure | §8.4:751; §15:1558 |
| datacenter_outage | At least one vendor app ≥1★; no-vendor-app company immune | 1–3 days in manual mode | Vendor apps at 0★, automated policies off; order-processing capacity −40% (`order_capacity_cut_bps=4000`); D2C stops accepting orders | Manual operation preserves free basic apps | Backup/DR duration/loss reduction 30/60/90% by star; Cloud further reduces outage time, coefficient: to measure | DC event weight/rate, separate recovery fee, Cloud time reduction and whether outage must fall inside storm window: to measure | §8.4:752,760–762; §15:1559 |

Backup/DR's §8.4 duration language is broader than §15 `data_loss_reduction_bps`; confirm typed duration scope with the coordinator. §15 Cloud's infrastructure-cost effect alone does not specify a recovery-time coefficient.

## Hazard rates, windows and safety caps

| Parameter | 12 weeks | 26 weeks | 52 weeks | Source |
|---|---|---|---|---|
| Public season | Optional Rainy Season scenario | One 6-week window per 26 weeks | A 6-week window in each 26-week block | §8.4:756–757; §15:1548–1549 |
| Event count target | Exactly 1 event in rounds 5–10 if scenario enabled | Expected 1–1.5 events/match | Expected 2–3 events/match | §8.4:757 |
| Per-week/type probability | to measure; no fabricated conversion from scenario count | to measure; expected total is not weekly hazard | to measure; expected total is not weekly hazard | §8.4:757; §15 omits hazard frequency weights |
| Calendar placement / region odds | to measure | to measure | to measure | §8.4:756 |
| Warning | 1 round ahead, 70% warnings become true events; false-negative rate and regional bands: to measure | Same | Same | §8.4:756; §15:1550–1551 |
| Early protection | Tutorial and first 3 rounds have no natural disasters | Same | Same | §8.4:757; §15:1552 |
| Major-event cooldown | No two major events on same company in 4 consecutive rounds | Same | Same | §8.4:758; §15:1553 |
| Direct-loss cap | 10% company net assets per event (`direct_loss_cap_bps_of_equity=1000`); negative/zero-equity treatment: to measure | Same | Same | §8.4:758; §15:1554 |
| RNG | Hazard stream separate from demand and cyber | Same | Same | §8.4:757 |
| Equal treatment | Same regional event affects every exposed company there; no NPC immunity | Same | Same | §8.4:758 |

## Background PvE incidents — not hazard-card probabilities

| Parameter | Seed / unresolved value | Source |
|---|---|---|
| `risk.weekly_base_hazard_bps` | 15 bps = 0.15% per exposed company-week, TOTAL across eligible threats, not per threat | §7.3:655; §7.4:675; §15:1527 |
| Exposure multiplier | 0.5–2×, capped; function by digital exposure/scale and cap details: to measure; no eligible exposure gives weight 0 | §7.3:655 |
| Eligible threat weights | to measure; allocate total hazard, do not sum another 15 bps for each type | §7.3:655; §7.4:667–669 |
| Probability context | GDD's ≈7.5% chance of ≥1 incident over 52 independent constant-p weeks is illustrative; not actual protected/exposure-varying match incidence | §7.3:655 |
| Early protection | Tutorial and rounds 1–3 exclude destructive incidents (`early_protection_rounds=3`) | §7.3:655; §15:1528 |
| Ordinary outage | 1–2 game days on affected channel; fees and per-threat impact distribution: to measure | §7.3:659 |
| Weekly capacity-loss cap | At most 30% unprotected | §7.3:660 |
| Direct financial cap | Proposed alternatives: <5% net assets OR 30% opening cash OR tier fixed cap; selected rule and cash=0/negative-equity treatment: to measure | §7.3:660 |
| Concurrent incidents | One active incident per company/threat; at most one major damaging event per 4 rounds (`pve_major_incident_cooldown_rounds=4`) | §7.3:661; §15:1529 |
| Resolve | Exposure-adjusted hazard → prevention → seeded roll → impact mitigation → duration recovery → financial caps; never charge lost revenue twice | §7.4:667–675 |

## Inventory insurance

| Policy field / rule | Seed | Source |
|---|---|---|
| Availability | Basic ERP 0★ action; no software purchase required | §8.4:759 |
| `weekly_premium_bps_of_inventory` | 30 = 0.3% average inventory value/week; averaging days, valuation basis and integer rounding: to measure | §8.4:759; §15:1560 |
| `payout_bps_of_cost` | 8000 = 80% cost basis of goods lost due to flooding or power outage | §8.4:759; §15:1560 |
| `payout_delay_days` | 14 = 2 weeks | §8.4:759; §15:1560 |
| Exclusions | Lost revenue not covered; no other covered peril established | §8.4:759 |
| Deductible / payout ceiling | to measure; not specified as zero/unlimited | §8.4:759 |
| Enrollment / lapse / cancellation | to measure; do not assume retroactive coverage | §8.4:759 |
| Cap and cash interaction | Order of loss cap, claim calculation, fee reservation and payout: to measure | §8.4:758–760 |

## Mode and timing decisions

| Decision | Source conflict / unresolved value |
|---|---|
| PvP scope | §7.5:706 calls human PvP S6; §15 `pvp.enabled=false` (1561–1562), while C01 task states full 52-week Beta. Card opponents can already be NPCs; this does not silently enable human matchmaking. User/coordinator must resolve the Beta PvP setting |
| Mitigation order | Duration reductions must affect duration-based costs once; do not multiply the resulting loss again. Recovery fees versus throughput loss and overlapping hazard/card caps need explicit buckets (§7.4:675; §8.4:760) |
| Risk vs current events | M1 `events.storm` is a market demand/capacity proxy (`an-phu-m1.ts:615–623`), not the complete §8.4 hazard system. Its T61 assumptions must not be substituted for missing Beta flood/power/DC parameters |

Open decisions: [gaps.md](gaps.md). Defense prices, recurring fees and effect tables: [tech-catalog.md](tech-catalog.md).
