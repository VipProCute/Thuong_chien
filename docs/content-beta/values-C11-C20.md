# V02 — Beta game-assumption values, C11–C20

Status: **proposed game inputs, not real Vietnamese market data and not balance acceptance**. Authored 2026-12-01 under [decisions.md](decisions.md) U07. Public anchors were collected in [research-anchors.md](research-anchors.md) on 2026-12-01; their promotional, proxy and confidence caveats still apply. No additional research, simulations or tests were run for this document.

Scope: all **30 goods in C11–C20** from [industries.md](industries.md). This document alone is V02's owner path; it neither changes executable content nor approves a contract. Decisions U01–U05 override the older unresolved wording in the industry/map/gap drafts.

## 1. How to read and encode the values

Every SKU joins its pack, price, supplier and demand rows below, plus the explicitly named profiles. A profile's one-line reason applies to **each inherited field**; there are no unspecified defaults. Numbers without a public observation are deliberately labelled **assumption**. GDD references mean the cited design rule, not evidence of a measured coefficient.

| Item | Chosen convention / value | One-line reason |
|---|---|---|
| Money | Integer VND **per sale pack**, including supplier `unitCostVnd`; no thousands-of-VND encoding | GDD §4.6/§15; same convention as M1 `wholesalePriceVnd`, `shelfPriceVnd` and supplier offers. |
| Quantities | Integer sale packs; one purchase occasion buys **1 sale pack** | assumption: keep M1 inventory/MOQ accounting; frequency below is expected pack purchases, not fractional physical inventory. |
| Standard units | Positive integer units **within the named use group only** | GDD §4.6:278; extend M1 servings/washes without making wipes replace diapers or floor cleaner replace dish soap. |
| Capacity | Positive integer abstract warehouse/transport units per sale pack, not measured liters or kilograms | assumption: scale from M1 single pack `capacityUnits=1`, laundry 800 g/2 kg/1 L = 2/4/2 and water six-pack = 4; charge bulky paper/diapers extra space. |
| Outlet markup denominator, B01 proposal | `outletMarkupBps = (retail − wholesale) / wholesale × 10000`; gross retail margin is `markup / (1 + markup)` | assumption: retain M1's implemented wholesale-based markup convention (C01/C06 1500, C07 900, C16 1800), not the ambiguous gross-margin derivation in research §2. |
| Retail calculation | At company price index 100%, use `floor(wholesalePriceVnd × (10000 + outletMarkupBps) / 10000)` | assumption: same integer floor as M1 `market/reorder.ts:shelfPrice`; all new pairs below are exact integer results. |
| Reference shelf price | A separate `shelfPriceVnd`, not supplier cost and not a guarantee of actual retail | assumption: retain M1's separate reference-price convention; C16 deliberately preserves its existing reference/retail mismatch, disclosed below. |
| Consumer β | Integer bps, 10000 = β1; effective values below, not an observed elasticity | assumption: use M1's tuned β8/9/10 scale, separately record the GDD C16 β2 seed; do not silently install β2 into the existing β10 model. |
| Supplier-split β | **25000** for every C11–C20 category | assumption: reuse M1 C06/C16 `supplierBetaBps=25000` as a neutral initial outlet supplier-choice setting, distinct from consumer β. |
| Shelf life | `expiryDays` from a newly supplied lot's game origin, unopened under required handling; no reset on resale | assumption: extend M1's lot expiry convention; these are gameplay limits, not food-safety/storage advice. |
| Storage | C14 `frozen`; C15 `fresh`; all other rows `ambient` | GDD §4.6/§15 category profiles; decisions U04 permits explicit frozen/fresh capabilities, never alias them to ambient/chilled. |
| Supplier offers | Exactly 3 finite-profile offers/SKU: cheap/slow, balanced, fast/expensive | GDD §4.6:278; costs/MOQs/lead times here are assumptions, not observed trade terms. |
| ID mapping | Use the stable IDs below; retain descriptive draft slugs only as crosswalks | decisions U02: `<categoryId>-<nn>`; M1 and its old IDs/content version remain untouched. |

### M1 comparison and C16 exception

Current M1 prices, expiry, packs, supplier costs and consumer β come from `packages/content/src/an-phu-m1.ts` (SKU rows 285–397, offers 399–443, cohorts 446–486). [seed-rationale.md](../seed-rationale.md) T57/T78 supersedes its older narrative rows. M1's wholesale-to-reference ratios do **not** establish the runtime outlet markup. At 18% markup the three C16 company retail prices are **29500 / 76700 / 44840**, while references remain **31000 / 80000 / 48000**. V02 preserves both rather than pretending they match; any alignment is a separate B01 coordinator/balance decision.

New categories use 18–25% wholesale markup (retail gross margin about 15.25–20%). New standard supplier costs at 72/76/80% of wholesale give company gross margins of 28/24/20% **before** wages, rent, logistics, spoilage and online fees; M1 water/yogurt start at 30%, laundry about 23–24%. These are compatible starting trade-offs, not proof of the GDD's 15–25% player-margin goal or equal sector profitability.

## 2. Packs, comparison groups, storage and shelf life — 30 rows

`U` = `pack.standardUnits`; `K` = `pack.capacityUnits`; each row gives one physical sale pack. Use-group labels are rationale keys, not new exports. Units may not be pooled across different groups even inside one industry. For C16, preserve M1's existing unit counts but distinguish detergent from softener. For C19, diaper size is an eligibility gate, not a price-per-piece substitute across sizes.

| Stable ID | Draft good ID | Sale pack / reason | Use group; unit; U / reason | K / reason | Storage / reason | Expiry days / reason |
|---|---|---|---|---|---|---|
| C11-01 | c11_canned_fish | 150 g can — anchor: research §1 `c11_canned_fish`, within 140–190 g | fish; 50 g; 3 — assumption: M1 C07 serving-style integer conversion, not meat/bean interchangeability | 1 — assumption: M1 single-pack footprint | ambient — GDD §4.6 C11 | 730 — assumption: pantry stock lasts longer than M1 noodles 180; use 4× rounded to M1's existing 730-day long-life horizon |
| C11-02 | c11_canned_meat | 200 g can — assumption: compact pantry meal, scaled from M1 noodle serving packs; no direct pack anchor | meat; 50 g; 4 — assumption: same counting increment as fish but separate use group | 1 — assumption: M1 single-pack footprint | ambient — GDD §4.6 C11 | 730 — assumption: same long-life pantry horizon as C11-01, not a sourced label |
| C11-03 | c11_canned_beans | 400 g can — assumption: family pantry pack, larger than the two protein cans; M1 multi-serving pack pattern | beans; 50 g; 8 — assumption: integer family servings, separate from fish/meat | 2 — assumption: M1 800 g laundry footprint is a conservative handling comparator | ambient — GDD §4.6 C11 | 730 — assumption: same long-life pantry horizon as C11-01 |
| C12-01 | c12_biscuit_packet | 120 g packet — anchor: research §1 Oreo 119.6 g, rounded to a generic game pack | everyday_biscuit; 20 g; 6 — assumption: M1 serving-count pattern for snack portions | 1 — assumption: M1 single-pack footprint | ambient — GDD §4.6 C12 | 180 — assumption: reuse M1 packaged-noodle date horizon pending a label |
| C12-02 | c12_candy_bag | 200 g bag — assumption: small share bag using M1 multi-serving-pack logic; no direct anchor | candy; 20 g; 10 — assumption: count portions without substituting for a gift occasion | 1 — assumption: M1 single-pack footprint | ambient — GDD §4.6 C12 | 365 — assumption: M1 ambient-water horizon as a conservative long snack date, not observed candy life |
| C12-03 | c12_biscuit_gift_box | 700 g gift box — anchor: research §1 approximate LU 708 g tin, rounded | biscuit_gift; 20 g; 35 — assumption: count edible portions but keep gift utility separate, per GDD §4.6 | 6 — assumption: M1 six-bottle K4 plus fragile gift-pack bulk | ambient — GDD §4.6 C12 | 180 — assumption: same biscuit horizon as C12-01; gift season ending does not itself expire food |
| C13-01 | c13_potato_snack | 50 g bag — anchor: research §1 50–60 g bags | potato_snack; 10 g; 5 — assumption: M1 serving-count pattern | 2 — assumption: air-filled bag costs more space than M1 compact single pack | ambient — GDD §4.6 C13 | 180 — assumption: M1 packaged-noodle horizon, no direct snack label |
| C13-02 | c13_savory_rice_cracker | 80 g bag — assumption: small snack pack near M1 noodle pack 75 g | rice_cracker; 10 g; 8 — assumption: integer snack portions; not automatic nut substitution | 2 — assumption: same bulky-bag handling as C13-01 | ambient — GDD §4.6 C13 | 180 — assumption: same packaged-snack horizon as C13-01 |
| C13-03 | c13_small_nut_bag | 100 g bag — assumption: small premium snack at about M1 yogurt-pot mass, no direct anchor | nuts; 10 g; 10 — assumption: integer portions within nut use group | 1 — assumption: dense bag uses M1 single-pack footprint | ambient — GDD §4.6 C13 | 180 — assumption: avoid granting nuts an unanchored multi-year life; use M1 noodle horizon |
| C14-01 | c14_frozen_dumplings | 500 g bag — assumption: slightly larger meal bag than anchored 400 g spring rolls; M1 multipack logic | dumplings; 100 g; 5 — assumption: M1 serving-count pattern | 3 — assumption: between M1 800 g K2 and 2 kg K4, allowing protective handling | frozen — GDD §4.6 C14 | 180 — anchor: research §3 C14 meat guidance 3–12 months; assumption: choose 6 months as M1's 180-day horizon, not a retail label |
| C14-02 | c14_frozen_spring_rolls | 400 g bag — anchor: research §1 400 g spring rolls | spring_rolls; 100 g; 4 — assumption: integer portions, not a measured serving recommendation | 3 — assumption: same cold-pack handling allowance as C14-01 | frozen — GDD §4.6 C14 | 180 — assumption: same conservative frozen-meal horizon as C14-01 |
| C14-03 | c14_frozen_fish_balls | 500 g bag — assumption: same meal-pack scale as C14-01, no direct anchor | fish_balls; 100 g; 5 — assumption: M1 serving-count pattern | 3 — assumption: same cold-pack handling allowance as C14-01 | frozen — GDD §4.6 C14 | 180 — assumption: same conservative frozen-meal horizon as C14-01 |
| C15-01 | c15_leafy_vegetable_bag | 300 g bag — assumption: small fresh meal lot rather than M1 pantry stock-up; no direct anchor | leafy_vegetables; 100 g; 3 — assumption: M1 serving-count pattern, fresh use distinct from fruit | 2 — assumption: protect light bulky leaves, using M1 K2 small-bulk comparator | fresh — GDD §4.6 C15 | 3 — assumption: 1/10 of M1 yogurt's 30 days forces frequent replenishment; not a safety claim |
| C15-02 | c15_tomato_tray | 500 g tray — assumption: household cooking lot, scaled from M1 multi-serving packs; no direct anchor | tomatoes; 100 g; 5 — assumption: integer cooking quantities, not leaf substitution | 2 — assumption: same protected small-lot handling as C15-01 | fresh — GDD §4.6 C15 | 7 — assumption: one game week, shorter than M1 yogurt 30 days but less fragile than leaves |
| C15-03 | c15_fruit_bag | 1 kg bag of oranges — assumption: choose one fruit rather than imply all fruit has one price/life; M1 stock-up-pack pattern | oranges; 100 g; 10 — assumption: integer portions for this fruit only | 4 — assumption: M1 2 kg pouch K4 with fresh handling allowance | fresh — GDD §4.6 C15 | 10 — assumption: one-third M1 yogurt's 30-day horizon; chosen oranges keep longer than leaves, unmeasured |
| C16-01 | c16_detergent_powder | 800 g packet — assumption: retain M1 exact pack; research §1 800 g is only extrapolated | detergent; wash; 16 — assumption: retain M1 50 g/wash game conversion | 2 — assumption: retain M1 exact K | ambient — GDD §4.6 C16 / M1 | 730 — assumption: retain M1 exact expiry |
| C16-02 | c16_liquid_pouch | 2 kg pouch — assumption: retain M1 exact pack, not the sourced 2.1 kg product | detergent; wash; 40 — assumption: retain M1 50 g/wash game conversion | 4 — assumption: retain M1 exact K | ambient — GDD §4.6 C16 / M1 | 730 — assumption: retain M1 exact expiry |
| C16-03 | c16_softener_bottle | 1 L bottle — assumption: retain M1 exact pack; no direct research anchor | softener; treated wash; 25 — assumption: retain M1 40 ml/use, but softener does not replace detergent | 2 — assumption: retain M1 exact K | ambient — GDD §4.6 C16 / M1 | 730 — assumption: retain M1 exact expiry |
| C17-01 | c17_dishwashing_liquid | 1.9 L bottle — anchor: research §1 Sunlight 1.9 L | dishwashing; 50 ml; 38 — assumption: M1 laundry dose-count pattern, not a cleaning instruction | 4 — assumption: M1 2 kg pouch footprint | ambient — GDD §4.6 C17 | 730 — assumption: M1 laundry long-life horizon |
| C17-02 | c17_floor_cleaner | 1 L bottle — assumption: M1 softener bottle size as a generic refill-cycle pack | floor_cleaning; 100 ml; 10 — assumption: M1 dose-count pattern; cannot replace dish soap | 2 — assumption: M1 1 L bottle footprint | ambient — GDD §4.6 C17 | 730 — assumption: M1 laundry long-life horizon |
| C17-03 | c17_kitchen_cleaner | 500 ml bottle — assumption: M1 small-bottle scale for a task-specific spray | kitchen_cleaning; 25 ml; 20 — assumption: M1 dose-count pattern; cannot replace floor cleaner | 1 — assumption: M1 500 ml bottle footprint | ambient — GDD §4.6 C17 | 730 — assumption: M1 laundry long-life horizon |
| C18-01 | c18_shampoo_sachet | 6 ml sachet — assumption: one trial wash, scaled down from M1 40–50 ml laundry doses, not observed | shampoo; 6 ml; 1 — assumption: one game wash; matching bottle comparison only | 1 — assumption: retain minimum integer M1 footprint, conservatively overcharging tiny packs | ambient — GDD §4.6 C18 | 730 — assumption: M1 laundry long-life horizon |
| C18-02 | c18_shampoo_bottle | 600 ml bottle — anchor: research §1 Pantene 600 ml | shampoo; 6 ml; 100 — assumption: same game dose as sachet, not measured washes | 2 — assumption: between M1 500 ml K1 and 1 L K2, rounded upward | ambient — GDD §4.6 C18 | 730 — assumption: M1 laundry long-life horizon |
| C18-03 | c18_body_wash | 800 g bottle — anchor: research §1 Hazeline 800 g | body_wash; 10 g; 80 — assumption: M1 dose-count pattern, separate from shampoo | 2 — assumption: M1 800 g packet footprint | ambient — GDD §4.6 C18 | 730 — assumption: M1 laundry long-life horizon |
| C19-01 | c19_small_taped_diapers | S-size 60-piece pack — anchor: research §1 Huggies S60, not ambiguous Bobby 80/88 listing | diaper_S; piece; 60 — anchor: same 60-piece row; GDD §4.6 requires correct size | 12 — assumption: three times M1 six-water-pack K4 for bulky absorbent products | ambient — GDD §4.6 C19 | 730 — assumption: M1 laundry long-life horizon pending a product label |
| C19-02 | c19_large_pants_diapers | L-size 88-piece pack — anchor: research §1 Bobby L88 | diaper_L; piece; 88 — anchor: same 88-piece row; separate size eligibility | 18 — assumption: 12 × 88/60 rounded upward; larger count costs space | ambient — GDD §4.6 C19 | 730 — assumption: same unmeasured packaged-hygiene horizon as C19-01 |
| C19-03 | c19_baby_wipes | 80-sheet pack — anchor: research §1 Huggies 80 at Long Châu | baby_wipes; sheet; 80 — anchor: same 80-sheet row; GDD §4.6 prohibits diaper substitution | 2 — assumption: compact wet pack uses M1 K2 comparator | ambient — GDD §4.6 C19 | 730 — assumption: unopened hygiene-pack horizon from M1 laundry, not measured wet-wipe stability |
| C20-01 | c20_toilet_paper_pack | 6-roll pack — anchor: research §1 six-roll listings | toilet_paper; roll; 6 — anchor: same six-roll rows; no invented sheets/roll | 10 — assumption: 2.5× M1 water-six-pack K4 for low-density paper | ambient — GDD §4.6 C20 | 730 — assumption: M1 laundry inventory horizon; game aging cap, not a claim paper naturally expires then |
| C20-02 | c20_tissue_box | 180-sheet box — anchor: research §1 Pulppy 180 sheets | facial_tissue; sheet; 180 — anchor: same box row, not toilet/kitchen paper substitution | 3 — assumption: bulky box costs more than M1 K1 single pack | ambient — GDD §4.6 C20 | 730 — assumption: same game aging cap as C20-01 |
| C20-03 | c20_kitchen_paper_roll | 100-sheet roll — assumption: one kitchen roll, separate from facial tissue; no direct anchor | kitchen_paper; sheet; 100 — assumption: integer sheet-count pattern, no claim of measured absorbency | 3 — assumption: same bulky-paper handling allowance as C20-02 | ambient — GDD §4.6 C20 | 730 — assumption: same game aging cap as C20-01 |

## 3. Wholesale, reference shelf and outlet markup — 30 rows

`W` = `wholesalePriceVnd`; `R` = `shelfPriceVnd`. Each markup cell includes its reason. For every row except the explicitly retained C16 references, `R = floor(W × (10000 + markup) / 10000)`. An anchored price supports the approximate shelf scale and specified pack, **not** the wholesale split.

| ID | W VND / reason | R VND / reason | Outlet markup bps / reason |
|---|---|---|---|
| C11-01 | 18000 — assumption: derive from chosen R with M1 wholesale-based markup logic | 21600 — anchor: research §1 canned fish 15500–31000 for 140–190 g; choose a mid-low generic can | 2000 — assumption: slightly above M1 C16 1800 for slower pantry turns |
| C11-02 | 32000 — assumption: premium over fish for a larger meat can, M1 pack-price scaling | 38400 — assumption: W × 1.20; no meat price anchor, not observed | 2000 — assumption: same pantry-turn allowance as C11-01 |
| C11-03 | 20000 — assumption: cheaper per 50 g than meat/fish for the larger bean pack, M1 multipack discount logic | 24000 — assumption: W × 1.20, no bean price anchor | 2000 — assumption: same pantry-turn allowance as C11-01 |
| C12-01 | 15000 — assumption: anchor-scale shelf divided by M1-style 20% markup | 18000 — anchor: research §1 119.6 g biscuit packet 18000; generic 120 g game pack | 2000 — assumption: M1 C16 1800 rounded up for snack shelf space |
| C12-02 | 20000 — assumption: shared snack-price scale, below gift pricing, M1 multi-serving pack logic | 24000 — assumption: W × 1.20; no candy price anchor | 2000 — assumption: same everyday-snack markup as C12-01 |
| C12-03 | 224000 — assumption: derived from approximate gift anchor with 25% markup, not a trade quote | 280000 — anchor: research §1 approximate 708 g gift tin price; confidence remains low | 2500 — assumption: above M1 1800 to compensate seasonal gift inventory and packaging risk |
| C13-01 | 10000 — assumption: derive wholesale from observed snack price using M1 markup logic | 12000 — anchor: research §1 50–60 g bags 12000–12600 | 2000 — assumption: same everyday-snack markup as C12-01 |
| C13-02 | 12000 — assumption: slightly larger bag than potato snack, M1 pack-price scaling | 14400 — assumption: W × 1.20; no cracker price anchor | 2000 — assumption: same snack markup as C13-01 |
| C13-03 | 24000 — assumption: higher ingredient-value snack, M1 premium/multipack price pattern | 28800 — assumption: W × 1.20; no nut price anchor | 2000 — assumption: same snack markup as C13-01 |
| C14-01 | 60000 — assumption: meal pack near anchored spring-roll price, M1 multi-serving pack scaling | 72000 — assumption: slightly below 400 g spring-roll anchor at 80000; product mismatch is unmeasured | 2000 — assumption: above M1 chilled C06 1500 for frozen handling; not proof cold costs are covered |
| C14-02 | 64000 — assumption: derive wholesale from near-anchor R with M1 markup logic | 76800 — anchor: research §1 400 g spring rolls 80000; round down 4% for generic game price, ignore buy-2-pay-1 offer | 2000 — assumption: same frozen handling allowance as C14-01 |
| C14-03 | 40000 — assumption: cheaper frozen meal ingredient than dumplings, M1 multi-serving pack scaling | 48000 — assumption: W × 1.20; no fish-ball anchor | 2000 — assumption: same frozen handling allowance as C14-01 |
| C15-01 | 12000 — assumption: small fresh lot near M1 noodle-cup price scale, not researched produce pricing | 15000 — assumption: W × 1.25; no public produce anchor | 2500 — assumption: above M1 C06 1500 for short life and waste risk |
| C15-02 | 20000 — assumption: larger fresh cooking pack, M1 pack-price scaling | 25000 — assumption: W × 1.25; no tomato anchor | 2500 — assumption: same fresh-waste allowance as C15-01 |
| C15-03 | 36000 — assumption: larger fruit bag with higher per-trip outlay, M1 stock-up-pack scaling | 45000 — assumption: W × 1.25; no fruit anchor | 2500 — assumption: same fresh-waste allowance as C15-01 |
| C16-01 | 25000 — assumption: retain M1 exact W | 31000 — assumption: retain M1 exact R; research §1 extrapolated 800 g at 20000–24000 is a weaker, different-pack proxy | 1800 — assumption: retain M1 runtime markup; GDD §4.13 18% seed interpreted as markup, not gross margin |
| C16-02 | 65000 — assumption: retain M1 exact W | 80000 — assumption: retain M1 exact R; research §1 115000 is a different 2.1 kg branded pouch, not a replacement | 1800 — assumption: retain M1 runtime markup |
| C16-03 | 38000 — assumption: retain M1 exact W | 48000 — assumption: retain M1 exact R; no sourced softener price | 1800 — assumption: retain M1 runtime markup |
| C17-01 | 47000 — assumption: choose W whose 18% markup lands near the observed shelf price | 55460 — anchor: research §1 1.9 L dishwashing liquid 55000–56000; derived exact game price | 1800 — assumption: same household-replenishment markup as M1 C16 |
| C17-02 | 30000 — assumption: same 1 L cost scale as M1 softener but lower-value cleaning use | 35400 — assumption: W × 1.18; no floor-cleaner anchor | 1800 — assumption: M1 C16 household markup |
| C17-03 | 40000 — assumption: task-specific spray commands a premium per ml over floor cleaner, M1 household price scale | 47200 — assumption: W × 1.18; no kitchen-cleaner anchor | 1800 — assumption: M1 C16 household markup |
| C18-01 | 1600 — assumption: low upfront trial cost using M1 single-versus-large-pack logic | 2000 — assumption: W × 1.25; slightly above bottle price per 6 ml (1400), no sachet anchor | 2500 — assumption: higher than M1 C16 for personal-care trial and brand choice |
| C18-02 | 112000 — assumption: derive wholesale from near-anchor shelf with M1 markup logic | 140000 — anchor: research §1 Pantene 600 ml 139000, rounded to generic game price | 2500 — assumption: same personal-care markup as C18-01 |
| C18-03 | 84000 — assumption: derive wholesale from anchored shelf with M1 markup logic | 105000 — anchor: research §1 Hazeline 800 g 105000 | 2500 — assumption: same personal-care markup as C18-01 |
| C19-01 | 144000 — assumption: derive wholesale from near-anchor shelf with M1 markup logic | 172800 — anchor: research §1 S60 pack 173000, rounded to 2880/piece | 2000 — assumption: slightly above M1 C16 for bulky, size-specific stock |
| C19-02 | 324000 — assumption: derive wholesale from near-anchor shelf with M1 markup logic | 388800 — anchor: research §1 L88 pack 389000; exact game price, not a retail quote | 2000 — assumption: same baby-stock markup as C19-01 |
| C19-03 | 27000 — assumption: derive wholesale from near-anchor shelf with M1 markup logic | 32400 — anchor: research §1 80-sheet wipes 32000, rounded to exact markup pair | 2000 — assumption: same baby-care markup as C19-01 |
| C20-01 | 45000 — assumption: derive wholesale from mid-range six-roll shelf with M1 markup logic | 53100 — anchor: research §1 six-roll packs 33000–67000; generic mid-range choice | 1800 — assumption: M1 C16 household markup, bulk charged separately through K |
| C20-02 | 20000 — assumption: derive wholesale from near-anchor tissue shelf with M1 markup logic | 23600 — anchor: research §1 180-sheet box 25000; generic game price slightly below that listing | 1800 — assumption: same household-paper markup as C20-01 |
| C20-03 | 16000 — assumption: one lower-price kitchen roll, scaled from M1 household small-pack outlay | 18880 — assumption: W × 1.18; no kitchen-paper anchor | 1800 — assumption: same household-paper markup as C20-01 |

## 4. Suppliers: exact costs, MOQ and lead times

Each tuple below is **`unitCostVnd / moq`**, in VND per sale pack / integer sale packs. Each column is one offer, not a range or an alternative to choose later. Supply capacities, credit, reliability and supplier IDs belong to the content/supplier owner; these rows do not imply unlimited capacity or supplier exclusivity.

| Profile field | Cheap/slow | Balanced | Fast/expensive | One-line reason |
|---|---|---|---|---|
| Standard cost, all except C16 | 72% of W | 76% of W | 80% of W | assumption: bracket M1's 70% water/yogurt and about 76–77% laundry supplier costs; pay for speed instead of granting free margin. |
| C16 cost | Exact M1 cheapest offer | 80% of W | 84% of W | assumption: retain M1 laundry costs 19000/50000/29000; reduce company margin for alternate faster sources. |
| Ambient lead time days | 5 | 3 | 2 | assumption: use M1 noodle-carton 5-day, laundry 3-day and water 2-day scale; longer cheap route ties up cash. |
| Frozen lead time days | 3 | 2 | 1 | assumption: shorten M1 chilled 2–3-day scale for a frozen route; storage remains frozen during transit. |
| Fresh lead time days | 2 | 1 | 0 | assumption: shorter than M1 chilled lead times because leaf life is only 3 days; zero denotes same-day local supply, not negative elapsed time. |
| MOQ rule | Twice balanced MOQ | Row's base MOQ | Half balanced MOQ | assumption: extend M1 noodle cheap/bulk versus faster/smaller orders; all chosen base MOQs are even and positive. |

The SKU-specific MOQ reason is in the last column; the profile rules explain every listed cost and MOQ multiplier.

| ID | Cheap: VND / packs | Balanced: VND / packs | Fast: VND / packs | Base MOQ reason |
|---|---|---|---|---|
| C11-01 | 12960 / 48 | 13680 / 24 | 14400 / 12 | assumption: 24 compact cans, about half M1 water-single MOQ50 |
| C11-02 | 23040 / 24 | 24320 / 12 | 25600 / 6 | assumption: halve C11 fish MOQ for dearer stock, near M1 laundry MOQ15–20 |
| C11-03 | 14400 / 24 | 15200 / 12 | 16000 / 6 | assumption: larger K2 can lowers pack count versus fish, M1 capacity-aware pack logic |
| C12-01 | 10800 / 48 | 11400 / 24 | 12000 / 12 | assumption: small snack case near M1 yogurt-pack MOQ25 |
| C12-02 | 14400 / 48 | 15200 / 24 | 16000 / 12 | assumption: same small-snack order scale as C12-01 |
| C12-03 | 161280 / 12 | 170240 / 6 | 179200 / 3 | assumption: high-value gift lots below M1 noodle-carton MOQ10 to limit season-end exposure |
| C13-01 | 7200 / 48 | 7600 / 24 | 8000 / 12 | assumption: small snack case near M1 yogurt-pack MOQ25 |
| C13-02 | 8640 / 48 | 9120 / 24 | 9600 / 12 | assumption: same small-snack case as C13-01 |
| C13-03 | 17280 / 24 | 18240 / 12 | 19200 / 6 | assumption: halve snack MOQ for higher-value nut inventory, M1 large-pack order pattern |
| C14-01 | 43200 / 24 | 45600 / 12 | 48000 / 6 | assumption: frozen lots below M1 chilled-pack MOQ25 to limit equipment exposure |
| C14-02 | 46080 / 24 | 48640 / 12 | 51200 / 6 | assumption: same frozen-meal lot as C14-01 |
| C14-03 | 28800 / 24 | 30400 / 12 | 32000 / 6 | assumption: same frozen-meal lot as C14-01 |
| C15-01 | 8640 / 12 | 9120 / 6 | 9600 / 3 | assumption: about 1/8 M1 chilled-single MOQ50, rounded; short-life micro-lot |
| C15-02 | 14400 / 16 | 15200 / 8 | 16000 / 4 | assumption: slightly larger fresh lot than leaves because 7-day life permits it |
| C15-03 | 25920 / 12 | 27360 / 6 | 28800 / 3 | assumption: bulky K4 fruit limits packs despite longer date, like M1 large-pack smaller MOQ |
| C16-01 | 19000 / 40 | 20000 / 20 | 21000 / 10 | assumption: balanced pack count reuses M1 MOQ20; cheap MOQ doubles for price advantage |
| C16-02 | 50000 / 32 | 52000 / 16 | 54600 / 8 | assumption: M1 MOQ15 rounded to even16 so half-MOQ stays integer |
| C16-03 | 29000 / 40 | 30400 / 20 | 31920 / 10 | assumption: balanced pack count reuses M1 MOQ20 |
| C17-01 | 33840 / 24 | 35720 / 12 | 37600 / 6 | assumption: 1.9 L packs below M1 2 kg MOQ15, even-count handling lot |
| C17-02 | 21600 / 40 | 22800 / 20 | 24000 / 10 | assumption: M1 1 L softener MOQ20 |
| C17-03 | 28800 / 24 | 30400 / 12 | 32000 / 6 | assumption: smaller task-specific market than M1 broad-use laundry MOQ20 |
| C18-01 | 1152 / 200 | 1216 / 100 | 1280 / 50 | assumption: tiny trial sachets reuse M1 noodle-packet MOQ100; K1 remains conservative |
| C18-02 | 80640 / 24 | 85120 / 12 | 89600 / 6 | assumption: dearer bottle lot below M1 laundry MOQ15–20 |
| C18-03 | 60480 / 24 | 63840 / 12 | 67200 / 6 | assumption: same personal-care bottle lot as C18-02 |
| C19-01 | 103680 / 12 | 109440 / 6 | 115200 / 3 | assumption: bulky, size-specific pack lot near M1 alternate noodle-carton MOQ5 |
| C19-02 | 233280 / 8 | 246240 / 4 | 259200 / 2 | assumption: dearer and bulkier than S60, below M1 alternate carton MOQ5 |
| C19-03 | 19440 / 48 | 20520 / 24 | 21600 / 12 | assumption: compact wipe packs near M1 yogurt-pack MOQ25 |
| C20-01 | 32400 / 16 | 34200 / 8 | 36000 / 4 | assumption: K10 paper stock-up lot below M1 noodle-carton MOQ10 |
| C20-02 | 14400 / 24 | 15200 / 12 | 16000 / 6 | assumption: bulky boxes use about half M1 compact yogurt-pack MOQ25 |
| C20-03 | 11520 / 24 | 12160 / 12 | 12800 / 6 | assumption: same bulky-paper lot as C20-02 |

All costs are positive integers below W, cheap < balanced < fast; all MOQs are positive integers, cheap > balanced > fast. C15 cheap leaves have just one day left on arrival if expiry ages during the 2-day lead time; this is an intentional fragile option, not permission to restart expiry on receipt. The owner must settle the lot-origin convention explicitly before encoding that route.

## 5. Household eligibility and regional cohort fit

Region order in **every vector** below is **industrial / residential / central_market / new_urban / suburban**. Values are proposed game assumptions, not population measurements or pivot-recognition coefficients. Apply each regional value to that region's eventual household cohorts; do not copy M1's locked-region zero counts or treat its display group shares as measured buyer shares.

### Eligibility profiles (bps of regional households)

| Key | Eligible share vector, bps | One-line reason |
|---|---|---|
| E-all | 10000 / 10000 / 10000 / 10000 / 10000 | assumption: universal potential household use; M1's broad C01/C07/C16 cohort coverage, not a claim everyone buys every SKU each week. |
| E-freezer | 2500 / 5000 / 4000 / 7500 / 3500 | assumption: GDD §4.6 C14 freezer gate; scale M1's restricted chilled access into a distinct household-equipment gate, strongest in new apartments, weakest in worker dorms. |
| E-baby-S | 400 / 600 / 400 / 800 / 600 | assumption: GDD §4.6 C19 size gate; small eligible minority rather than M1 all-household coverage, higher in young-family new_urban. |
| E-baby-L | 600 / 900 / 600 / 1200 / 900 | assumption: larger-child group 1.5× S group as a design seed, not demographic evidence; disjoint from S households for this simplified catalogue. |
| E-baby-any | 1000 / 1500 / 1000 / 2000 / 1500 | assumption: exact S+L union, used for wipes; no second independent child draw and no non-child household wipe demand. |

For paper, E-all means all households can use it; restricted home space is represented by lower stock-up frequency/fit and high K, not an invented absolute ban. For fresh food, E-all means household use; **outlet fresh capability and supplier fresh handling are separate gates**. Freezer eligibility is not a substitute for outlet frozen capability.

### Fit profiles (multipliers in bps among eligible households)

`10000` = residential-reference purchase rate. Do not apply another industrial/residential demand multiplier on top. These rates express use-pattern fit, not probability, so 12000 is valid. Each vector's rationale covers all five entries.

| Key | Fit vector, bps | One-line reason |
|---|---|---|
| F-pantry | 12000 / 10000 / 11000 / 9000 / 9000 | assumption: M1 industrial C07 quick-meal demand exceeds residential; use a milder +20%, central convenience +10%, other home-cooking catchments −10%. |
| F-snack | 11000 / 10000 / 12000 / 11000 / 8000 | assumption: M1 convenience-versus-family cohort distinction; more impulse footfall in central_market, less in sparse suburban routes. |
| F-gift | 7000 / 10000 / 12000 / 14000 / 8000 | assumption: M1 household envelope differences motivate lower worker outlay and higher urban gift outlay; no measured gift shares. |
| F-frozen | 9000 / 10000 / 10000 / 11000 / 9000 | assumption: after freezer eligibility, use only modest preference differences, scaled down from M1 C07 regional variation to avoid counting equipment twice. |
| F-fresh | 8000 / 10000 / 9000 / 12000 / 7000 | assumption: M1 regional family/worker difference plus packaged-produce convenience in new_urban; suburban local alternatives lower modeled packaged demand. |
| F-laundry | 7500 / 10000 / 9000 / 11000 / 10000 | assumption: M1 industrial C16 12–14 versus residential 18 washes gives about 0.72; round to 0.75, with mild urban/central variation. |
| F-cleaning | 7500 / 10000 / 9000 / 11000 / 10000 | assumption: reuse M1-based laundry household-use gradient for home cleaning, not independent survey data. |
| F-personal | 10000 / 10000 / 11000 / 12000 / 9000 | assumption: universal recurring use with modest price/brand assortment preference, scaled from M1 family-versus-worker envelopes. |
| F-baby | 10000 / 10000 / 10000 / 10000 / 10000 | assumption: child eligibility already creates regional variation; avoid multiplying a second unsupported regional fertility effect. |
| F-paper | 7500 / 10000 / 9000 / 11000 / 9000 | assumption: M1 C16 household stock-up gradient, softened for ubiquitous paper and constrained worker home storage. |

### Per-SKU purchase frequency, inherited eligibility/fit and consumer β

`f` is **purchase occasions = sale packs per eligible household per week at neutral season**, before the named fit multiplier. It is neither trips to stores nor standard-unit consumption. Detergent powder/liquid and shampoo sachet/bottle rates describe a chosen aggregate pack mix, not a requirement that each household buys all variants. Softener, wipes and different cleaning tasks are additive use groups, not alternate ways to satisfy one category demand.

| ID | f packs/eligible household/week / one-line reason | Eligibility | Regional fit | Consumer β bps / one-line reason |
|---|---|---|---|---|
| C11-01 | 0.30 — assumption: pantry protein less frequent than M1 C07 4–7 servings/week; about one can every 3.3 weeks | E-all | F-pantry | 100000 — assumption: M1 C07 effective β10 for convenient pantry meals |
| C11-02 | 0.10 — assumption: dearer meat can at one-third fish rate, scaled from M1 price-sensitive pack mix | E-all | F-pantry | 100000 — assumption: same M1 C07 effective pantry β |
| C11-03 | 0.10 — assumption: larger 8-unit can bought less often than fish, M1 large-pack replenishment pattern | E-all | F-pantry | 100000 — assumption: same M1 C07 effective pantry β |
| C12-01 | 0.50 — assumption: one snack packet per fortnight, below M1 C07 meal frequency | E-all | F-snack | 100000 — assumption: M1 general β10 for readily substitutable snacks |
| C12-02 | 0.15 — assumption: share bag lasts longer than biscuit packet, M1 multipack frequency logic | E-all | F-snack | 100000 — assumption: M1 general β10 for readily substitutable snacks |
| C12-03 | 0.01 — assumption: low off-season gifting rate, M1 calendar amplifies occasions rather than making gift boxes weekly staples | E-all | F-gift | 80000 — assumption: M1 residential C01 β8 scale for a more occasion-led, less directly price-comparable purchase |
| C13-01 | 0.75 — assumption: frequent small impulse pack but below M1 C07 4–7 meal servings/week | E-all | F-snack | 100000 — assumption: M1 general β10 for easy flavor/brand switching |
| C13-02 | 0.30 — assumption: smaller share of snack occasions than potato, M1 mixed-pack demand logic | E-all | F-snack | 100000 — assumption: same effective snack β |
| C13-03 | 0.15 — assumption: dearer nuts at half cracker frequency, M1 price/outlay-sensitive pack mix | E-all | F-snack | 100000 — assumption: same effective snack β |
| C14-01 | 0.30 — assumption: 1.5 × 100 g units/week among freezer households, below M1 C07 meal demand | E-freezer | F-frozen | 90000 — assumption: M1 industrial C06 β9 scale for equipment-constrained food |
| C14-02 | 0.20 — assumption: 0.8 × 100 g units/week as part of frozen meal mix, scaled from M1 servings | E-freezer | F-frozen | 90000 — assumption: same equipment-constrained food β |
| C14-03 | 0.20 — assumption: 1 × 100 g unit/week in frozen meal mix, scaled from M1 servings | E-freezer | F-frozen | 90000 — assumption: same equipment-constrained food β |
| C15-01 | 2.00 — assumption: two short-life fresh lots/week, faster buying than M1 chilled packs but smaller lots | E-all | F-fresh | 90000 — assumption: M1 chilled-food β9 scale; freshness utility remains a separate, unmeasured input |
| C15-02 | 1.00 — assumption: one cooking tray/week, scaled from M1 household meal demand, not all vegetable consumption | E-all | F-fresh | 90000 — assumption: same perishable-food β |
| C15-03 | 0.50 — assumption: one 1 kg fruit bag/fortnight, M1 larger-pack frequency pattern | E-all | F-fresh | 90000 — assumption: same perishable-food β |
| C16-01 | 0.50 — assumption: 8 washes/week from powder; combines with liquid's 10 to reproduce M1 residential 18 detergent washes | E-all | F-laundry | 100000 — assumption: retain M1 C16 effective β10; GDD β2 is recorded separately, not installed |
| C16-02 | 0.25 — assumption: 10 washes/week from 40-wash pouch; powder+liquid = M1 residential 18 | E-all | F-laundry | 100000 — assumption: same retained M1 C16 effective β |
| C16-03 | 0.40 — assumption: 10 softener-treated washes/week, a subset of 18 detergent washes, not 10 extra detergent washes | E-all | F-laundry | 100000 — assumption: same retained M1 C16 effective β |
| C17-01 | 0.125 — assumption: one 1.9 L bottle/8 weeks, slower packs than M1 C16 because a bottle contains 38 game doses | E-all | F-cleaning | 100000 — assumption: M1 C16 effective β for household replenishment |
| C17-02 | 0.10 — assumption: one floor bottle/10 weeks, narrower task than M1 laundry | E-all | F-cleaning | 100000 — assumption: same household-replenishment β |
| C17-03 | 0.05 — assumption: one kitchen spray/20 weeks, occasional task compared with M1 laundry | E-all | F-cleaning | 100000 — assumption: same household-replenishment β |
| C18-01 | 2.00 — assumption: sachets supply 2 game washes/week in the aggregate pack mix; M1 small-versus-large pack logic | E-all | F-personal | 80000 — assumption: M1 β8 scale for experiential brand loyalty; not the GDD's uncalibrated elasticity |
| C18-02 | 0.05 — assumption: bottles supply 5 game washes/week, sachet+bottle = 7 per household across members, no household-size claim | E-all | F-personal | 80000 — assumption: same personal-care loyalty β |
| C18-03 | 0.10 — assumption: 8 body-wash doses/week from 80-dose bottle, M1 dose/replenishment logic | E-all | F-personal | 80000 — assumption: same personal-care loyalty β |
| C19-01 | 0.50 — assumption: 30 diaper pieces/week for eligible S household, replacing M1 universal demand with GDD child-size gating | E-baby-S | F-baby | 80000 — assumption: M1 β8 scale for size/brand-constrained urgent repeat purchases |
| C19-02 | 0.35 — assumption: 30.8 pieces/week for eligible L household, close to S usage but fewer larger packs | E-baby-L | F-baby | 80000 — assumption: same size-constrained baby-care β |
| C19-03 | 0.50 — assumption: 40 sheets/week in eligible child households, distinct from diapers; M1 multi-use pack logic | E-baby-any | F-baby | 80000 — assumption: same repeat-care β without diaper substitution |
| C20-01 | 0.25 — assumption: 1.5 rolls/week; stock-up pack cadence scaled from M1 large laundry pouches | E-all | F-paper | 100000 — assumption: M1 C16 effective household-stock-up β |
| C20-02 | 0.20 — assumption: 36 facial sheets/week, M1 pack-size/replenishment conversion | E-all | F-paper | 100000 — assumption: same household-paper β |
| C20-03 | 0.10 — assumption: 10 kitchen sheets/week, narrower use than facial tissues, M1 use-dose logic | E-all | F-paper | 100000 — assumption: same household-paper β |

### Cohort encoding and budget guardrails

For a regional household population H, the neutral weekly expected SKU packs are **H × eligibilityBps/10000 × fitBps/10000 × f**. Multiplying by U gives use-group standard units; it does not allow summing incompatible groups into one category quantity. Rates are exact decimal rationals (for example 0.125 = 1/8), not fractional physical stock. The later content/model worker must aggregate and deterministically carry fractional demand across households/weeks; **never round every household's 0.01 gift purchases or 0.05 shampoo bottles to zero or one**. Integer eligible household allocation must preserve each region's total, with S and L disjoint and wipes using their union.

Budget proposal: set a neutral **per eligible household, per use-group** weekly envelope to `ceil(1.20 × sum(f × fitBps/10000 × R) / 1000) × 1000` VND, summing only that group's eligible SKUs. The 20% headroom is an **assumption** scaled from M1's envelopes that cover standard-unit demand at reference prices. For a mixed regional cohort, weight those group expectations by eligible shares before deriving its category envelope; do not charge an entire region a baby-household budget. Preserve existing M1 cohorts if this is encoded as separate Beta content. This is an explicit encoding proposal, not an assertion that the current category-only cohort schema already supports use groups.

Residential examples, before seasons and online splitting:

- C16 detergent: `0.50 × 31000 + 0.25 × 80000 = 35500` VND/week; proposed envelope **43000**. Softener: `0.40 × 48000 = 19200`; envelope **24000**. Category envelope **67000** exceeds M1 C16's **50000** because V02 explicitly adds a separate softener use; flag for balance review rather than disguising it as an exact M1 match.
- C19 S household: `0.50 × 172800 = 86400`, diaper envelope **104000**; L household: `0.35 × 388800 = 136080`, diaper envelope **164000**. Eligible child household wipes: `0.50 × 32400 = 16200`, envelope **20000**. S/L groups are not both charged to each child household.
- C15 ordinary household: `2 × 15000 + 1 × 25000 + 0.50 × 45000 = 77500` VND/week across three distinct uses. This is only modeled packaged produce, not the household's entire fresh-food basket.

## 6. Online eligibility and channel share

Eligibility below applies identically to marketplace and D2C, subject to each channel's GDD unlock/fees and operational capacity. It **does not guarantee positive contribution** on a one-pack order. No new multipack SKU is invented to make an ineligible pack eligible.

Regional online propensity for eligible, non-immediate occasions: **600 / 1200 / 800 / 1800 / 500 bps** in the standard five-region order. The first two are **GDD §4.12:399 seeds**, not observations. Others are **assumptions**: central_market 800 lies between the existing seeds, new_urban 1800 = 1.5× residential for apartment delivery, suburban 500 is slightly below industrial for sparse routes, scaled from the same seeds. Apply this to the **existing eligible demand pool**; online replaces GT/owned-store purchases, not additional household demand. Marketplace and D2C compete for that pool, not separate copies of it. Immediate-use occasions have **0** online reach under GDD §4.12:399.

| ID | Online eligible | One-line reason |
|---|---|---|
| C11-01 | false | GDD §4.12 C09–C13 large-pack-only + decisions U05: 150 g is not C11's largest pack. |
| C11-02 | false | GDD §4.12 + U05: 200 g is not C11's largest pack. |
| C11-03 | true | GDD §4.12 + U05: 400 g is C11's unique largest catalogue pack, for planned pantry buying. |
| C12-01 | false | GDD §4.12 + U05: 120 g everyday packet is smaller than gift box. |
| C12-02 | false | GDD §4.12 + U05: 200 g bag is smaller than gift box. |
| C12-03 | true | GDD §4.12 + U05: 700 g is C12's unique largest pack; gifting can wait for delivery. |
| C13-01 | false | GDD §4.12 + U05: 50 g is not C13's largest pack; immediate snack occasions also have zero reach. |
| C13-02 | false | GDD §4.12 + U05: 80 g is not C13's largest pack. |
| C13-03 | true | GDD §4.12 + U05: 100 g is C13's unique largest catalogue pack; only planned stock-up occasions, not immediate snacks. |
| C14-01 | false | GDD §4.12:400,411 disables frozen online. |
| C14-02 | false | GDD §4.12:400,411 disables frozen online. |
| C14-03 | false | GDD §4.12:400,411 disables frozen online. |
| C15-01 | false | GDD §4.12:400,411 disables fresh online. |
| C15-02 | false | GDD §4.12:400,411 disables fresh online. |
| C15-03 | false | GDD §4.12:400,411 disables fresh online. |
| C16-01 | true | GDD §4.12:409 lists C16 as suitable, no largest-pack-only restriction. |
| C16-02 | true | GDD §4.12:409 lists C16 as suitable. |
| C16-03 | true | GDD §4.12:409 lists C16 as suitable. |
| C17-01 | true | GDD §4.12:409 lists C17 as suitable. |
| C17-02 | true | GDD §4.12:409 lists C17 as suitable. |
| C17-03 | true | GDD §4.12:409 lists C17 as suitable. |
| C18-01 | true | GDD §4.12:409 lists C18 as suitable; only planned purchases qualify, and shipping may make sachet-only orders unprofitable. |
| C18-02 | true | GDD §4.12:409 lists C18 as suitable. |
| C18-03 | true | GDD §4.12:409 lists C18 as suitable. |
| C19-01 | true | GDD §4.12:409 lists C19 as suitable; immediate emergency diaper occasions still have zero reach. |
| C19-02 | true | GDD §4.12:409 lists C19 as suitable; child-size eligibility still applies. |
| C19-03 | true | GDD §4.12:409 lists C19 as suitable; child-household eligibility still applies. |
| C20-01 | true | GDD §4.12:409 lists C20 as suitable; bulky shipping is a cost, not an eligibility exemption. |
| C20-02 | true | GDD §4.12:409 lists C20 as suitable. |
| C20-03 | true | GDD §4.12:409 lists C20 as suitable. |

For initial planned-versus-immediate split, use **10000 bps planned** for all eligible rows except **C13-03 = 5000**, **C18-01 = 5000**, **C19-01/C19-02 = 9000**. These are **assumptions**: split impulse snacks/trial sachets evenly; reserve 10% of diaper purchases for urgency; M1 has no online split, so these extend its weekly aggregate demand rather than claiming measured occasions. Effective online pack share is propensity × planned share, with immediate share receiving zero; do not boost total demand. Example: residential planned nut online share is `1200 × 5000 / 10000 = 600` bps; residential diapers 1080 bps before channel choice.

## 7. Seasonality: direction, exact weeks and multipliers

All windows are inclusive **weeks of year**, not match rounds; `47→3` means 47–52 plus 1–3. All five regions share these initial calendar windows as an **assumption** scaled from M1 T61, not a literal annual lunar-date forecast. `10000` is neutral. Below are the **complete SKU demand season multipliers**; all unlisted weeks are 10000, with no supplier-cost, shelf-life, price or logistics season effect added by this document.

| Profile | Weeks and demand bps | Direction and one-line reason |
|---|---|---|
| S-pantry | 47→3: 11500; 4–6: 8500; otherwise 10000 | assumption: M1 T61 C07 run-up +15% and post-Tết −15%, applied to GDD §4.6 C11 pantry stock-up/slowdown direction. |
| S-snack | 47→3: 11500; 4–6: 8500; otherwise 10000 | assumption: M1 T61 +15/−15 calendar magnitude for everyday C12 holiday sharing, distinct from gift demand. |
| S-gift | 47→3: 15000; 4–6: 5000; otherwise 10000 | GDD §4.6 C12 gifting/markdown direction; assumption: amplify M1 +15/−15 to +50/−50 for the gift-only occasion, bounded by M1 50–200% clamp. |
| S-frozen | 47→3: 11500; 4–6: 8500; otherwise 10000 | assumption: M1 C07 convenient-meal holiday pattern reused for freezer households; no sourced frozen season dates. |
| S-laundry | 47→3: 11500; 4–6: 8500; otherwise 10000 | assumption: retain M1 T61 C16 calendar exactly; promotion-driven pull-forward is not another permanent seasonal boost. |
| S-cleaning | 47→3: 11000; 4–6: 9000; otherwise 10000 | assumption: two-thirds M1 C16's 15% holiday amplitude for adjacent household cleaning tasks. |
| S-paper | 47→3: 11500; 4–6: 8500; otherwise 10000 | assumption: reuse M1 C16 household stock-up calendar for paper, not an observed paper seasonal series. |
| S-flat | 1–52: 10000 | assumption: no extra category demand season where evidence is absent; M1 category scoping does not require every category to get a holiday/hot multiplier. |

| ID | Exact inherited profile | One-line reason |
|---|---|---|
| C11-01 | S-pantry | GDD §4.6 C11 pantry stock-up and later slowdown. |
| C11-02 | S-pantry | GDD §4.6 C11 same pantry occasion. |
| C11-03 | S-pantry | GDD §4.6 C11 same pantry occasion. |
| C12-01 | S-snack | assumption: everyday snack occasion uses modest M1-scale holiday change. |
| C12-02 | S-snack | assumption: same everyday sharing occasion as C12-01. |
| C12-03 | S-gift | GDD §4.6 C12 explicitly separates gift season from everyday biscuits. |
| C13-01 | S-flat | assumption: no supported potato-snack seasonal direction, retain neutral M1-style scoped baseline. |
| C13-02 | S-flat | assumption: no supported rice-cracker seasonal direction. |
| C13-03 | S-flat | assumption: no supported nut seasonal direction. |
| C14-01 | S-frozen | assumption: convenient frozen family-meal calendar, scaled from M1 C07. |
| C14-02 | S-frozen | assumption: same frozen family-meal occasion. |
| C14-03 | S-frozen | assumption: same frozen family-meal occasion. |
| C15-01 | S-flat | assumption: do not invent weather yield/freshness effects from M1 heat-driven drinks. |
| C15-02 | S-flat | assumption: no measured tomato season/yield series. |
| C15-03 | S-flat | assumption: no measured orange season/yield series. |
| C16-01 | S-laundry | assumption: preserve M1 C16 calendar, not a newly researched laundry season. |
| C16-02 | S-laundry | assumption: same retained M1 C16 calendar. |
| C16-03 | S-laundry | assumption: same retained M1 C16 calendar. |
| C17-01 | S-cleaning | assumption: modest household-cleaning holiday replenishment. |
| C17-02 | S-cleaning | assumption: same cleaning-preparation window. |
| C17-03 | S-cleaning | assumption: same cleaning-preparation window. |
| C18-01 | S-flat | assumption: no measured personal-care seasonal series. |
| C18-02 | S-flat | assumption: no measured personal-care seasonal series. |
| C18-03 | S-flat | assumption: no measured personal-care seasonal series. |
| C19-01 | S-flat | assumption: no seasonal fertility/size-use demand invented. |
| C19-02 | S-flat | assumption: same recurring child-care baseline. |
| C19-03 | S-flat | assumption: same recurring child-care baseline. |
| C20-01 | S-paper | assumption: household stock-up calendar scaled from M1 C16. |
| C20-02 | S-paper | assumption: same household-paper calendar. |
| C20-03 | S-paper | assumption: same household-paper calendar. |

Do not stack these with a second global M1 `post_tet_dip` demand row or a category C12 row that also modifies the gift SKU. If the loader retains M1 `year_end_budget` (+10%, 47→3) or industrial pay-cycle budget rows, those are separate **budget**, not duplicate demand, effects. Current `SeasonSchema.scope` only targets regions/categories, so C12 everyday/gift differences need coordinator-approved use-group/SKU scope or a later model representation; do not flatten them silently.

Stock-up windows are **not** a conserved pantry model: eight run-up weeks at +15% and three dip weeks at −15% do not sum to zero. V02 does not add pantry storage, future-demand subtraction, automatic gift markdowns or fresh-quality decay. Those mechanics require their own owners; a still-in-date gift box does not become worthless on week 4.

## 8. Encoding handoff, boundaries and weakest values

### Owner handoff

- **T251/content owner:** encode all 30 joined rows and three offers/SKU in a new Beta content version; preserve `an-phu-m1`, legacy ID references and goldens. Three supplier costs/MOQs are exact, but finite daily capacities, credit/reliability and supplier identity are still owned outside V02.
- **T253/region owner:** allocate eligibility to actual cohorts without treating locked M1 zero populations as Beta data; join fit/frequency/online demand to budgets and avoid adding an extra online copy of household demand. Rent, wages, route prices, initial stock/cash normalization and channel shipping/packing are not defined here; public research on them does not establish per-SKU rates.
- **Coordinator/contracts/model owners:** confirm B01 markup/reference seam, B02 effective β scale, group-scoped standard units/eligibility, deterministic sub-pack frequency accumulation, C12 seasonal scope and frozen/fresh capability semantics before encoding. These are documented proposals, not silent schema changes.
- **Modal balance owner:** test 52-week sector/region profitability, opening-asset comparability, perishability and shared supplier capacity, price optima, child/freezer demand and online contribution including shipping, fees and returns. No experiment result is claimed here.
- **Exports required:** none from V02; documentation only. Future content exports are the content/coordinator owners' work.

### Weakest-value register — final review table

These are the weakest inputs, explicitly not observations. The register includes every entirely unanchored price and the systemic assumptions affecting all 30 rows. Named numbers are the actual selected values, not ranges to choose later.

| Priority | Values considered weakest | Why weak / likely failure | Evidence or owner action before acceptance |
|---|---|---|---|
| Highest | C15-01/02/03 packs 300 g/500 g/1 kg oranges; W/R 12000/15000, 20000/25000, 36000/45000; expiry 3/7/10 days; f 2/1/0.5 | No produce price, label-life or purchase-frequency anchor; freshness decay is not specified and can dominate profitability | Research matched produce packs and labels; model owner defines fresh-quality behavior; Modal compares waste and viable route lengths. |
| Highest | E-freezer 2500/5000/4000/7500/3500; E-baby-S 400/600/400/800/600; E-baby-L 600/900/600/1200/900; E-baby-any their sum | No household freezer/child/size panel; small eligibility pools can make whole sectors unviable | Region owner quantifies catchments and disjoint sizes; sweep cohort gates without counting equipment/children twice. |
| Highest | Every f and F-* vector in §5, including gift 0.01, diapers 0.50/0.35 and C16 softener 0.40 | All household rates/fit are design assumptions; M1 standard units were not household purchase-trip measurements | Content/model owners preserve fractional aggregate demand; Modal tests mix, budgets and 52-week renewal rather than rounding each household. |
| Highest | C16 total residential envelope proposal 67000 vs M1 50000; frozen/fresh/baby budgets derived from §5 formula | Separate use groups expose a budget increase; broad economic consistency is not the same as exact M1 equivalence | Region/content owner approves group allocation and aggregate category envelopes; compare sector revenues and operating costs. |
| High | B01: all new markups 1800/2000/2500; C16 references 31000/80000/48000 vs company retail 29500/76700/44840 | GDD margin denominator ambiguous; retained C16 reference seam changes competition against local offers | Coordinator approves wholesale denominator and explicit seam; balance owner probes reference/retail alignment without changing M1. |
| High | All effective consumer β values 80000/90000/100000 and supplier β25000 | Transferred M1 tuning, not empirical elasticity; GDD C16 seed20000 remains a different starting scale | Model/coordinator resolves B02; Modal probes price response and interior optima, not just a profitable default plan. |
| High | C11-02/03 packs 200/400 g and W/R 32000/38400, 20000/24000 | No meat/bean pack or price anchors; assumed ingredient hierarchy | Obtain matched canned meat/bean listings; recheck price per group-unit and working-capital turnover. |
| High | C12-02 200 g W/R20000/24000; C12-03 700 g R280000 | Candy entirely assumed; gift anchor approximate and pack rounded | Research candy and non-promo gift listing; test very low off-season rate and season-end stock. |
| High | C13-02 80 g W/R12000/14400; C13-03 100 g W/R24000/28800 | No cracker/nut listing; U05 makes a small 100 g bag online eligible solely as catalogue-largest | Research matched packs; coordinator confirms U05 intent; channel owner includes parcel costs instead of assuming eligibility means profit. |
| High | C14-01/03 500 g W/R60000/72000, 40000/48000; all frozen expiry180, lead times3/2/1 | No dumpling/fish-ball anchors; life evidence is home-freezer guidance, not retail labels; cold route cost omitted | Research products/labels and cold costs; supplier owner supplies temperature capability/capacity. |
| High | C16 W/R unchanged from M1; softener1 L R48000/expiry730; other non-food expiry730 | Prices/life are legacy assumptions; public powder/liquid listings disagree by pack/brand and softener has no anchor | Keep legacy claims honest; research comparable generic packs and labels before replacing Beta values. |
| High | C17-02/03 1 L/500 ml W/R30000/35400, 40000/47200; C18-01 6 ml W/R1600/2000 | No direct pack/price anchors; dose counts and trial economics unmeasured | Research cleaning/sachet packs; model owner preserves separate cleaning uses; test tiny-pack handling/online losses. |
| High | C20-03 100-sheet roll W/R16000/18880; all paper/diaper K values and diaper capacity12/18 | No kitchen-roll anchor; abstract volume choices may dominate opening assets and routes | Obtain pack dimensions/weights; content owner validates bulky-sector capacity and opening-stock normalization. |
| High | Every supplier cost/MOQ in §4; especially 72/76/80% factors and fresh leaves cheap lead2 versus expiry3 | No public supplier schedule; cheapest profile margins/turnaround may dominate and leaf expiry origin is unresolved | Supplier owner fixes lot-origin semantics and finite capacities/credit; Modal tests price-speed trade-offs and arrival validity. |
| High | All season windows; S-gift15000/5000 vs S-snack11500/8500; neutral assumptions in S-flat | Fixed M1 calendar, no actual regional season series; gift-specific scope not yet representable and stock-up not conserved | Coordinator/model owner approves scope; Modal runs year-wrap and all 52 weeks, separate pantry/markdown/decay mechanics. |
| High | New-region online propensity800/1800/500; planned shares5000 snack/sachet,9000 diapers; GDD600/1200 still only seeds | No regional/occasion panel and no basket/fee calibration; online can siphon rather than add sales | Channel/region owners calibrate one shared demand pool with realistic baskets, wait, shipping, packing, returns and acquisition costs. |
| Medium | Public-anchored R values for fish, biscuits, potato snacks, spring rolls, dishwashing, shampoo/body wash, diapers, wipes and paper | Automated research summaries; often promotional, rounded or different retailer; anchors do not establish wholesale or lasting shelf prices | Recheck exact listing/pack before player-facing factual claims; keep all encoded prices labelled game assumptions. |
| Medium | All U/dose conversions (especially shampoo6 ml, body wash10 g, cleaning doses) and K integers | Deterministic comparison/handling proxies, not measured usage or recommendations | Content/model owner validates within-group unit economics and warehouse loading; never compare unlike uses or display these as consumer advice. |
