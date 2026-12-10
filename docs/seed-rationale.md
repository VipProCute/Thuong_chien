# Bảng căn cứ tham số khởi tạo (Seed Rationale) — Kịch bản An Phú M1

Tài liệu này thuyết minh toàn bộ tham số định lượng được thiết lập trong kịch bản `an-phu-m1` (`packages/content/src/an-phu-m1.ts`), đối chiếu với Game Design Document (GDD v1.3), các màn hình thiết kế (`docs/design/screens/`) và các giả định hợp lý cho bản cắt M1 (PLAN-M1).

| Tham số / Trường dữ liệu | Giá trị | Nguồn GDD / Thiết kế | Ghi chú / Căn cứ giả định |
|---|---|---|---|
| `map.id` | `'an_phu'` | GDD §4.1 (dòng 195), §15 (dòng 1236) | Mã bản đồ thành phố 2D An Phú. |
| `map.version` | `1` | GDD §15 (dòng 1237) | Phiên bản hình học bản đồ. |
| `map.width` | `1000` | T04 (dòng 11), `01-setup-map.html` | Lưới tọa độ bản đồ 1000×700. |
| `map.height` | `700` | T04 (dòng 11), `01-setup-map.html` | Lưới tọa độ bản đồ 1000×700. |
| `regions.industrial.households` | `18_400` | `01-setup-map.html` (dòng 137) | "Số khách (hộ): ≈ 18.400 hộ" tại Khu Công Nghiệp. |
| `regions.industrial.outletCount` | `6` | T04 (dòng 11), PLAN-M1 (dòng 7) | 12 tạp hóa tổng phân bổ đều cho 2 vùng mở (6 KCN + 6 Dân Cư). |
| `regions.industrial.weeklyRentVnd` | `4_200_000` | `01-setup-map.html` (dòng 140) | "Tiền thuê kho: 4,2 tr/tuần" tại KCN. |
| `regions.residential.households` | `20_000` | Giả định | Quy mô hộ gia đình điển hình của khu dân cư đô thị tại An Phú. |
| `regions.residential.outletCount` | `6` | T04 (dòng 11), PLAN-M1 (dòng 7) | 6 tạp hóa tại Khu Dân Cư trong tổng 12 tạp hóa của M1 slice. |
| `regions.residential.weeklyRentVnd` | `3_500_000` | Giả định | Giá thuê kho bãi khu dân cư thấp hơn khu công nghiệp tập trung. |
| `regions.central_market.households` | `0` | Giả định | Khu khóa trong M1 slice; chưa có cohort hoạt động. |
| `regions.central_market.outletCount` | `0` | Giả định | Khu khóa trong M1 slice; chưa có tạp hóa hoạt động. |
| `regions.central_market.weeklyRentVnd` | `6_000_000` | Giả định | Vị trí trung tâm thành phố có giá thuê mặt bằng cao nhất. |
| `regions.new_urban.households` | `0` | Giả định | Khu khóa trong M1 slice. |
| `regions.new_urban.outletCount` | `0` | Giả định | Khu khóa trong M1 slice. |
| `regions.new_urban.weeklyRentVnd` | `5_500_000` | Giả định | Khu đô thị mới hiện đại, chi phí mặt bằng cận trung tâm. |
| `regions.suburban.households` | `0` | Giả định | Khu khóa trong M1 slice. |
| `regions.suburban.outletCount` | `0` | Giả định | Khu khóa trong M1 slice. |
| `regions.suburban.weeklyRentVnd` | `2_500_000` | Giả định | Vùng ven đô ngoại ô có giá thuê rẻ nhất. |
| `outlets[ind_gate_*].position` | `(610,155)`, `(625,160)`, `(640,165)` | `01-setup-map.html` (dòng 106), T04 | Phía Đông, cụm Nhà Máy gần cổng nhà máy (tọa độ pin gốc 625,158). |
| `outlets[ind_dorm_*].position` | `(730,135)`, `(745,140)`, `(760,145)` | `01-setup-map.html` (dòng 107), T04 | Phía Đông, cụm Ký Túc Xá công nhân (tọa độ pin gốc 735,132). |
| `outlets[res_mkt_*].position` | `(170,210)`, `(185,220)`, `(200,230)` | `01-setup-map.html` (dòng 69), T04 | Phía Tây, cụm Chợ Dân Sinh trong Khu Dân Cư. |
| `outlets[res_ave_*].position` | `(270,175)`, `(285,185)`, `(300,195)` | `01-setup-map.html` (dòng 69), T04 | Phía Tây, trục Phố Trung Tâm trong Khu Dân Cư. |
| `outlets[*].shelfCapacityPacks` | `800` – `1_500` | GDD §4.1 (dòng 191), Giả định | Dung lượng kệ thực tế của tạp hóa GT (mini fixture: 1000). |
| `outlets[*].creditLimitVnd` | `16_000_000` – `40_000_000` (T32: ×2) | `02-dms-week.html` (dòng 73), Giả định | Hạn mức tín dụng mua hàng trả chậm cho từng tạp hóa đối tác. |
| `outlets[*].receivableDays` | `7` (T32: từ 14) | GDD §4.10 (dòng 337), §15 (dòng 1305) | Rút ngắn còn 7 ngày để vòng quay công nợ không chặn doanh số sell-in (xem mục T32 bên dưới). |
| `outlets[*].storage` | `ambient` / `chilled` | GDD §4.6 (dòng 262), Giả định | ~33% tạp hóa có tủ lạnh bảo quản (chilled) phục vụ sữa chua C06. |
| `c01_water_500ml.wholesalePriceVnd` | `4_000` | GDD §4.6 (dòng 257), §4.13 (dòng 429) | Giá sỉ chai 500ml, biên sỉ 20% so với giá vốn 3.200đ. |
| `c01_water_500ml.shelfPriceVnd` | `5_000` | GDD §4.13 (dòng 429) | Giá kệ tham chiếu, biên tạp hóa 20% (markup chuẩn ngành nước). |
| `c01_water_1500ml.wholesalePriceVnd`| `8_000` | GDD §4.6 (dòng 257), Giả định | Giá sỉ chai 1,5L, quy cách 3 suất chuẩn. |
| `c01_water_1500ml.shelfPriceVnd` | `10_000` | GDD §4.13 (dòng 429), Giả định | Giá kệ chai 1,5L (biên bán lẻ 20%). |
| `c01_water_pack6.wholesalePriceVnd` | `22_000` | GDD §4.6 (dòng 257), Giả định | Giá sỉ lốc 6 chai 500ml, chiết khấu số lượng. |
| `c01_water_pack6.shelfPriceVnd` | `28_000` | GDD §4.13 (dòng 429), Giả định | Giá kệ lốc 6 chai. |
| `c07_noodle_cup.wholesalePriceVnd` | `10_000` | `02-dms-week.html` (dòng 102), GDD §12.3 | Giá sỉ mì ly 65g chuẩn thiết kế. |
| `c07_noodle_cup.shelfPriceVnd` | `12_000` | GDD §12.3 (dòng 1118), fixtureMini | Giá kệ mì ly 65g, biên bán lẻ ~16,7%. |
| `c07_noodle_pack.wholesalePriceVnd` | `3_600` | `02-dms-week.html` (dòng 102) | Giá sỉ mì gói 75g thiết kế. |
| `c07_noodle_pack.shelfPriceVnd` | `4_500` | GDD §4.13 (dòng 429), Giả định | Giá kệ mì gói 75g thông dụng (biên bán lẻ 20%). |
| `c07_noodle_box.wholesalePriceVnd` | `98_000` | `02-dms-week.html` (dòng 102) | Giá sỉ thùng 30 gói thiết kế. |
| `c07_noodle_box.shelfPriceVnd` | `120_000` | GDD §4.13 (dòng 429), Giả định | Giá kệ thùng 30 gói (biên bán lẻ 18,3%). |
| `c06_yogurt_single.wholesalePriceVnd`| `6_000` | GDD §4.6 (dòng 262), §4.13 (dòng 429) | Giá sỉ hũ sữa chua 100g, biên sỉ 25% trên giá vốn 4.500đ. |
| `c06_yogurt_single.shelfPriceVnd` | `7_500` | GDD §4.13 (dòng 429) | Giá kệ hũ sữa chua 100g (biên tạp hóa 20%). |
| `c06_yogurt_pack4.wholesalePriceVnd` | `22_000` | GDD §4.6 (dòng 262), Giả định | Giá sỉ lốc 4 hũ sữa chua. |
| `c06_yogurt_pack4.shelfPriceVnd` | `28_000` | GDD §4.13 (dòng 429), Giả định | Giá kệ lốc 4 hũ sữa chua. |
| `c06_probiotic_drink.wholesalePriceVnd`| `7_000` | GDD §4.6 (dòng 262), Giả định | Giá sỉ chai men sống 65ml. |
| `c06_probiotic_drink.shelfPriceVnd` | `9_000` | GDD §4.13 (dòng 429), Giả định | Giá kệ chai men sống (biên bán lẻ 22%). |
| `c16_detergent_powder.wholesalePriceVnd`| `25_000` | `01-setup-map.html` (dòng 124), GDD §4.6 | Giá sỉ bột giặt gói 800g (16 lần giặt), biên sỉ 24%. |
| `c16_detergent_powder.shelfPriceVnd` | `31_000` | GDD §4.13 (dòng 429) | Giá kệ bột giặt gói 800g (biên tạp hóa ~19,4%). |
| `c16_liquid_pouch.wholesalePriceVnd` | `65_000` | GDD §4.6 (dòng 272), Giả định | Giá sỉ nước giặt túi 2kg (40 lần giặt). |
| `c16_liquid_pouch.shelfPriceVnd` | `80_000` | GDD §4.13 (dòng 429), Giả định | Giá kệ nước giặt túi 2kg (biên bán lẻ 18,8%). |
| `c16_softener_bottle.wholesalePriceVnd`| `38_000` | GDD §4.6 (dòng 272), Giả định | Giá sỉ nước xả vải chai 1L (25 lần giặt). |
| `c16_softener_bottle.shelfPriceVnd` | `48_000` | GDD §4.13 (dòng 429), Giả định | Giá kệ nước xả vải chai 1L (biên bán lẻ 20,8%). |
| `suppliers[sup_hung_phu].offers` | Mì ly: 7.000đ (LT 3d, MOQ 60)<br>Mì gói: 2.600đ (LT 3d, MOQ 100)<br>Thùng mì: 70.000đ (LT 5d, MOQ 10) | `03-erp.html` (dòng 91-93) | Nhà cung cấp Thực phẩm Hưng Phú chuẩn màn hình ERP. |
| `suppliers[sup_binh_minh].offers` | Mì ly: 7.200đ (LT 2d, MOQ 40)<br>Mì gói: 2.600đ (LT 4d, MOQ 80)<br>Thùng mì: 72.000đ (LT 3d, MOQ 5) | `03-erp.html` (dòng 92, 125) | Nhà cung cấp Bình Minh: giao nhanh hơn mì ly (2 ngày) với giá vốn 7.200đ. |
| `suppliers[sup_dong_nai].offers` | Nước 500ml: 3.200đ (LT 2d)<br>Nước 1.5L: 6.400đ (LT 2d)<br>Lốc 6: 17.500đ (LT 3d) | Giả định | Nhà cung cấp nước giải khát Đồng Nai, biên sỉ doanh nghiệp ~20%. |
| `suppliers[sup_sua_viet].offers` | Hũ: 4.500đ (LT 2d)<br>Lốc 4: 16.500đ (LT 2d)<br>Men sống: 5.200đ (LT 3d) | Giả định | Nhà cung cấp sữa chua chuỗi lạnh, lead time ngắn 2 ngày để giữ date. |
| `suppliers[sup_hoa_chat_sg].offers` | Bột giặt: 19.000đ (LT 3d)<br>Nước giặt: 50.000đ (LT 3d)<br>Nước xả: 29.000đ (LT 4d) | Giả định | Nhà cung cấp hóa mỹ phẩm gia dụng, biên gộp doanh nghiệp ~23-24%. |
| `cohort_ind_gate.count` | `10_000` | `01-setup-map.html` (dòng 147), Giả định | Phân bổ công nhân ca chính gần cổng nhà máy. |
| `cohort_ind_dorm.count` | `8_400` | `01-setup-map.html` (dòng 148), Giả định | Phân bổ lao động ở trọ KTX, tổng 2 cụm KCN đúng 18.400 hộ. |
| `cohort_res_market.count` | `10_000` | Giả định | Hộ dân cư quanh khu vực chợ dân sinh. |
| `cohort_res_avenue.count` | `10_000` | Giả định | Hộ dân cư mặt tiền phố trung tâm, tổng Khu Dân Cư đúng 20.000 hộ. |
| `cohorts[ind].weeklyDemandUnits` | C01: 8, C07: 6–7, C06: 3–4, C16: 12–14 | GDD §4.13 (dòng 430) | KCN có hệ số nhu cầu mì ly/gói cao hơn (hệ số 1,4 thiết kế). |
| `cohorts[res].weeklyDemandUnits` | C01: 8, C07: 4, C06: 5–6, C16: 18 | GDD §4.13 (dòng 430) | Khu Dân Cư có nhu cầu sữa chua và giặt xả cao hơn hộ công nhân. |
| `cohorts[ind].weeklyEnvelopeVnd` | C01: 50k, C07: 80k-85k, C06: 30k-35k, C16: 30k-35k | Giả định / §4.2 | Ngân sách chi tiêu tuần cho FMCG, đảm bảo `demand × refPrice ≤ envelope`. |
| `cohorts[res].weeklyEnvelopeVnd` | C01: 60k, C07: 60k, C06: 50k-55k, C16: 50k | Giả định / §4.2 | Ngân sách hộ dân cư thu nhập trung bình-khá. |
| `cohorts[ind].priceSensitivityBps` | `25_000` (β = 2.5) | GDD §4.13 (dòng 422, 427) | Độ nhạy giá của phân khúc công nhân ca KCN (β mì ăn liền = 2,5). |
| `cohorts[res].priceSensitivityBps` | `18_000` (β = 1.8) | GDD §4.13 (dòng 424, 427) | Độ nhạy giá phân khúc gia đình đô thị (bình quân các ngành C06/C16). |
| `roles.sales.baseWeeklyWageVnd` | `4_000_000` | `04-hrms.html` (dòng 79) | "Lương Sales mỗi tuần: 4,0 tr" (tương đương 16 tr/tháng). |
| `roles.sales.dailyCapacity` | `8` | `04-hrms.html` (dòng 80) | 16 tạp hóa / 2 nhân sự = 8 tạp hóa/ngày/nhân sự. |
| `roles.warehouse.baseWeeklyWageVnd`| `3_200_000` | `04-hrms.html` (dòng 86) | "Lương Kho mỗi tuần: 3,2 tr" (tương đương 12,8 tr/tháng). |
| `roles.warehouse.dailyCapacity` | `1000` (T32: từ 450) | `04-hrms.html` (dòng 87), Giả định | 2.000 gói xuất/ngày cho 2 người; 450 chỉ cho 6.300 gói/tuần, thấp hơn mức tạp hóa có thể nhận. |
| `roles.admin.baseWeeklyWageVnd` | `3_600_000` | `04-hrms.html` (dòng 93) | "Lương Admin mỗi tuần: 3,6 tr" (tương đương 14,4 tr/tháng). |
| `roles.admin.dailyCapacity` | `120` | `04-hrms.html` (dòng 94) | 120 đơn xử lý/ngày cho 1 nhân sự admin. |
| `startingCashVnd` | `500_000_000` | GDD §4.1 (dòng 191), §15 (dòng 1254), T04 | 500 triệu đồng tiền mặt đầu trận. |
| `startingWarehouseCapacityUnits` | `12_000` | GDD §4.1 (dòng 191), §15 (dòng 1255) | 12.000 đơn vị sức chứa kho chuẩn. |
| `startingOutletCount` | `6` | T04 (dòng 11), PLAN-M1 (dòng 7) | 12 tạp hóa của M1 slice phân bổ cho 2 vùng mở (6 tạp hóa/vùng). |
| `startingWorkforce` | `sales: 2, warehouse: 2, admin: 1` | GDD §4.1 (dòng 191), §15 (dòng 1261-1264) | Đội ngũ nhân sự ban đầu 5 người, quỹ lương 18,0 tr/tuần. |
| `startingInventory` | 12 SKU, 6.011 đơn vị sức chứa (T32) | GDD §4.1, §12.3 | Mỗi SKU có tồn đầu kỳ ở giá vốn NCC rẻ nhất; xem công thức bên dưới. |

## T32 — Cân bằng để người chơi hợp lý có lãi

**Tín dụng và kỳ hạn.** Lương 18,0 tr/tuần (5 người), thuê KCN 4,2 tr, dân cư 3,5 tr. Công nợ tối đa quay vòng mỗi tuần = hạn mức × 7 / receivableDays. Trước: 14 ngày, KCN 67 tr → 33,5 tr/tuần (trần lãi gộp ≈10 tr < lương). Sau: 7 ngày, hạn mức ×2 → KCN 134 tr/tuần, dân cư 184 tr/tuần. Yêu cầu ≥ 3 × lương + thuê = 3×18 + 4,2 = 58,2 tr; KCN đạt 2,3 lần, dân cư 3,2 lần. Vẫn còn căng vốn: một tạp hóa chỉ nhận thêm hàng khi hóa đơn cũ được thu.

**Tồn đầu kỳ.** Cầu kỳ vọng mỗi SKU/tuần = Σ(cohort.count × weeklyDemandUnits[cat]) / 4 người bán / 3 SKU cùng ngành / standardUnits của SKU. Tổng ≈159.000 đơn vị sức chứa, vượt xa kho 12.000 và năng lực xuất 14.000 gói/tuần, nên nhân hệ số s = 6.000/159.000 ≈ 0,038 (xấp xỉ một tuần hàng xuất được, nửa kho) rồi làm tròn: nước 960/320/160, mì ly/gói/thùng 620/620/20, sữa chua 550/140/550, bột giặt/nước giặt/nước xả 120/50/75. Tổng 6.011 đơn vị sức chứa, ≈28 tr giá vốn.

**Nhân sự.** Giữ 2 sales / 2 kho / 1 admin (lương không đổi). Nâng dailyCapacity kho 450 → 1000: 2×1000×7 = 14.000 gói/tuần ≥ 6.011 tồn đầu.

**Đo (50 seed, 12 tuần; `node packages/test-harness/src/experiments/economy.ts`).**
Trước (docs/reviews/economy-m1.md §4):
```text
current script: median_weekly_profit=-17428500 mean=-17285075 median_rev=1905000 median_share=4153bps median_W12_cash=287303500
```
Sau (người chơi giả lập `match.ts` đang được agent khác sửa nên số chịu ảnh hưởng chung):
```text
current script: median_weekly_profit=-3460000 mean_profit=-3833062 range=[-17016000, 15009000] median_rev=49800000 median_share=9642bps median_W12_cash=388004600
price index 100% + PO to 7 days cover: median_weekly_profit=-2006000 mean_profit=-2392615 range=[-13300000, 7792000] median_rev=54904000 median_share=9674bps median_W12_cash=408021200
price index 95% + PO to 14 days cover: median_weekly_profit=235100 mean_profit=914502 range=[-10810000, 12000000] median_rev=69450000 median_share=9766bps median_W12_cash=417157500
```
Trung vị lãi tuần 6–12 (đo riêng): current -0,42 tr; 100%+7d -0,12 tr; 95%+14d +1,06 tr (p90 +11,9 tr trên doanh thu 69 tr ⇒ biên ròng tối đa ≈17% < 30%). Cập nhật T36: sim đã ghi sổ `rent` (4,2 tr/tuần KCN) và `logistics` (hằng `LOGISTICS_PER_PACK_VND = 300`đ/gói trong `round.ts`, giả định vì GDD §2.2 không nêu số); trung vị lãi tuần 1–12 (50 seed) còn -12,95 tr / -12,07 tr / -11,54 tr cho ba chính sách trên.

## T57 — G2 measurement definitions (events off)

`g2-balance` uses `logit-v2`, seeds 1–20 for iteration and 1–50 for the final run, all eight open region × category seats. Prices are 95/100/105/110%, cover is 7/14/21 days; the default is 100%, 14 days. Only the week-one price command differs from `playerCommands(state, content, previous, cover)`.

1. **Static channel capacity:** reachable weekly standard units = Σ regional cohort count × category weekly demand × `10000/(10000 + noBuyWeightBps)`, divided by the category's arithmetic mean `pack.standardUnits`. Allocate each outlet's once-weekly shelf turnover **and shared credit** by that category's share of regional reachable packs. Sum `min(allocated shelf packs, allocated credit / arithmetic mean wholesale price × 7 / receivableDays)`; chilled categories can use chilled outlets only. Add regional category local supply `dailyPacksPerSku × SKU count × 7`. Require capacity/reachable ≥1.2 in every seat. This is the specified aggregate static approximation, not a throughput guarantee for heterogeneous packs or a single company's warehouse.
2. **Fill:** within each seed, weeks 4–12, weight the player's non-null `clusterSku.demandServedBps` by `shelfSold` packs; then take the median across seeds. Require 60–90% in every seat. This field measures **all sellers' consumer demand served in the player's reported cluster/SKU rows**, not player order fulfillment; no-demand rows are excluded, zero sold packs gives zero fill.
3. **Weekly profit:** default plan, median across seeds separately for each week 6–12 must be positive in every seat. At most one seat may instead be positive for every week 8–12.
4. **Net margin:** within each seed/plan, 12-week ledger profit divided by 12-week wholesale revenue; median across seeds, then maximum across the 12 plans. Require ≤25% in every seat. Zero revenue is a failure, not a dropped observation.
5. **Interior optimum:** at cover 14, the unique highest median 12-week profit among the four prices must be at 100 or 105 in every seat (ties do not establish an interior optimum).
6. **NPC wins:** default plan, highest 12-week profit across all four companies, using revenue minus cogs/wages/rent/logistics/spoilage/hiring/severance from the ledger. Tied winners split one win equally. Denominator is all seed × seat matches; each NPC profile must win ≤40%.

Diagnostics report median default-plan total profit/revenue/gross margin VND/payroll+rent+logistics/packs sold, W12 value share, weeks 4–12 fill, maximum plan net margin, cover-14 optimum and midpoint packs elasticity 95→110 (negative required to preserve price response). Gross margin is revenue minus cogs, before operating costs. The shared experiment CSV lacks fill, NPC profit and cost breakdown; the summary therefore runs an extra default-plan match per seed/seat to obtain these directly, without changing the shared experiment API. CSV/manifest still record all 96 paired arms.

### T57 numeric assumptions (supersede earlier seed rows where changed)

| Field(s) | Old → new | Basis / why |
|---|---|---|
| Industrial / residential weekly rent | 4,200,000 → 1,050,000 / 3,500,000 → 875,000 | assumption — smaller shared depot, consistent with a smaller active catchment. Locked regions unchanged. |
| Sales / warehouse / admin weekly wage | 4,000,000 → 1,000,000 / 3,200,000 → 800,000 / 3,600,000 → 900,000 | assumption — weekly instead of approximately monthly-scale wage; unchanged five-person starting workforce costs 4.5M/week rather than 18M. |
| Warehouse daily capacity | 1000 → 1250 | assumption — 17,500 packs/week with two staff; remove the staff ceiling without adding headcount. |
| `logisticsPerPackVnd` | absent (300 fallback) → 100 explicitly | assumption — consolidated short local delivery route; not a contract/default change. |
| Industrial / residential households | 18,400 → 4600 / 20,000 → 5000 | assumption — active catchment of six outlets, not the whole district; divide cohort counts by four consistently. |
| Cohort counts: ind_gate / ind_dorm / res_market / res_avenue | 10,000 → 2500 / 8400 → 2100 / 10,000 → 2500 / 10,000 → 2500 | assumption — preserve regional composition and exact household sum. Demand units and household envelopes unchanged. |
| Industrial cohort price sensitivity (both) | 25,000 → 100,000 | assumption — retain β10 after price-response probes; this utility coefficient is not an estimated quantity elasticity. |
| Residential cohort price sensitivity (both) | 18,000 → 100,000 | assumption — same retained absolute-price utility coefficient; not empirical calibration. |
| Shelf capacity: ind_gate_01, ind_dorm_02, res_mkt_01, res_mkt_02 | 1200 → 9600 | assumption — shelf/credit throughput provision, ×8 from the old undersized channel. |
| Shelf capacity: ind_gate_02, ind_gate_03, ind_dorm_01, res_mkt_03, res_ave_03 | 1000 → 8000 | assumption — same ×8 capacity provision. |
| Shelf capacity: ind_dorm_03 | 800 → 6400 | assumption — same ×8 provision. |
| Shelf capacity: res_ave_01, res_ave_02 | 1500 → 12,000 | assumption — same ×8 provision. |
| Credit: ind_gate_01, res_mkt_01, res_mkt_02 | 30M → 240M | assumption — same ×8 revolving-credit headroom; not starting company cash. |
| Credit: ind_gate_02, ind_dorm_02, res_ave_03 | 24M → 192M | assumption — same ×8 headroom. |
| Credit: ind_gate_03, ind_dorm_01, res_mkt_03 | 20M → 160M | assumption — same ×8 headroom. |
| Credit: ind_dorm_03 | 16M → 128M | assumption — same ×8 headroom. |
| Credit: res_ave_01, res_ave_02 | 40M → 320M | assumption — same ×8 headroom. |
| Supplier and opening-lot unit cost: c01_water_500ml | 3200 → 2800 | assumption — 30% wholesale margin; reference sale prices unchanged. |
| Supplier and opening-lot unit cost: c01_water_1500ml | 6400 → 5600 | assumption — same 30% margin. |
| Supplier and opening-lot unit cost: c01_water_pack6 | 17,500 → 15,400 | assumption — same 30% margin. |
| Supplier and opening-lot unit cost: c06_yogurt_single | 4500 → 4200 | assumption — same 30% margin. |
| Supplier and opening-lot unit cost: c06_yogurt_pack4 | 16,500 → 15,400 | assumption — same 30% margin. |
| Supplier and opening-lot unit cost: c06_probiotic_drink | 5200 → 4900 | assumption — same 30% margin. |
| Hưng Phú offer and opening-lot unit cost: c07_noodle_cup | 7000 → 7200 | assumption — keep the best plan's net margin below 25%, without changing the reference sale price. |
| Bình Minh offer unit cost: c07_noodle_cup | 7200 → 7400 | assumption — retain its 200 VND speed premium. |
| Both supplier offers and opening-lot unit cost: c07_noodle_pack | 2600 → 2700 | assumption — constrain the high-volume noodle plan's net margin. |
| Hưng Phú offer and opening-lot unit cost: c07_noodle_box | 70,000 → 72,000 | assumption — same margin constraint. |
| Bình Minh offer unit cost: c07_noodle_box | 72,000 → 74,000 | assumption — retain its 2000 VND speed premium. |
| C01 no-buy weight | 2500 → 12,000 | assumption — reference no-buy 54.55%, rather than 20%; reduce the water supply plateau and improve the price decision. |
| C06 no-buy weight | 2500 → 10,000 | assumption — reference no-buy 50%; reduce chilled demand relative to the two chilled outlets. |
| C07 supplier β | 20,000 → 10,000 | assumption — β1 instead of β2, avoid over-rewarding the permanently discounted cost leader. |
| Every local-supply row `priceBps` | 10,000 → 8000 | assumption — cheaper unbranded local alternatives, to test absolute-price competition rather than subsidy to companies. |
| Local capacity: ind_factory_gate C01 / C07 / C06 / C16 | 508 → 89 / 516 → 90 / 381 → 67 / 76 → 13 | assumption — old heuristic ×1/4 catchment ×0.7 finite stock, rounded; actual local share must be measured, not inferred from this capacity. |
| Local capacity: ind_worker_dorm C01 / C07 / C06 / C16 | 427 → 75 / 506 → 89 / 240 → 42 / 54 → 10 | assumption — same catchment/finite-stock factor (rounding the quarter-size probe). |
| Local capacity: res_market_square C01 / C07 / C06 / C16 | 508 → 89 / 344 → 50 / 476 → 83 / 97 → 17 | assumption — same catchment/finite-stock factor; further trim C07 from the 60-pack probe so its near-90% fill has headroom. |
| Local capacity: res_central_avenue C01 / C07 / C06 / C16 | 508 → 89 / 344 → 50 / 571 → 100 / 97 → 17 | assumption — same catchment/finite-stock factor and C07 headroom. |

SKU reference wholesale/shelf prices, pack sizes, demand units/envelopes, opening quantities, opening expiry, initial cash, initial workforce, 12k warehouse and receivable days are unchanged. Laundry supplier/opening costs are restored to the original values; no-buy and supplier β not listed above remain unchanged. Earlier T32/T56 rows remain the historical baseline, not the current calibration.

### T57 exploration log (not acceptance evidence)

Single-seed probes are only quick diagnostics; decisions require the paired 20-seed grid and final 50-seed run. All figures below are assumptions, not real-market calibration.

| Probe | Changes tested | G2 result / reason not retained unchanged |
|---|---|---|
| Cost + unrestricted channel | Wages/rent ÷4, logistics 100, warehouse/staff ×5, outlet shelf/credit ×32 | Seed 1: capacity 1.372× minimum, all W6–12 profitable, NPC maximum 25%; fill 86.19–95.96%, maximum margin 33.77%, all eight optima 110. Large shops alone do not make price meaningful. |
| Smaller catchment + β6 | Households/cohorts/local capacity ÷4, outlet shelf/credit ×8, warehouse 15k, warehouse capacity 1250/day, local price 90%, consumer β6 | Seed 1: capacity 1.372×, fill 81.70–96.84%, maximum margin 29.25%, all eight optima still 110. Costs alone do not solve the optimum; local finite supply and pack mix matter. |
| β10 + contribution margins | 12k warehouse; local price 80%, local capacity 70% of quarter-catchment heuristic; 30% supplier margin for water/yogurt/laundry | Seed 1: capacity 1.222×, fill 62.76–90.37%, maximum margin 26.65%, only residential C07 has interior optimum. All seat elasticities negative. |
| Category outside choice / cost refinement | Water/yogurt no-buy weight 10k; C07 supplier β1; noodle costs +100/+200/+2000; restore original laundry costs | Seed 1: capacity 1.826×, fill 63.31–90.43%, maximum margin 24.79%, all W6–12 profitable, NPC wins zero; four of six G2 checks pass, but five seat optima remain outside. Sent to the full 20-seed grid rather than treating one seed as proof. |
| Paired 20-seed candidate | Same refinement, 12k warehouse, consumer β10, local price 80%, residential C07 local capacity 60 | PASS checks 1/3/4/6: minimum capacity 1.826×, all W6–12 profitable, maximum margin 24.80%, NPC wins zero. FAIL fill: 63.31–90.07% (0.07 percentage points over); FAIL optimum: industrial water and both yogurt seats prefer 110. Industrial water profit@105/110 = 87,046,500 / 87,743,750; industrial yogurt = 61,175,800 / 62,168,150; residential yogurt = 114,138,400 / 120,898,500. All eight seat elasticities negative. 753426 ms under concurrent load. |
| Larger warehouse / stronger local competition | Warehouse 24k, warehouse staff capacity 2500/day; local price 80% or 70%; β8–10 | Some single-seed price optima move inside, but eight-seed G1 becomes too elastic: −3.869 at 80% local, −4.578 at 70%, and −4.012 with β8. Lowering industrial β to 6 restores G1 but a probe has water fill 94.73% and water/laundry optima 110. These global changes are not retained. |
| Frozen final candidate | Relative to the paired 20-seed candidate: C01 no-buy 10k → 12k; both residential C07 local capacities 60 → 50 | Try to move the near-tied industrial water optimum and add noodle fill headroom without expanding the warehouse or breaking G1. Yogurt no-buy remains 10k: a 15k probe weakened fill without moving its optimum inside. Final acceptance uses all 50 paired seeds, not the single-seed probes. |

### T57 before/after

Before G2 (`npm run experiment -w packages/test-harness -- g2-balance --seeds 20`, original content; 498304 ms):

```text
G2 seeds=1..20 (20)
FAIL G2.1 minimum capacity/reachable=0.423 (>=1.2)
FAIL G2.2 fill 60–90% (each seat below)
FAIL G2.3 positive W6–12; late seats=8 (<=1, W8 latest)
PASS G2.4 maximum median net margin <=25% (each seat below)
FAIL G2.5 unique profit-maximising price=100 or 105 (each seat below)
PASS G2.6 COST_LEADER=28.75% (<=40%), COVERAGE_BUILDER=0.00% (<=40%), DIGITAL_OPTIMIZER=21.25% (<=40%)
Seat | capacity/demand | profit | revenue | gross margin VND | payroll+rent+logistics | packs | W12 share | demand-served | best net margin | best price | elasticity
industrial-C01 | 0.636 | -201244500 | 500520000 | 100200000 | 301444500 | 116815 | 15.06% | 29.38% | -26.27% | 110 | 0.000
  W6–12 profit: -17022500, -16548000, -17072000, -16548000, -17087000, -16548000, -17092000; cover14 profit@95/100/105/110: -226270500, -201244500, -176218500, -151192500
industrial-C07 | 2.455 | -125554200 | 532919200 | 157919000 | 283489500 | 56965 | 17.87% | 39.23% | -15.31% | 110 | -3.589
  W6–12 profit: -8795250, -8610100, -8519950, -9164550, -7564950, -8125200, -8411500; cover14 profit@95/100/105/110: -132605550, -125554200, -111930000, -84652650
industrial-C06 | 0.528 | -196108300 | 415170000 | 106534450 | 283567650 | 57226 | 19.48% | 47.60% | -39.89% | 110 | -0.888
  W6–12 profit: -22857000, -21026250, -14169750, -17745000, -12424500, -13862250, -13528500; cover14 profit@95/100/105/110: -218439800, -196108300, -185449350, -167489950
industrial-C16 | 0.423 | -205191600 | 268888000 | 63804000 | 268995600 | 8646 | 9.65% | 40.93% | -64.37% | 110 | -1.842
  W6–12 profit: -18248400, -20774550, -18899850, -17302200, -19698900, -20035500, -19232550; cover14 profit@95/100/105/110: -217983300, -205191600, -200635300, -193356000
residential-C01 | 0.630 | -194960000 | 481248000 | 96345600 | 291044850 | 110150 | 15.03% | 30.69% | -31.92% | 110 | -1.234
  W6–12 profit: -15901500, -16260000, -16065000, -16143750, -16078500, -16112000, -16071000; cover14 profit@95/100/105/110: -218337000, -194960000, -173242650, -155222700
residential-C07 | 2.458 | -42614350 | 806351000 | 240888500 | 283502850 | 85010 | 30.00% | 41.85% | 4.20% | 110 | -0.314
  W6–12 profit: -1063700, -1061000, -3736700, -693800, -921550, -1540250, -3029300; cover14 profit@95/100/105/110: -78312950, -42614350, -18332100, 30908300
residential-C06 | 0.527 | -197365000 | 419575000 | 107496800 | 275283300 | 57611 | 10.20% | 40.10% | -36.84% | 110 | -1.087
  W6–12 profit: -14835900, -18414500, -23348000, -13990400, -13753250, -13029500, -14639000; cover14 profit@95/100/105/110: -213771500, -197365000, -183521100, -163164650
residential-C16 | 0.425 | -111431700 | 643406000 | 153139500 | 264571200 | 21833 | 22.08% | 47.23% | -5.62% | 110 | -2.612
  W6–12 profit: -5869550, -6313250, -8456750, -10508150, -7755950, -8874800, -9439850; cover14 profit@95/100/105/110: -107876600, -111431700, -84297000, -62015250
```

Before, industrial · C07 · price 100 · cover 14 · seeds 1–50 (`npm run plan -w packages/test-harness -- --region industrial --category C07 --price 100 --cover 14 --seeds 50`):

```text
Tuần | Lãi (trung vị) | Tiền mặt (trung vị) | Thị phần % | Cảnh báo | Ngày hết hàng | Thị phần đối thủ %
T01 | -16.712.000 | 469.168.000 | 8.6 | 3 | 25 | cost_leader 10.8, coverage_builder 6.1, digital_optimizer 4.6
T02 | -16.971.600 | 436.815.000 | 7.4 | 3 | 12 | cost_leader 13.7, coverage_builder 5.9, digital_optimizer 5.0
T03 | -15.676.500 | 409.567.300 | 9.0 | 3 | 16 | cost_leader 10.3, coverage_builder 7.6, digital_optimizer 4.1
T04 | -10.645.600 | 390.694.200 | 17.2 | 3 | 31 | cost_leader 12.2, coverage_builder 10.9, digital_optimizer 4.6
T05 | -11.247.200 | 376.124.800 | 16.7 | 3 | 26 | cost_leader 8.1, coverage_builder 15.0, digital_optimizer 5.2
T06 | -9.874.600 | 358.818.200 | 17.3 | 3 | 25 | cost_leader 7.6, coverage_builder 15.3, digital_optimizer 5.4
T07 | -8.844.100 | 346.241.100 | 17.9 | 3 | 24 | cost_leader 5.2, coverage_builder 14.3, digital_optimizer 6.6
T08 | -8.956.300 | 331.699.600 | 17.5 | 3 | 20 | cost_leader 5.0, coverage_builder 13.8, digital_optimizer 5.4
T09 | -8.702.700 | 318.997.500 | 17.4 | 3 | 18 | cost_leader 4.9, coverage_builder 13.6, digital_optimizer 6.2
T10 | -8.383.400 | 310.642.100 | 18.4 | 3 | 20 | cost_leader 4.8, coverage_builder 13.5, digital_optimizer 7.5
T11 | -8.500.800 | 304.693.000 | 17.9 | 3 | 18 | cost_leader 4.8, coverage_builder 13.9, digital_optimizer 7.4
T12 | -8.420.400 | 298.662.200 | 17.9 | 3 | 18 | cost_leader 4.8, coverage_builder 14.0, digital_optimizer 7.1
Tổng lãi: p10 -189.471.800 / trung vị -128.393.000 / p90 -106.616.600
Tiền mặt cuối: p10 266.719.400 / trung vị 298.662.200 / p90 311.623.400 · seed thiếu tiền trả lương: 0/50 · vi phạm bất biến: 0
Seed tốt nhất: 24 · tệ nhất: 25 · thời gian: 20902 ms
```

After G2 (`npm run experiment -w packages/test-harness -- g2-balance`, final frozen content, seeds 1–50; 2174845 ms):

```text
G2 seeds=1..50 (50)
PASS G2.1 minimum capacity/reachable=1.868 (>=1.2)
PASS G2.2 fill range=63.31..89.40% (60–90%)
PASS G2.3 positive W6–12; late seats=0 (<=1, W8 latest)
PASS G2.4 maximum median net margin=24.98% (<=25%)
FAIL G2.5 optima industrial-C01=105; industrial-C07=100; industrial-C06=110; industrial-C16=100; residential-C01=95; residential-C07=105; residential-C06=110; residential-C16=100 (100 or 105)
PASS G2.6 COST_LEADER=2.00% (<=40%), COVERAGE_BUILDER=0.25% (<=40%), DIGITAL_OPTIMIZER=0.00% (<=40%)
PASS negative seat elasticities: -2.357, -2.797, -1.222, -4.296, -7.360, -1.377, -3.450, -3.954
Seat | capacity/demand | profit | revenue | gross margin VND | payroll+rent+logistics | packs | W12 share | demand-served | best net margin | best price | elasticity
industrial-C01 | 4.471 | 74806550 | 511182000 | 153354600 | 78548050 | 100475 | 54.38% | 69.70% | 18.93% | 105 | -2.357
  W6–12 profit: 7650000, 7650000, 6107250, 6884950, 5725000, 5705750, 5701350; cover14 profit@95/100/105/110: 55057850, 74806550, 82909250, 80177000; W12 local value share=45.62%
industrial-C07 | 3.887 | 191767200 | 972513800 | 269450450 | 77537150 | 95095 | 63.41% | 89.40% | 23.31% | 100 | -2.797
  W6–12 profit: 15467400, 20649450, 21450000, 23573550, 22480050, 24135150, 23232000; cover14 profit@95/100/105/110: 151843500, 191767200, 177147600, 134026700; W12 local value share=28.38%
industrial-C06 | 1.905 | 42210400 | 376762000 | 113028600 | 70818200 | 35724 | 52.63% | 63.31% | 17.03% | 110 | -1.222
  W6–12 profit: 5728300, 2132900, 4182100, 2046900, 2046900, 2436900, 2046900; cover14 profit@95/100/105/110: 35532200, 42210400, 61175800, 62189900; W12 local value share=47.37%
industrial-C16 | 2.188 | 44303050 | 474989000 | 112234500 | 67931400 | 11356 | 68.39% | 64.29% | 10.53% | 100 | -4.296
  W6–12 profit: 3182800, 3255750, 3209700, 3227500, 3227500, 3182800, 3242400; cover14 profit@95/100/105/110: 42558100, 44303050, 39740850, 33068050; W12 local value share=31.60%
residential-C01 | 4.274 | 49734050 | 411988000 | 123596400 | 73839250 | 82261 | 31.76% | 74.75% | 14.75% | 95 | -7.360
  W6–12 profit: 7701800, 5757000, 4813750, 2318400, 1785450, 1672150, 1772800; cover14 profit@95/100/105/110: 57948500, 49734050, 40647350, 28151700; W12 local value share=42.62%
residential-C07 | 3.799 | 169329900 | 873889600 | 243163300 | 73831450 | 79443 | 69.27% | 89.13% | 24.98% | 105 | -1.377
  W6–12 profit: 25078300, 15436600, 14486200, 14794000, 14794000, 14794000, 14794000; cover14 profit@95/100/105/110: 154198700, 169329900, 176645800, 128579400; W12 local value share=30.68%
residential-C06 | 1.868 | 103398350 | 580575000 | 174172500 | 70774150 | 54036 | 53.10% | 63.94% | 23.07% | 110 | -3.450
  W6–12 profit: 7452100, 8652000, 11012250, 10724050, 7644800, 7613350, 7644800; cover14 profit@95/100/105/110: 76086200, 103398350, 114137600, 120890600; W12 local value share=46.90%
residential-C16 | 2.359 | 98779350 | 699575500 | 165222000 | 66442600 | 16480 | 68.94% | 64.10% | 18.17% | 100 | -3.954
  W6–12 profit: 10144950, 7912700, 7942200, 7912700, 7942200, 7912700, 7942200; cover14 profit@95/100/105/110: 91897000, 98779350, 93991350, 90891750; W12 local value share=31.06%
```

**Disposition:** retain this five-check candidate, not a G2 pass. Check 5 fails in three seats: industrial C06's 110% beats the best interior price 105% by **1,014,100 VND**; residential C06's 110% beats 105% by **6,753,000 VND**; residential C01's 95% beats the best interior price 100% by **8,214,450 VND**. The other five seats have unique interior optima. All seat elasticities remain negative; only the separate industrial/C07 G1 control is required to be within [−3.5, −0.7]. The six-check integration test stays `it.skip('G2 balance (enable when T57 passes)', ...)`. The experiment CLI exits 0 when measurement completes even when a printed gate fails; its exit code does not mean G2 passed.

W12 local value shares are **28.38–47.37%** across the default seats: noodles/laundry are near one third, water/yogurt are 42.62–47.37%. This does not establish the requested approximate one-third pack-sales calibration; it remains a known limitation, not another claimed pass.

After, industrial · C07 · price 100 · cover 14 · seeds 1–50 (same plan command; final frozen candidate):

```text
Tuần | Lãi (trung vị) | Tiền mặt (trung vị) | Thị phần % | Cảnh báo | Ngày hết hàng | Thị phần đối thủ %
T01 | -2.000 | 486.104.000 | 18.4 | 3 | 22 | cost_leader 25.9, coverage_builder 28.3, digital_optimizer 22.4
T02 | 5.648.000 | 469.864.000 | 23.9 | 3 | 19 | cost_leader 30.6, coverage_builder 27.9, digital_optimizer 24.7
T03 | 8.251.500 | 449.928.700 | 29.6 | 3 | 20 | cost_leader 32.8, coverage_builder 29.6, digital_optimizer 24.7
T04 | 10.133.500 | 457.141.800 | 39.7 | 3 | 28 | cost_leader 28.6, coverage_builder 33.0, digital_optimizer 19.1
T05 | 13.996.800 | 457.562.900 | 43.3 | 3 | 28 | cost_leader 29.9, coverage_builder 35.6, digital_optimizer 21.3
T06 | 15.456.600 | 467.729.500 | 48.0 | 3 | 28 | cost_leader 19.7, coverage_builder 36.1, digital_optimizer 23.9
T07 | 18.666.300 | 476.820.100 | 53.4 | 3 | 21 | cost_leader 16.9, coverage_builder 38.3, digital_optimizer 24.4
T08 | 21.450.000 | 491.703.100 | 60.3 | 3 | 21 | cost_leader 10.9, coverage_builder 47.6, digital_optimizer 23.6
T09 | 23.569.500 | 503.658.300 | 63.4 | 3 | 14 | cost_leader 10.2, coverage_builder 50.0, digital_optimizer 24.7
T10 | 22.370.700 | 526.307.000 | 63.4 | 3 | 14 | cost_leader 8.2, coverage_builder 53.1, digital_optimizer 27.8
T11 | 24.131.100 | 550.732.500 | 63.4 | 3 | 14 | cost_leader 8.2, coverage_builder 52.1, digital_optimizer 29.5
T12 | 23.191.500 | 574.607.000 | 63.4 | 3 | 14 | cost_leader 8.2, coverage_builder 51.3, digital_optimizer 29.5
Tổng lãi: p10 80.731.300 / trung vị 184.495.000 / p90 221.611.700
Tiền mặt cuối: p10 509.622.700 / trung vị 574.607.000 / p90 612.510.500 · seed thiếu tiền trả lương: 0/50 · vi phạm bất biến: 0
Seed tốt nhất: 39 · tệ nhất: 25 · thời gian: 25862 ms
```

Both runs use `logit-v2`, the week-one price command and the same replenishment policy. The plan CLI uses nearest-rank percentiles (lower middle at 50 seeds), whereas the experiment averages the two middle observations; their displayed medians can therefore differ. The separate requested plan output is recorded verbatim, not substituted for G2's paired default-arm measurements.

Final G1 (`npm run experiment -w packages/test-harness -- price-response --seeds 8`, 107523 ms):

```text
v2-base-95 | 100587 | 151267100 | 61.85
v2-base-100 | 93509.5 | 167990550 | 63.41
v2-base-105 | 80833 | 152028650 | 54.97
v2-base-110 | 67252.5 | 125332750 | 44.13
v2-base | -2.7143
```

PASS G1: median packs decrease strictly at every price step; midpoint arc elasticity −2.7143 is inside [−3.5, −0.7].

### T57 acceptance tests and fixture ownership

Frozen-candidate runs (not the earlier exploratory runs):

| Command | Actual summary / outcome |
|---|---|
| `npm run experiment -w packages/test-harness -- g2-balance` | 50 seeds: PASS G2.1/2/3/4/6; FAIL G2.5 in three seats, quantified above. CLI exit 0 is measurement completion, not gate success. |
| `npm run experiment -w packages/test-harness -- price-response --seeds 8` | `v2-base \| -2.7143`; strict packs decrease at every step — PASS G1. |
| `npm run sweep -w packages/test-harness` | `OK seeds=1000 weeks=12` — exit 0, zero invariant violations. |
| `npm run typecheck -w packages/test-harness` | `tsc -p . --noEmit` — exit 0. |
| `npm test -w packages/content` | `Test Files 1 passed (1)`; `Tests 9 passed (9)`. |
| `npm test -w packages/test-harness` | `Test Files 1 failed \| 7 passed (8)`; `Tests 10 failed \| 208 passed \| 21 skipped (239)`. The new static-capacity/policy tests and G1 pass; the G2 integration test remains skipped because the final grid fails check 5. |
| `npm test -w server` | `Test Files 6 passed (6)`; `Tests 34 passed (34)`. |
| `npm test -w packages/sim-core` | `Test Files 2 failed \| 13 passed (15)`; `Tests 2 failed \| 418 passed (420)`. |

The ten harness failures pin old-content state hashes: nine default/v1/v2 seed goldens and the injected-default assertion reusing a golden. Example: week-one v2 seed 1 expected `d5148065`, now `3cdb3cd5`. The two sim-core failures are its performance test's old-content hash and the T56 provisional-content test, which requires every no-buy weight to equal 2500 and local capacities to follow the old heuristic. Determinism and invariant checks are not replaced by accepting these old fixtures. Ask the harness/sim-core owners to refresh the hashes and revise the obsolete content heuristic **after** the candidate is accepted; T57 permits only direct changed-content-number expectation edits, not golden regeneration or test-logic changes. The final harness run has no speed-test failure (an earlier overloaded exploratory run did).

**Coordinator, at merge (2026-11-27):** the ten conformance hashes and the perf hash were regenerated from this content (v2 seed 1 week 1 = `3cdb3cd5`), and the T56 provisional-content test now checks structure only (a market row per category, a positive local-supply row per open cluster × category); after that, sim-core 420/420 and harness 218 passed (21 skipped).

The only existing test edited is `server/test/e2e.test.ts`: invoice expectation `60 * 7000` → `60 * 7200`, matching the retained Hưng Phú noodle-cup offer. No assertion was removed or loosened.

### T57 calibration limits and requested owner experiments

These are game-balance assumptions, not market estimates: quarter-size catchments, eightfold outlet shelf/credit, β10, cheaper local products and lower weekly costs are substantial changes. Static capacity is an aggregate approximation: dividing by mean pack units is not equivalent to SKU-wise conversion, and warehouse/replenishment can still bind. W12 local **value** share is a diagnostic, not proof of one-third category **pack sales** over the match; that PLAN-MARKET calibration still needs owner acceptance. An NPC win rate of zero satisfies the one-sided gate but does not establish a challenging opponent mix.

The final grid has boundary optima in both yogurt seats and residential water. Requested owner experiments (not implemented):

- **Market/model owner — yogurt retail/reference seam:** company retail uses fixed 15% markup for yogurt, while its content shelf references imply 25–28.6%; local retail uses the reference directly. Probe a content/model seam deriving retail from existing SKU shelf/wholesale ratios, starting with **25% rather than 15% for yogurt**, retaining other categories, especially C07's 9%, as controls. At price 100, the single yogurt SKU would be at its reference rather than 92% of it, reducing the artificially cheap range over which supply can dominate price. Target the 1.0141M / 6.753M VND advantage of price 110 in the two yogurt seats. Do not apply an across-the-board water markup increase: residential water already prefers the low boundary.
- **Coordinator/contracts/model owners — per-cohort/category consumer sensitivity:** probe **residential C01 β8 (`80000`) instead of β10 (`100000`)**, retaining industrial C01 and all C07 at β10. Residential water has elasticity −7.360 and loses 8.21445M VND by moving 95 → 100; lowering only its sensitivity targets that overshoot without changing the passing noodle G1 control. The existing single cohort coefficient cannot express that category-specific probe. Any schema addition requires coordinator approval.
- **Harness/sim-core owners — fixtures:** refresh the ten conformance hash assertions and performance hash for the accepted content; replace the obsolete T56 all-categories-2500/local-formula assertion with an explicitly versioned content expectation. Do not weaken the actual market or determinism assertions.

Both proposed economic levers are **untested hypotheses**, not guaranteed fixes. Rerun fill, profitability, margin, all eight optima and G1 together. Do not add category-name branches or silently change contracts; model/content owners must review the seams. No engine change is made here, and the tested candidates do not prove content-only success impossible.

## T78 — interior price optimum with T77 content levers

All parameters below are **assumptions**, not estimates of a real market. Measurements use `logit-v2`, events off, unchanged NPC defaults, paired seeds and the T57 G2 definitions above. Industrial C07, all shared operating costs/capacities and every existing SKU price/cost remain unchanged.

### T78 numeric assumptions

| Field | Old → new | Basis / why |
|---|---|---|
| `cohort_ind_gate.priceSensitivityByCategoryBps.C06` | absent (100000 cohort fallback) → 90000 | assumption — a small industrial-yogurt β reduction moves its near-tied cover-14 optimum to 105; increasing β instead worsened the boundary advantage. |
| `cohort_ind_dorm.priceSensitivityByCategoryBps.C06` | absent (100000 cohort fallback) → 90000 | assumption — same industrial-yogurt coefficient in the other catchment; C07 remains at its original β10. |
| `cohort_res_market.priceSensitivityByCategoryBps.C01` | absent (100000 cohort fallback) → 80000 | assumption — retain T57's residential-water β8 hypothesis together with the local-price correction below; β8 alone is insufficient. |
| `cohort_res_avenue.priceSensitivityByCategoryBps.C01` | absent (100000 cohort fallback) → 80000 | assumption — same residential-water coefficient in the other catchment; all other residential category sensitivities remain unchanged. |
| `market.localSupply[res_market_square,C01].priceBps` | 8000 → 8500 | assumption — a modestly smaller local-water discount avoids the low-price boundary against the coverage-builder NPC without changing company wholesale prices or costs. |
| `market.localSupply[res_central_avenue,C01].priceBps` | 8000 → 8500 | assumption — same local-water discount in the other residential catchment. |
| `market.localSupply[res_market_square,C06].priceBps` | 8000 → 8700 | assumption — reduce the local-yogurt discount enough to move the 105/110 profit crossover while retaining the legacy company outlet markup and local capacity. |
| `market.localSupply[res_central_avenue,C06].priceBps` | 8000 → 8700 | assumption — same local-yogurt price in the other residential catchment. |

### T78 exploration (not acceptance evidence)

All targeted plan probes use seeds 1–20, cover 14 and `logit-v2`. The plan CLI reports nearest-rank medians, not the G2 experiment's average of the two middle observations; the full grid remains authoritative.

| Probe | Observation / disposition |
|---|---|
| Resumed T57 hypotheses: C06 markup 2500, residential C01 β80000 | Full 20-seed grid: PASS G2.1/3/4/6, FAIL G2.2 (fill 52.58–89.19%) and G2.5 (same three boundary optima). Industrial/residential yogurt 110 beats 105 by 7,528,700 / 16,133,500 VND; water 95 beats 100 by 5,390,400 VND. Reject the markup override. |
| Legacy markup, industrial C06 β110000 and residential C06 β130000; residential water β60000 | Targeted yogurt 105/110 plan medians 59,970,400/63,667,600 (industrial), 111,627,400/122,933,400 (residential). Water 95/100 = 57,449,900/42,558,600. Reject stronger yogurt sensitivities and further water sensitivity reduction. |
| Legacy markup, C06 β200000; residential water β30000 | Yogurt remains at 110: industrial 105/110 = 54,524,600/61,911,900; residential = 107,078,200/125,731,800. Water's 95/100/105/110 = 45,163,000/31,727,500/45,236,400/53,155,300. Reject range-end probes. |
| C06 markup2500 with β50000; residential water β50000 | Yogurt still prefers 110: industrial 105/110 = 42,020,300/49,807,100; residential = 82,203,800/94,367,300. Water 95/100/105 = 57,608,300/37,811,800/43,828,000. Reject. |
| C06 markup1000 at β100000; residential water β75000 | Industrial yogurt 105/110 = 59,135,000/76,464,700; residential = 131,920,200/138,144,100. Water 95/100 = 57,855,800/47,830,800. Reject smaller markup. |
| Legacy markup, industrial C06 β90000 | Industrial yogurt 105/110 = 62,188,600/60,400,000. Retain for full-grid measurement. Residential C06 β90000 and β60000 still prefer 110; restore residential C06 to the unchanged β100000. |
| Residential C01 β80000 + local water price8500 | Water 95/100/105/110 = 57,948,500/81,854,300/51,766,600/43,034,600. Retain for full-grid measurement. |
| Residential local-yogurt price7900 / 8500 / 8700, unchanged β100000 | Yogurt 105/110 = 113,041,400/121,569,900 at 7900; 118,085,000/118,957,000 at 8500; 119,307,400/116,515,800 at 8700 (95 gives 86,243,800). Retain 8700 for full-grid measurement, not an empirical estimate. |

### T78 before/after

The historical 50-seed T57 baseline above passes G2.1–4 and G2.6 but fails G2.5 in three seats. Industrial C06: 110 beats 105 by 1,014,100 VND; residential C06: 110 beats 105 by 6,753,000 VND; residential C01: 95 beats 100 by 8,214,450 VND.

Final-candidate exploration (`npm run experiment -w packages/test-harness -- g2-balance --seeds 20`, 1337081 ms):

```text
G2 seeds=1..20 (20)
PASS G2.1 minimum capacity/reachable=1.868 (>=1.2)
PASS G2.2 fill range=63.14..89.24% (60–90%)
PASS G2.3 positive W6–12; late seats=0 (<=1, W8 latest)
PASS G2.4 maximum median net margin=24.98% (<=25%)
PASS G2.5 optima industrial-C01=105; industrial-C07=100; industrial-C06=105; industrial-C16=100; residential-C01=100; residential-C07=105; residential-C06=105; residential-C16=100 (100 or 105)
PASS G2.6 COST_LEADER=0.00% (<=40%), COVERAGE_BUILDER=0.00% (<=40%), DIGITAL_OPTIMIZER=0.00% (<=40%)
PASS negative seat elasticities: -2.357, -2.768, -1.181, -4.293, -6.384, -1.381, -4.167, -3.946
```

Final 50-seed confirmation (`npm run experiment -w packages/test-harness -- g2-balance`, 3123171 ms):

```text
G2 seeds=1..50 (50)
PASS G2.1 minimum capacity/reachable=1.868 (>=1.2)
PASS G2.2 fill range=63.14..89.44% (60–90%)
PASS G2.3 positive W6–12; late seats=0 (<=1, W8 latest)
PASS G2.4 maximum median net margin=24.98% (<=25%)
PASS G2.5 optima industrial-C01=105; industrial-C07=100; industrial-C06=105; industrial-C16=100; residential-C01=100; residential-C07=105; residential-C06=105; residential-C16=100 (100 or 105)
PASS G2.6 COST_LEADER=1.75% (<=40%), COVERAGE_BUILDER=0.00% (<=40%), DIGITAL_OPTIMIZER=0.00% (<=40%)
PASS negative seat elasticities: -2.357, -2.787, -1.181, -4.289, -6.406, -1.379, -4.167, -3.949
Seat | capacity/demand | profit | revenue | gross margin VND | payroll+rent+logistics | packs | W12 share | demand-served | best net margin | best price | elasticity
industrial-C01 | 4.471 | 74802150 | 511166000 | 153349800 | 78547650 | 100470 | 54.37% | 69.70% | 18.94% | 105 | -2.357
  W6–12 profit: 7650000, 7650000, 6093500, 6899250, 5725550, 5707400, 5709050; cover14 profit@95/100/105/110: 55084850, 74802150, 82928100, 80176250; W12 local value share=45.61%
industrial-C07 | 3.887 | 191315850 | 970853600 | 268983650 | 77501700 | 94462 | 63.41% | 89.44% | 23.24% | 100 | -2.787
  W6–12 profit: 15471150, 19315650, 21481050, 22714950, 22238400, 24567150, 22825650; cover14 profit@95/100/105/110: 151904700, 191315850, 179497950, 134162500; W12 local value share=28.38%
industrial-C06 | 1.905 | 51625400 | 410157000 | 123047100 | 71422450 | 39262 | 57.66% | 63.14% | 16.77% | 105 | -1.181
  W6–12 profit: 5123750, 2231900, 5458500, 2879300, 3463300, 5027700, 5839800; cover14 profit@95/100/105/110: 34725800, 51625400, 62188600, 60400000; W12 local value share=42.34%
industrial-C16 | 2.188 | 44306150 | 475004000 | 112237500 | 67931400 | 11356 | 68.38% | 64.29% | 10.54% | 100 | -4.289
  W6–12 profit: 3182800, 3227500, 3209700, 3209700, 3182800, 3182800, 3227500; cover14 profit@95/100/105/110: 42550100, 44306150, 39735450, 33187450; W12 local value share=31.60%
residential-C01 | 4.274 | 82465250 | 531342000 | 159402600 | 76929850 | 112890 | 52.67% | 86.87% | 16.04% | 100 | -6.406
  W6–12 profit: 7825000, 7825000, 7825000, 7825000, 7825000, 7825000, 7825000; cover14 profit@95/100/105/110: 57948500, 82465250, 51260400, 43162550; W12 local value share=43.06%
residential-C07 | 3.799 | 169088700 | 873011000 | 242916050 | 73826750 | 79396 | 69.32% | 89.07% | 24.98% | 105 | -1.379
  W6–12 profit: 25025650, 15605350, 14480800, 14794000, 14794000, 14794000, 14794000; cover14 profit@95/100/105/110: 154193200, 169088700, 176704600, 128844200; W12 local value share=30.68%
residential-C06 | 1.868 | 97835550 | 569140000 | 170742000 | 72909700 | 71109 | 49.31% | 73.52% | 22.77% | 105 | -4.167
  W6–12 profit: 8862500, 11149000, 6565800, 6511400, 6511400, 6511400, 6511400; cover14 profit@95/100/105/110: 86252900, 97835550, 119307400, 116513250; W12 local value share=50.69%
residential-C16 | 2.359 | 98774900 | 699556000 | 165217500 | 66442500 | 16479 | 68.94% | 64.10% | 18.17% | 100 | -3.949
  W6–12 profit: 10140500, 7912700, 7942200, 7912700, 7942200, 7912700, 7942200; cover14 profit@95/100/105/110: 91803700, 98774900, 94153500, 90902650; W12 local value share=31.06%
```

| Previously failing seat | T57 boundary advantage | T78 interior advantage (50 seeds) |
|---|---|---|
| industrial C06 | 110 over 105: 1,014,100 VND | 105 over 110: 1,788,600 VND |
| residential C01 | 95 over 100: 8,214,450 VND | 100 over 95: 24,516,750 VND |
| residential C06 | 110 over 105: 6,753,000 VND | 105 over 110: 2,794,150 VND |

All six G2 checks pass. The formerly skipped integration test is now `it('G2 balance', ...)`, with the same 20-seed grid, assertions and timeout.

### T78 acceptance

Frozen-candidate G1 (`npm run experiment -w packages/test-harness -- price-response --seeds 8`, 211775 ms):

```text
v2-base-95 | 100873 | 148767000 | 61.85
v2-base-100 | 94266.5 | 167964700 | 63.41
v2-base-105 | 80559.5 | 153778950 | 52.46
v2-base-110 | 66050.5 | 127746850 | 41.35
v2-base | -2.8511
```

PASS G1: median player packs fall strictly at every step and elasticity −2.8511 is within [−3.5, −0.7]. Other seat elasticities are diagnostic, not subject to that G1 interval.

`npm run sweep -w packages/test-harness` on the same frozen candidate exited 0 with `OK seeds=1000 weeks=12`; no `ERROR` lines, zero invariant violations. An earlier exploratory sweep was stopped when its content candidate was rejected; it is not acceptance evidence.

Final package suites (after the long experiment/sweep jobs finished):

| Command | Actual summary / outcome |
|---|---|
| `npm test -w packages/content` | `Test Files 1 passed (1)`; `Tests 9 passed (9)`. |
| `npm test -w server` | `Test Files 8 passed (8)`; `Tests 47 passed (47)`. |
| `npm test -w packages/sim-core` | Final rerun: `Test Files 2 failed \| 21 passed (23)`; `Tests 2 failed \| 574 passed (576)`. `perf.test.ts`: 2813.2833 ms versus <1500 ms, before reaching the stale-hash assertion; logit-v1 default-equivalence test: 5000 ms timeout. The preceding run had `Tests 1 failed \| 575 passed (576)` (only perf timing, 2086.9136 ms). No timing threshold, fixture logic or hash was changed by T78. |
| `npm test -w packages/test-harness` | `Test Files 2 failed \| 10 passed (12)`; `Tests 12 failed \| 250 passed \| 21 skipped (283)`. The enabled G2 balance integration passes; failures are ten old-content hash assertions, plan-determinism's 5000 ms timeout and plan-speed's 70643.4913 ms versus <40000 ms. |

**Disposition:** G2, G1 and the 1000-seed invariant sweep pass, but full package acceptance is **not green**. Besides the explicitly expected stale hashes, the timing failures above remain unresolved. Request the harness/sim-core owners to investigate timing/test scheduling and rerun unchanged semantic assertions; coordinator regenerates conformance/performance goldens after accepting the frozen content. These fixes are outside T78's number-only content / un-skip-only test ownership.

Known calibration limits remain: these are tuning assumptions on the fixed seeds, not real-market estimates or out-of-sample validation. Maximum margin has only 0.02 percentage points of headroom; W12 local value share is 28.38–50.69%, not proof of one-third local pack sales. Low NPC win rates satisfy the one-sided gate, not opponent-strength calibration. G1's elasticity interval applies to the industrial/C07 control, not every seat.

### T78 fixture ownership

Initially, the T77 `packages/sim-core/test/market/content-params.test.ts` default-equivalence tests cloned the **tuned scenario**, forced every category markup/sensitivity to the legacy/cohort fallback, then asserted unchanged hashes and states. The sim-core/T60 owner repaired that fixture during this run: explicit defaults now retain existing effective overrides. T78 did not edit that test or any expected-number assertion. The repaired equivalence tests pass in the subsequent sim-core run. Golden hashes remain for coordinator regeneration as instructed; performance checks must also be rerun without concurrent experiment/sweep CPU load.

## T82 — opening orders

Residential C06 local-supply `priceBps` (`res_market_square`, `res_central_avenue`) stays at **8700**, the original assumption: opening orders use the same history-free one-pack trial for every eligible supplier × outlet × SKU, capped by shelf share, opening stock and shared credit, rather than tuning local competition to compensate for an artificial initial sales sample. With events off on paired seeds 1–20 (residential C06, cover 14), median 12-week profit at 105/110% is 119,308,400 / 116,515,800 VND without opening orders and 120,564,600 / 117,562,950 VND with trials; spoilage is zero and weekly wages/rent are unchanged. Reconstructed one-shelf-day orders also favour 105% (117,440,600 / 111,461,600 VND), so the earlier reported 110% reversal is not reproduced on this tree. No capacities, company prices, costs or category-specific engine rules are changed. Final G1 on eight seeds passes (v2 packs 101,012.5 → 80,220.5 → 78,115.5 → 64,594; elasticity −3.0054). Final G2 on 50 seeds passes 5/6: all eight optima are 100/105%, but the maximum median net margin is **25.21%** (industrial C07; residential C07 also reaches 25.01%), above the 25% cap; capacity ≥1.868×, fill 62.23–88.45%, positive W6–12 in every seat, and each NPC profile wins ≤0.75%. The final 1,000-seed × 12-week invariant/replay sweep passes with 0 violations (`OK seeds=1000 weeks=12`). Balance acceptance remains blocked; further tuning stops for coordinator review.

## T56 — Tham số thị trường tạm thời cho logit-v2

Các giá trị dưới đây đều là **assumption (giả định)**, chưa phải số liệu hiệu chỉnh hay kết quả đo. `noBuyWeightBps = 2_500` tương ứng trọng số không mua `w0 = 0,25` so với tổng trọng số chào bán ở giá tham chiếu: tỷ lệ không mua lý thuyết `w0 / (1 + w0) = 20%`, còn `80%` nhu cầu để phân bổ. `supplierBetaBps / 10_000` là β chia đơn hàng giữa nhà cung cấp, không phải β của cohort. Mọi giá local đều bằng `100%` giá kệ tham chiếu của từng SKU để tách ảnh hưởng sức chứa trước khi hiệu chỉnh.

Với từng cụm × ngành trong vùng mở, đặt `D = sum(cohort.count × cohort.weeklyDemandUnits[categoryId])` (đơn vị chuẩn/tuần), `n = 3` SKU và `u_s = sku.pack.standardUnits`. Giả định nhu cầu đơn vị chuẩn sau no-buy chia đều cho ba SKU ở giá tham chiếu, lượng gói tiềm năng/ngày là `P = 0.8 × D / (7 × n) × sum_s(1 / u_s)`. Chọn cùng một trần gói cho mỗi SKU: `dailyPacksPerSku = round(P / 3 / n) = round(P / 9)`, nên tổng sức chứa local `n × dailyPacksPerSku` xấp xỉ một phần ba `P`. Quy cách theo thứ tự SKU trong content: C01 `(1, 3, 6)`, C07 `(1, 1, 30)`, C06 `(1, 4, 1)`, C16 `(16, 40, 25)` đơn vị chuẩn/gói. Công thức trần rút gọn lần lượt là `round(2D / 315)`, `round(122D / 14_175)`, `round(D / 105)`, `round(17D / 31_500)`.

Đây chỉ là **aggregate-capacity heuristic** (ước lượng sức chứa tổng), **không phải thị phần thực bán đã đo**: một trần giống nhau cho mọi SKU không thể khớp nhu cầu gói không đồng nhất giữa các quy cách; độ phủ/khả năng tiếp cận (reach), ví tiền (wallet) và tồn kho (stock) còn làm thay đổi doanh số. T57 sẽ đo và hiệu chỉnh; T56 không chạy thử nghiệm và không khẳng định local thực bán được một phần ba thị trường.

| Tham số / Trường dữ liệu | Giá trị | Nguồn GDD / Thiết kế | Ghi chú / Căn cứ giả định |
|---|---|---|---|
| `market.categories[C01].noBuyWeightBps` | `2_500` | assumption — T56 | `w0 = 0,25`; không mua lý thuyết 20% ở giá tham chiếu, còn 80% để tính P. |
| `market.categories[C01].supplierBetaBps` | `30_000` | assumption — T56 | β = 3,0; tạm đặt độ nhạy giá nhà cung cấp cao nhất cho nước, T57 hiệu chỉnh. |
| `market.categories[C07].noBuyWeightBps` | `2_500` | assumption — T56 | `w0 = 0,25`; không mua lý thuyết 20% ở giá tham chiếu, còn 80% để tính P. |
| `market.categories[C07].supplierBetaBps` | `20_000` | assumption — T56 | β = 2,0; điểm khởi đầu thấp hơn C01, chưa phải ước lượng thực nghiệm; T57 hiệu chỉnh. |
| `market.categories[C06].noBuyWeightBps` | `2_500` | assumption — T56 | `w0 = 0,25`; không mua lý thuyết 20% ở giá tham chiếu, còn 80% để tính P. |
| `market.categories[C06].supplierBetaBps` | `25_000` | assumption — T56 | β = 2,5; điểm khởi đầu giữa C07 và C01, T57 hiệu chỉnh. |
| `market.categories[C16].noBuyWeightBps` | `2_500` | assumption — T56 | `w0 = 0,25`; không mua lý thuyết 20% ở giá tham chiếu, còn 80% để tính P. |
| `market.categories[C16].supplierBetaBps` | `25_000` | assumption — T56 | β = 2,5; điểm khởi đầu giữa C07 và C01, T57 hiệu chỉnh. |
| `market.localSupply[ind_factory_gate,C01].priceBps` | `10_000` | assumption — T56 | 100% giá kệ tham chiếu mỗi SKU; giữ giá trung tính để tách ảnh hưởng sức chứa. |
| `market.localSupply[ind_factory_gate,C01].dailyPacksPerSku` | `508` | assumption — T56; PLAN-MARKET §5.3 | D = 10.000 × 8 = 80.000 đơn vị chuẩn/tuần; P ≈ 4.571,43 gói/ngày; round(P/9) = 508 gói/SKU/ngày. |
| `market.localSupply[ind_factory_gate,C07].priceBps` | `10_000` | assumption — T56 | 100% giá kệ tham chiếu mỗi SKU; giữ giá trung tính để tách ảnh hưởng sức chứa. |
| `market.localSupply[ind_factory_gate,C07].dailyPacksPerSku` | `516` | assumption — T56; PLAN-MARKET §5.3 | D = 10.000 × 6 = 60.000 đơn vị chuẩn/tuần; P ≈ 4.647,62 gói/ngày; round(P/9) = 516 gói/SKU/ngày. |
| `market.localSupply[ind_factory_gate,C06].priceBps` | `10_000` | assumption — T56 | 100% giá kệ tham chiếu mỗi SKU; giữ giá trung tính để tách ảnh hưởng sức chứa. |
| `market.localSupply[ind_factory_gate,C06].dailyPacksPerSku` | `381` | assumption — T56; PLAN-MARKET §5.3 | D = 10.000 × 4 = 40.000 đơn vị chuẩn/tuần; P ≈ 3.428,57 gói/ngày; round(P/9) = 381 gói/SKU/ngày. |
| `market.localSupply[ind_factory_gate,C16].priceBps` | `10_000` | assumption — T56 | 100% giá kệ tham chiếu mỗi SKU; giữ giá trung tính để tách ảnh hưởng sức chứa. |
| `market.localSupply[ind_factory_gate,C16].dailyPacksPerSku` | `76` | assumption — T56; PLAN-MARKET §5.3 | D = 10.000 × 14 = 140.000 đơn vị chuẩn/tuần; P = 680 gói/ngày; round(P/9) = 76 gói/SKU/ngày. |
| `market.localSupply[ind_worker_dorm,C01].priceBps` | `10_000` | assumption — T56 | 100% giá kệ tham chiếu mỗi SKU; giữ giá trung tính để tách ảnh hưởng sức chứa. |
| `market.localSupply[ind_worker_dorm,C01].dailyPacksPerSku` | `427` | assumption — T56; PLAN-MARKET §5.3 | D = 8.400 × 8 = 67.200 đơn vị chuẩn/tuần; P = 3.840 gói/ngày; round(P/9) = 427 gói/SKU/ngày. |
| `market.localSupply[ind_worker_dorm,C07].priceBps` | `10_000` | assumption — T56 | 100% giá kệ tham chiếu mỗi SKU; giữ giá trung tính để tách ảnh hưởng sức chứa. |
| `market.localSupply[ind_worker_dorm,C07].dailyPacksPerSku` | `506` | assumption — T56; PLAN-MARKET §5.3 | D = 8.400 × 7 = 58.800 đơn vị chuẩn/tuần; P ≈ 4.554,67 gói/ngày; round(P/9) = 506 gói/SKU/ngày. |
| `market.localSupply[ind_worker_dorm,C06].priceBps` | `10_000` | assumption — T56 | 100% giá kệ tham chiếu mỗi SKU; giữ giá trung tính để tách ảnh hưởng sức chứa. |
| `market.localSupply[ind_worker_dorm,C06].dailyPacksPerSku` | `240` | assumption — T56; PLAN-MARKET §5.3 | D = 8.400 × 3 = 25.200 đơn vị chuẩn/tuần; P = 2.160 gói/ngày; round(P/9) = 240 gói/SKU/ngày. |
| `market.localSupply[ind_worker_dorm,C16].priceBps` | `10_000` | assumption — T56 | 100% giá kệ tham chiếu mỗi SKU; giữ giá trung tính để tách ảnh hưởng sức chứa. |
| `market.localSupply[ind_worker_dorm,C16].dailyPacksPerSku` | `54` | assumption — T56; PLAN-MARKET §5.3 | D = 8.400 × 12 = 100.800 đơn vị chuẩn/tuần; P = 489,6 gói/ngày; round(P/9) = 54 gói/SKU/ngày. |
| `market.localSupply[res_market_square,C01].priceBps` | `10_000` | assumption — T56 | 100% giá kệ tham chiếu mỗi SKU; giữ giá trung tính để tách ảnh hưởng sức chứa. |
| `market.localSupply[res_market_square,C01].dailyPacksPerSku` | `508` | assumption — T56; PLAN-MARKET §5.3 | D = 10.000 × 8 = 80.000 đơn vị chuẩn/tuần; P ≈ 4.571,43 gói/ngày; round(P/9) = 508 gói/SKU/ngày. |
| `market.localSupply[res_market_square,C07].priceBps` | `10_000` | assumption — T56 | 100% giá kệ tham chiếu mỗi SKU; giữ giá trung tính để tách ảnh hưởng sức chứa. |
| `market.localSupply[res_market_square,C07].dailyPacksPerSku` | `344` | assumption — T56; PLAN-MARKET §5.3 | D = 10.000 × 4 = 40.000 đơn vị chuẩn/tuần; P ≈ 3.098,41 gói/ngày; round(P/9) = 344 gói/SKU/ngày. |
| `market.localSupply[res_market_square,C06].priceBps` | `10_000` | assumption — T56 | 100% giá kệ tham chiếu mỗi SKU; giữ giá trung tính để tách ảnh hưởng sức chứa. |
| `market.localSupply[res_market_square,C06].dailyPacksPerSku` | `476` | assumption — T56; PLAN-MARKET §5.3 | D = 10.000 × 5 = 50.000 đơn vị chuẩn/tuần; P ≈ 4.285,71 gói/ngày; round(P/9) = 476 gói/SKU/ngày. |
| `market.localSupply[res_market_square,C16].priceBps` | `10_000` | assumption — T56 | 100% giá kệ tham chiếu mỗi SKU; giữ giá trung tính để tách ảnh hưởng sức chứa. |
| `market.localSupply[res_market_square,C16].dailyPacksPerSku` | `97` | assumption — T56; PLAN-MARKET §5.3 | D = 10.000 × 18 = 180.000 đơn vị chuẩn/tuần; P ≈ 874,29 gói/ngày; round(P/9) = 97 gói/SKU/ngày. |
| `market.localSupply[res_central_avenue,C01].priceBps` | `10_000` | assumption — T56 | 100% giá kệ tham chiếu mỗi SKU; giữ giá trung tính để tách ảnh hưởng sức chứa. |
| `market.localSupply[res_central_avenue,C01].dailyPacksPerSku` | `508` | assumption — T56; PLAN-MARKET §5.3 | D = 10.000 × 8 = 80.000 đơn vị chuẩn/tuần; P ≈ 4.571,43 gói/ngày; round(P/9) = 508 gói/SKU/ngày. |
| `market.localSupply[res_central_avenue,C07].priceBps` | `10_000` | assumption — T56 | 100% giá kệ tham chiếu mỗi SKU; giữ giá trung tính để tách ảnh hưởng sức chứa. |
| `market.localSupply[res_central_avenue,C07].dailyPacksPerSku` | `344` | assumption — T56; PLAN-MARKET §5.3 | D = 10.000 × 4 = 40.000 đơn vị chuẩn/tuần; P ≈ 3.098,41 gói/ngày; round(P/9) = 344 gói/SKU/ngày. |
| `market.localSupply[res_central_avenue,C06].priceBps` | `10_000` | assumption — T56 | 100% giá kệ tham chiếu mỗi SKU; giữ giá trung tính để tách ảnh hưởng sức chứa. |
| `market.localSupply[res_central_avenue,C06].dailyPacksPerSku` | `571` | assumption — T56; PLAN-MARKET §5.3 | D = 10.000 × 6 = 60.000 đơn vị chuẩn/tuần; P ≈ 5.142,86 gói/ngày; round(P/9) = 571 gói/SKU/ngày. |
| `market.localSupply[res_central_avenue,C16].priceBps` | `10_000` | assumption — T56 | 100% giá kệ tham chiếu mỗi SKU; giữ giá trung tính để tách ảnh hưởng sức chứa. |
| `market.localSupply[res_central_avenue,C16].dailyPacksPerSku` | `97` | assumption — T56; PLAN-MARKET §5.3 | D = 10.000 × 18 = 180.000 đơn vị chuẩn/tuần; P ≈ 874,29 gói/ngày; round(P/9) = 97 gói/SKU/ngày. |

## T61 seasons and events

All numbers below are **game assumptions**, not observations or G3 acceptance evidence. Sources: `docs/PLAN-MARKET.md` §3.2/3.3/5 and T61. Only `scenarioStarts`, `seasons`, `events`, `eventRules` and `modifierClampBps` are added to An Phú; every pre-existing number, including the T78 calibration, is preserved. Effects use integer bps: `10000` is neutral; omitted targets stay neutral. The old calendar/event arrays were absent (no effects, effectively `10000`), not previously calibrated drivers.

### Starts, rules and clamp — old → new

| Field | Old → new | Assumption / why |
|---|---|---|
| `scenarioStarts` | absent (`[]`) → `[44, 1, 14, 30]` | Four seeded, equally eligible starts, in this exact order. The 12-week stories span weeks 44–3 (approach Tết and year wrap), 1–12 (Tết to post-Tết dip), 14–25 (hot season), and 30–41 (last hot week then rainy-season transition). No separate rainy-season baseline effect is invented. |
| `eventRules.firstWeek` | absent (no event schedule) → `4` | Match round, not week of year: no event starts in rounds 1–3. |
| `eventRules.gapWeeks` | absent → `{ min: 3, max: 5 }` | Seeded inclusive 3–5-round gaps between starts, not gaps after an event ends. |
| `eventRules.warningAccuracyBps` | absent → `7000` | Retain the engine's 70% warning parameter; actual warnings/false alarms follow its existing seeded implementation, not a promise of exact 70% precision in a small sample. |
| `modifierClampBps` | absent (engine/schema fallback `{ min: 5000, max: 20000 }`) → explicit `{ min: 5000, max: 20000 }` | Same 50–200% bounds per metric, after multiplying all applicable season/event effects and rounding. No change to the fallback. |

### Public calendar — old absent / neutral `10000` → new

Windows are inclusive **weeks of year**, repeated every 52 weeks. `47 → 3` wraps through week 52; `fromWeek === toWeek` is one week. An omitted region/category scope means all regions/categories; locked regions have no active cohorts. Budget and demand are separate rows at year-end so the budget rise applies to all categories without boosting all their demand.

| Season ID(s) | Window(s) | Scope | Old → new effect | Assumption / why |
|---|---|---|---|---|
| `year_end_budget` | 47–3, wrapping | All regions, all categories (`scope: {}`) | budget `10000 → 11000` (+10%) | Modest year-end bonus / holiday spending envelope. A fixed game calendar approximates Tết, not a real lunar-date conversion. |
| `tet_run_up` | 47–3, wrapping | All regions; C01, C07, C16 | demand `10000 → 11500` (+15%) | Additional drinks, convenient meals and laundry/household preparation. C16 is laundry care, not pharmacy or medical disinfectant. |
| `post_tet_dip` | 4–6 (3 weeks) | All regions, all categories | demand `10000 → 8500` (−15%) | Short normalization after holiday purchasing; no extra budget penalty. |
| `hot_season` | 14–30 (17 weeks) | All regions; C01, C06 | demand `10000 → 11500` (+15%) | Moderate baseline increase in drinks and chilled yogurt, distinct from an acute heat wave. |
| `industrial_pre_pay_03`, `_07`, `_11`, `_15`, `_19`, `_23`, `_27`, `_31`, `_35`, `_39`, `_43`, `_47`, `_51` (same full prefix) | 3, 7, 11, 15, 19, 23, 27, 31, 35, 39, 43, 47, 51; each a one-week row | `industrial`; all categories | budget `10000 → 9500` (−5%) | Small pre-pay squeeze, not a demand change. |
| `industrial_pay_04`, `_08`, `_12`, `_16`, `_20`, `_24`, `_28`, `_32`, `_36`, `_40`, `_44`, `_48`, `_52` (same full prefix) | 4, 8, 12, 16, 20, 24, 28, 32, 36, 40, 44, 48, 52; each a one-week row | `industrial`; all categories | budget `10000 → 11000` (+10%) | Simplified four-week pay cycle: 13 explicit short windows, not a claim about actual payroll dates. |

There are **30 season rows**: four broad windows and 26 pay-cycle windows. Overlaps multiply, not add: industrial week 47 budget is `11000 × 9500 / 10000 = 10450`; industrial week 48 budget is `12100`. Industrial week 4 simultaneously has demand `8500` and pay-week budget `11000`. All other unlisted metrics remain `10000`.

### Hidden first event set — exact IDs and shapes

Eight stories require **nine independently weighted definitions**. Every definition is newly added with `weight: 1` (old: absent); weight is relative to eligible definitions, not an occurrence probability or a duration. With all nine eligible the cold-rain story has two tickets, while each other story has one. Do not interpret this as eight equally likely stories.

Unless stated industrial-only below, `scope.regionIds` is exactly `['industrial', 'residential']`. The existing scheduler chooses **one** eligible region for each occurrence; it does not apply the event to both simultaneously. All companies in that selected region receive the same regional/category modifiers. Category order below matches content. Every listed effect changes from neutral `10000`; every other target is unchanged. Durations are match weeks and can be truncated at round 12.

| Event ID | Category scope | Phase duration(s), old `10000` → new effects | Assumption / economic expectation (not a measured sell-out guarantee) |
|---|---|---|---|
| `heat_wave` | `['C01']` | 2 weeks: demand → `14000` (+40%) | Acute water demand rise in one region; larger than the +15% seasonal baseline without reaching the clamp alone. |
| `cold_rain_water` | `['C01']` | 2 weeks: demand → `8000` (−20%) | Moderate reduction in bottled-water buying during a cold rainy spell. |
| `cold_rain_noodles` | `['C07']` | 2 weeks: demand → `12000` (+20%) | Moderate shift toward convenient hot meals during a cold rainy spell. |
| `epidemic_wave` | `['C16', 'C07']` | 2 weeks: demand → `13000` (+30%), budget → `9500` (−5%), deliveryCapacity → `9000` (−10%) | Household laundry and at-home meal purchases increase, but spending and delivery availability tighten. Capacity is the existing scoped delivery-capacity proxy, not a new staff-sickness simulation; it affects these categories only. Opposing demand/budget effects mean public direction is `MIXED`, even though the intended target-demand direction is up. |
| `factory_cuts` | All categories (category scope omitted); **industrial only** | 2 weeks: demand → `8500` (−15%), budget → `5000` (−50%), sensitivity → `11500` (+15%) | Half the shift work is cut: fewer shift-time purchases (demand) as well as lower take-home spending and more price awareness. Coordinator, 2026-11-28: demand −15% added because budget alone did not bind cheap water (C01 moved down on 7/16 seeds); assumption. |
| `factory_overtime` | `['C01', 'C07']`; **industrial only** | 2 weeks: demand → `12500` (+25%) | More shift-time drinks and quick meals; no artificial wage or budget bonus. |
| `food_safety_scare` | `['C06']` | 2 weeks: demand → `7000` (−30%) | Temporary avoidance of chilled yogurt/fermented milk; no spoilage or recall mechanics added. |
| `storm` | `['C01', 'C07']` | Phase 1, 1 week: demand → `13500` (+35%); phase 2, 1 week: deliveryCapacity → `7000` (−30%), budget → `8500` (−15%) | One stockpiling week, then one disrupted week. Capacity/budget are neutral in phase 1; demand returns to neutral in phase 2, before other calendar/event effects. Evaluate opposite phase expectations separately, not one claimed direction for the whole event. |
| `supplier_price_rise` | `['C07']` | 3 weeks: supplierCost → `13000` (+30%), leadTime → `20000` (×2), logistics → `13000` (+30%) | Local noodle supply squeeze: cost/margin pressure and slower replenishment. Supply-only, so G3.c does not test its sell-out direction (coordinator, 2026-11-28); the cost effects are covered by the sim-core events-wiring tests (PO cost, reserved cash, logistics). |

All definitions have Vietnamese `name` and `newsText`; the latter describes the actual scoped effects and durations without claiming a forecast is certain. The existing one-text-per-event contract means storm news describes both phases; current-phase effects, not this shared prose, establish the active direction.

**Cold-rain schema limit:** one `MarketEvent.scope` applies to every phase/effect. It cannot express C01 down and C07 up within the same occurrence: two demand multipliers on a shared scope would multiply onto both categories. `cold_rain_water` and `cold_rain_noodles` are therefore alternative, independently scheduled definitions of the same story. They are **not synchronized** and may occur in different regions/rounds. A genuinely coupled weather occurrence needs a coordinator-approved per-effect scope or linked-event capability; neither schema nor engine is changed here.

**Stockpiling shortcut:** the storm shape represents a surge followed by budget/delivery disruption, not household pantry stock or conservation of purchases across weeks. Upgrade only with the later pantry model in PLAN-MARKET §3.2 / GDD §4.2.

### T61 validation and ownership

Existing consumers remain `ContentSchema` / `loadContent`, the public projection (calendar/starts visible, event definitions hidden), seeded start selection, `eventSchedule`, `modifiersFor`, `newsFor`, and the runner's existing supply effects. The new `g3-events` experiment is discovered by the existing CLI; its only new exports are local experiment/test helpers. No shared API, schema, engine, fixture or golden hash is changed.

### G3 measurement definitions

`g3-events` uses seeds 1–50, `logit-v2`, price 100 and cover 14 in all eight open seats. The shared experiment-arm API has no events flag: CSV/manifest arms are events-off G2 controls; `summary` explicitly runs the paired events-on and neutralized variants. The CLI's printed elapsed time measures CSV collection, not the additional summary simulations. As in G2, exit 0 means measurement completed, not that every printed gate passed.

- Determinism compares seeded schedules, all weeks' generated news, and an events-on full-match state-hash/news replay per seed. Neutralization replaces every effect of only the selected event ID with `10000`, retaining IDs, weights, scopes, durations, warnings, calendar and all other event effects; the schedule must remain identical apart from effect values.
- Events-off hashes are compared in every seat and seed with the same G2 policy on content stripped of all five new fields. CSV player packs/profit must also match the G2 control.
- Sell-out is **total consumer packs, including all companies and local supply**, traced through the unchanged registered model, summed over the occurrence's region/category and active phase weeks. Each target category and each storm phase is judged separately, using the matching player seat and same seed in both arms. Repeated occurrences of the same event/phase/category are summed within a seed; the denominator is firing seeds with that phase actually present (round-12 truncation does not invent a second storm phase). A tie is not a move. Every defined expectation must have observations and at least 90% strictly correct signs. Phase-specific comparisons retain earlier phases' inventory/cash consequences; these are whole-event ablations, not resets at phase boundaries.
- The clamp check includes every returned cohort and supply metric in every match week. Quiet-start and report-news checks include false warnings and validate region/category scope against the seeded schedule; reported events may be current or upcoming in round + 1, never later.
- Events-on balance reports the cross-seed median player profit separately for every week 6–12 and seat; a seat qualifies only if all seven medians are positive. The target is at least six seats; this diagnostic is not asserted.

Supplier-only effects do not logically guarantee lower short-run sell-out; neither budget-only pressure nor opposing demand/budget/capacity effects guarantees the intended realized direction. Failed gates remain failures to report and investigate, not reasons to add dishonest demand effects.

### T61 acceptance measurements

Required events-off control (`npm run experiment -w packages/test-harness -- g2-balance --seeds 20`, 1385054 ms): summary matches the recorded T78 20-seed baseline exactly.

```text
G2 seeds=1..20 (20)
PASS G2.1 minimum capacity/reachable=1.868 (>=1.2)
PASS G2.2 fill range=63.14..89.24% (60–90%)
PASS G2.3 positive W6–12; late seats=0 (<=1, W8 latest)
PASS G2.4 maximum median net margin=24.98% (<=25%)
PASS G2.5 optima industrial-C01=105; industrial-C07=100; industrial-C06=105; industrial-C16=100; residential-C01=100; residential-C07=105; residential-C06=105; residential-C16=100 (100 or 105)
PASS G2.6 COST_LEADER=0.00% (<=40%), COVERAGE_BUILDER=0.00% (<=40%), DIGITAL_OPTIMIZER=0.00% (<=40%)
PASS negative seat elasticities: -2.357, -2.768, -1.181, -4.293, -6.384, -1.381, -4.167, -3.946
```

## T38b — public profile

Public profiles are display-only labels; none of the hidden cohort, outlet, local-supply or profit figures are exposed directly.

| Public label | Derivation |
|---|---|
| `regions[*].publicProfile.purchasingPower` | Rank open regions by household-weighted weekly cohort envelopes: industrial is MID and residential HIGH; locked regions are LOW placeholders because they have no modeled cohorts yet. |
| `warehouseName` | Use the SETUP map's Kho KCN-1 label for industrial; other names identify each region's planned depot without implying capacity. |
| `deliveryNote` | Translate each region's map/archetype into a qualitative Vietnamese access and delivery constraint; locked notes are planning flavor, not measured routes. |
| `customerGroups` | Open-region shares follow their two cohort counts (industrial 54.35/45.65%, residential 50/50%); locked-region groups are provisional archetypes. Shares are basis points totaling 10,000. |
| `traits.shiftBuying` | Industrial is high because the cohorts are factory-gate and dormitory catchments; residential is low, and locked regions have no modeled shift activity. |
| `traits.priceSensitivity` | The open cohorts share the same effective general price-sensitivity coefficient, so both receive the same middle rank; locked regions have no coefficient to rank. |
| `traits.outletDensity` | The two open regions each have six fixed outlets and receive a middle score; locked regions have zero modeled outlets. |
| `traits.localSupply` | Rank aggregate local-supply capacity relative to weekly cohort demand across each open region's clusters; industrial is slightly higher than residential. Locked regions have no demand or supply baseline. |
| `categories[*].publicProfile.buyingPattern` | Summarize the content's recurring category use and the T61/T83 calendar themes in player-facing Vietnamese, without quoting demand multipliers. |
| `categories[*].publicProfile.regionFit` | Rank T78 default-plan 12-week median profits across the eight open region/category seats: top three HIGH, bottom three LOW, remaining two MID. Locked regions are LOW placeholders, not measured T78 seats. |

The locked-region LOW / zero-trait values indicate missing simulation data, not a forecast that those markets are weak; replace those placeholders when cohorts and supply are authored for those regions.

## Beta: Industries C11–C20 goods, suppliers and categories

T251 exports `betaIndustries11To20` from `packages/content/src/beta-industries-11-20.ts`: one object with `categories`, `skus`, and `suppliers`. It is not registered in the loader or package index. M1 data, IDs, content versions and goldens are unchanged.

Source: [V02 exact game inputs](content-beta/values-C11-C20.md), §§2–4, under [decisions U02/U04/U07](content-beta/decisions.md). Public anchors are in [research-anchors.md](content-beta/research-anchors.md); promotional/proxy caveats remain. All encoded prices are game assumptions, even when their scale has a public anchor. These are not observed supplier terms, storage advice or balance acceptance.

Category names and storage follow GDD §4.6/§15: C14 is `frozen`, C15 is `fresh`, all others are `ambient`. Goods and pack names are generic Vietnamese translations of V02. The `sup_beta_<lowercase category>_<cheap|balanced|fast>` IDs and “Nguồn … An Phú” names are fictional game assumptions, one supplier per category/profile, not actual vendor identities or exclusivity claims.

Category standard-unit labels summarize V02 §2, always **within the named use group only**. C11 uses 50 g portions; C12 20 g; C13 10 g; C14/C15 100 g (all game-assumption serving increments). C16 uses washes by task; C17/C18 use task-specific doses; C19 uses pieces/sheets; C20 rolls/sheets. “Theo công dụng” does not make unlike uses interchangeable. No unsupplied `choice` brand, mix or quality coefficients were invented.

Each line below documents one field value and its reason. Money is integer VND per sale pack; MOQs count integer packs; capacity is abstract game space. References to V02 include its one-line reason, not a claim of measured market data.

### Category unit labels

| Field | Value | Source and one-line reason |
|---|---|---|
| `C11.standardUnit` | `phần 50g theo công dụng` | assumption: V02 §2 fish/meat/bean counting increment, with separate uses. |
| `C12.standardUnit` | `phần 20g theo công dụng` | assumption: V02 §2 edible portions, not interchangeable snack/gift utility. |
| `C13.standardUnit` | `phần 10g theo công dụng` | assumption: V02 §2 snack portions within each use group. |
| `C14.standardUnit` | `phần 100g theo công dụng` | assumption: V02 §2 frozen-meal counting increment, not serving advice. |
| `C15.standardUnit` | `phần 100g theo công dụng` | assumption: V02 §2 fresh quantities remain specific to leaves/tomatoes/oranges. |
| `C16.standardUnit` | `lần giặt theo công dụng` | assumption: V02 §2 M1 wash counts; softener cannot replace detergent. |
| `C17.standardUnit` | `liều theo công dụng` | assumption: V02 §2 doses differ by cleaning task. |
| `C18.standardUnit` | `liều theo công dụng` | assumption: V02 §2 shampoo and body wash have distinct dose units. |
| `C19.standardUnit` | `miếng/tờ theo công dụng` | anchor: V02 §2 pack counts, gated by diaper size or wipe use. |
| `C20.standardUnit` | `cuộn/tờ theo công dụng` | anchor plus assumption: V02 §2 roll/sheet counts stay use-specific. |

### SKU packs and economics

| Field | Value | Source and one-line reason |
|---|---|---|
| `C11-01.pack.label` | `hộp 150g` | anchor: V02 §2 fish-can range, generic pack. |
| `C11-01.pack.standardUnits` | `3` | assumption: V02 §2 fish-only 50 g portions. |
| `C11-01.pack.capacityUnits` | `1` | assumption: V02 §2 M1 single-pack footprint. |
| `C11-01.expiryDays` | `730` | assumption: V02 §2 long-life pantry horizon. |
| `C11-01.wholesalePriceVnd` | `18000` | assumption: V02 §3 derive wholesale from generic shelf scale. |
| `C11-01.shelfPriceVnd` | `21600` | anchor: V02 §3 mid-low canned-fish shelf scale; game price. |
| `C11-02.pack.label` | `hộp 200g` | assumption: V02 §2 compact pantry meal. |
| `C11-02.pack.standardUnits` | `4` | assumption: V02 §2 separate meat-only portions. |
| `C11-02.pack.capacityUnits` | `1` | assumption: V02 §2 M1 single-pack footprint. |
| `C11-02.expiryDays` | `730` | assumption: V02 §2 same long-life pantry horizon as fish. |
| `C11-02.wholesalePriceVnd` | `32000` | assumption: V02 §3 larger premium meat can. |
| `C11-02.shelfPriceVnd` | `38400` | assumption: V02 §3 wholesale-based pantry markup. |
| `C11-03.pack.label` | `hộp 400g` | assumption: V02 §2 family pantry pack. |
| `C11-03.pack.standardUnits` | `8` | assumption: V02 §2 bean-only family portions. |
| `C11-03.pack.capacityUnits` | `2` | assumption: V02 §2 M1 small-bulk handling comparator. |
| `C11-03.expiryDays` | `730` | assumption: V02 §2 same long-life pantry horizon as fish. |
| `C11-03.wholesalePriceVnd` | `20000` | assumption: V02 §3 larger bean pack discounts per portion. |
| `C11-03.shelfPriceVnd` | `24000` | assumption: V02 §3 wholesale-based pantry markup. |
| `C12-01.pack.label` | `gói 120g` | anchor: V02 §2 rounded generic biscuit packet. |
| `C12-01.pack.standardUnits` | `6` | assumption: V02 §2 everyday biscuit portions. |
| `C12-01.pack.capacityUnits` | `1` | assumption: V02 §2 M1 single-pack footprint. |
| `C12-01.expiryDays` | `180` | assumption: V02 §2 M1 packaged-noodle horizon pending label. |
| `C12-01.wholesalePriceVnd` | `15000` | assumption: V02 §3 derive from anchored shelf scale. |
| `C12-01.shelfPriceVnd` | `18000` | anchor: V02 §3 near-size biscuit packet; generic game price. |
| `C12-02.pack.label` | `túi 200g` | assumption: V02 §2 small sharing bag. |
| `C12-02.pack.standardUnits` | `10` | assumption: V02 §2 candy portions, separate from gift use. |
| `C12-02.pack.capacityUnits` | `1` | assumption: V02 §2 M1 single-pack footprint. |
| `C12-02.expiryDays` | `365` | assumption: V02 §2 conservative M1 ambient-water horizon. |
| `C12-02.wholesalePriceVnd` | `20000` | assumption: V02 §3 shared snack-price scale. |
| `C12-02.shelfPriceVnd` | `24000` | assumption: V02 §3 everyday-snack markup. |
| `C12-03.pack.label` | `hộp quà 700g` | anchor: V02 §2 approximate gift tin rounded to generic pack. |
| `C12-03.pack.standardUnits` | `35` | assumption: V02 §2 edible portions, separate gift utility. |
| `C12-03.pack.capacityUnits` | `6` | assumption: V02 §2 fragile bulky gift packaging. |
| `C12-03.expiryDays` | `180` | assumption: V02 §2 same biscuit horizon; season end is not expiry. |
| `C12-03.wholesalePriceVnd` | `224000` | assumption: V02 §3 derive from approximate gift shelf scale. |
| `C12-03.shelfPriceVnd` | `280000` | anchor: V02 §3 low-confidence approximate gift-tin scale. |
| `C12-03.outletMarkupBps` | `2500` | assumption: V02 §3 gift packaging and seasonal inventory risk; overrides C12 everyday markup 2000. |
| `C12-03.priceSensitivityBps` | `80000` | assumption: V02 §5 occasion-led gift beta8; overrides C12 everyday beta10. |
| `C13-01.pack.label` | `gói 50g` | anchor: V02 §2 small potato-snack bag. |
| `C13-01.pack.standardUnits` | `5` | assumption: V02 §2 snack portions. |
| `C13-01.pack.capacityUnits` | `2` | assumption: V02 §2 air-filled bag needs extra space. |
| `C13-01.expiryDays` | `180` | assumption: V02 §2 M1 packaged-noodle horizon. |
| `C13-01.wholesalePriceVnd` | `10000` | assumption: V02 §3 derive from snack shelf scale. |
| `C13-01.shelfPriceVnd` | `12000` | anchor: V02 §3 observed small-bag scale, generic game price. |
| `C13-02.pack.label` | `gói 80g` | assumption: V02 §2 small cracker pack near M1 noodle size. |
| `C13-02.pack.standardUnits` | `8` | assumption: V02 §2 cracker-only portions. |
| `C13-02.pack.capacityUnits` | `2` | assumption: V02 §2 same bulky-bag handling as potato snack. |
| `C13-02.expiryDays` | `180` | assumption: V02 §2 same packaged-snack horizon. |
| `C13-02.wholesalePriceVnd` | `12000` | assumption: V02 §3 larger bag than potato snack. |
| `C13-02.shelfPriceVnd` | `14400` | assumption: V02 §3 snack markup, no direct cracker anchor. |
| `C13-03.pack.label` | `gói 100g` | assumption: V02 §2 small dense premium snack. |
| `C13-03.pack.standardUnits` | `10` | assumption: V02 §2 nut-only portions. |
| `C13-03.pack.capacityUnits` | `1` | assumption: V02 §2 dense single-pack footprint. |
| `C13-03.expiryDays` | `180` | assumption: V02 §2 avoid unanchored multi-year nut life. |
| `C13-03.wholesalePriceVnd` | `24000` | assumption: V02 §3 higher ingredient-value snack. |
| `C13-03.shelfPriceVnd` | `28800` | assumption: V02 §3 snack markup, no direct nut anchor. |
| `C14-01.pack.label` | `túi 500g` | assumption: V02 §2 frozen meal bag near spring-roll scale. |
| `C14-01.pack.standardUnits` | `5` | assumption: V02 §2 dumpling portions. |
| `C14-01.pack.capacityUnits` | `3` | assumption: V02 §2 protective cold-pack handling. |
| `C14-01.expiryDays` | `180` | anchor plus assumption: V02 §2 conservative frozen-guidance horizon, not retail label. |
| `C14-01.wholesalePriceVnd` | `60000` | assumption: V02 §3 near anchored spring-roll meal scale. |
| `C14-01.shelfPriceVnd` | `72000` | assumption: V02 §3 below spring-roll anchor; product mismatch unmeasured. |
| `C14-02.pack.label` | `túi 400g` | anchor: V02 §2 spring-roll bag. |
| `C14-02.pack.standardUnits` | `4` | assumption: V02 §2 spring-roll portions. |
| `C14-02.pack.capacityUnits` | `3` | assumption: V02 §2 same frozen handling allowance. |
| `C14-02.expiryDays` | `180` | assumption: V02 §2 same conservative frozen-meal horizon. |
| `C14-02.wholesalePriceVnd` | `64000` | assumption: V02 §3 derive from near-anchor shelf scale. |
| `C14-02.shelfPriceVnd` | `76800` | anchor: V02 §3 generic price below listing, ignoring multi-buy promotion. |
| `C14-03.pack.label` | `túi 500g` | assumption: V02 §2 same frozen-meal pack scale. |
| `C14-03.pack.standardUnits` | `5` | assumption: V02 §2 fish-ball portions. |
| `C14-03.pack.capacityUnits` | `3` | assumption: V02 §2 same frozen handling allowance. |
| `C14-03.expiryDays` | `180` | assumption: V02 §2 same conservative frozen-meal horizon. |
| `C14-03.wholesalePriceVnd` | `40000` | assumption: V02 §3 cheaper frozen meal ingredient. |
| `C14-03.shelfPriceVnd` | `48000` | assumption: V02 §3 frozen markup, no fish-ball anchor. |
| `C15-01.pack.label` | `túi 300g` | assumption: V02 §2 small short-life fresh lot. |
| `C15-01.pack.standardUnits` | `3` | assumption: V02 §2 leaf-only portions. |
| `C15-01.pack.capacityUnits` | `2` | assumption: V02 §2 protect light bulky leaves. |
| `C15-01.expiryDays` | `3` | assumption: V02 §2 fragile replenishment horizon, not safety advice. |
| `C15-01.wholesalePriceVnd` | `12000` | assumption: V02 §3 small-lot outlay near M1 noodle cup. |
| `C15-01.shelfPriceVnd` | `15000` | assumption: V02 §3 fresh-waste markup; no produce anchor. |
| `C15-02.pack.label` | `khay 500g` | assumption: V02 §2 household cooking lot. |
| `C15-02.pack.standardUnits` | `5` | assumption: V02 §2 tomato-only cooking quantities. |
| `C15-02.pack.capacityUnits` | `2` | assumption: V02 §2 protected small-lot handling. |
| `C15-02.expiryDays` | `7` | assumption: V02 §2 one game week, less fragile than leaves. |
| `C15-02.wholesalePriceVnd` | `20000` | assumption: V02 §3 larger fresh cooking lot. |
| `C15-02.shelfPriceVnd` | `25000` | assumption: V02 §3 fresh-waste markup; no tomato anchor. |
| `C15-03.pack.label` | `túi cam 1kg` | assumption: V02 §2 one specified fruit, not all fruit. |
| `C15-03.pack.standardUnits` | `10` | assumption: V02 §2 orange-only portions. |
| `C15-03.pack.capacityUnits` | `4` | assumption: V02 §2 M1 large-pouch comparator plus fresh handling. |
| `C15-03.expiryDays` | `10` | assumption: V02 §2 oranges keep longer than leaves, unmeasured. |
| `C15-03.wholesalePriceVnd` | `36000` | assumption: V02 §3 larger stock-up fruit bag. |
| `C15-03.shelfPriceVnd` | `45000` | assumption: V02 §3 fresh-waste markup; no fruit anchor. |
| `C16-01.pack.label` | `gói 800g` | assumption: V02 §2 retain exact M1 powder pack. |
| `C16-01.pack.standardUnits` | `16` | assumption: V02 §2 retain M1 powder wash conversion. |
| `C16-01.pack.capacityUnits` | `2` | assumption: V02 §2 retain exact M1 footprint. |
| `C16-01.expiryDays` | `730` | assumption: V02 §2 retain exact M1 expiry. |
| `C16-01.wholesalePriceVnd` | `25000` | assumption: V02 §3 retain exact M1 wholesale. |
| `C16-01.shelfPriceVnd` | `31000` | assumption: V02 §3 retain M1 reference, not runtime retail. |
| `C16-02.pack.label` | `túi 2kg` | assumption: V02 §2 retain M1 pack, not different branded listing. |
| `C16-02.pack.standardUnits` | `40` | assumption: V02 §2 retain M1 liquid wash conversion. |
| `C16-02.pack.capacityUnits` | `4` | assumption: V02 §2 retain exact M1 footprint. |
| `C16-02.expiryDays` | `730` | assumption: V02 §2 retain exact M1 expiry. |
| `C16-02.wholesalePriceVnd` | `65000` | assumption: V02 §3 retain exact M1 wholesale. |
| `C16-02.shelfPriceVnd` | `80000` | assumption: V02 §3 retain M1 reference, not runtime retail. |
| `C16-03.pack.label` | `chai 1L` | assumption: V02 §2 retain exact M1 softener bottle. |
| `C16-03.pack.standardUnits` | `25` | assumption: V02 §2 treated washes, not extra detergent demand. |
| `C16-03.pack.capacityUnits` | `2` | assumption: V02 §2 retain exact M1 footprint. |
| `C16-03.expiryDays` | `730` | assumption: V02 §2 retain exact M1 expiry. |
| `C16-03.wholesalePriceVnd` | `38000` | assumption: V02 §3 retain exact M1 wholesale. |
| `C16-03.shelfPriceVnd` | `48000` | assumption: V02 §3 retain M1 reference, no softener price anchor. |
| `C17-01.pack.label` | `chai 1.9L` | anchor: V02 §2 dishwashing bottle scale. |
| `C17-01.pack.standardUnits` | `38` | assumption: V02 §2 dishwashing doses, not cleaning advice. |
| `C17-01.pack.capacityUnits` | `4` | assumption: V02 §2 M1 large-pouch footprint comparator. |
| `C17-01.expiryDays` | `730` | assumption: V02 §2 M1 laundry long-life horizon. |
| `C17-01.wholesalePriceVnd` | `47000` | assumption: V02 §3 wholesale chosen near observed shelf scale. |
| `C17-01.shelfPriceVnd` | `55460` | anchor: V02 §3 exact game price near dishwashing listing. |
| `C17-02.pack.label` | `chai 1L` | assumption: V02 §2 M1 softener bottle-size comparator. |
| `C17-02.pack.standardUnits` | `10` | assumption: V02 §2 floor-only doses. |
| `C17-02.pack.capacityUnits` | `2` | assumption: V02 §2 M1 bottle footprint. |
| `C17-02.expiryDays` | `730` | assumption: V02 §2 M1 laundry long-life horizon. |
| `C17-02.wholesalePriceVnd` | `30000` | assumption: V02 §3 lower-value household cleaning use. |
| `C17-02.shelfPriceVnd` | `35400` | assumption: V02 §3 household markup, no floor-cleaner anchor. |
| `C17-03.pack.label` | `chai 500ml` | assumption: V02 §2 task-specific small spray bottle. |
| `C17-03.pack.standardUnits` | `20` | assumption: V02 §2 kitchen-only doses. |
| `C17-03.pack.capacityUnits` | `1` | assumption: V02 §2 M1 small-bottle footprint. |
| `C17-03.expiryDays` | `730` | assumption: V02 §2 M1 laundry long-life horizon. |
| `C17-03.wholesalePriceVnd` | `40000` | assumption: V02 §3 task-specific premium per volume. |
| `C17-03.shelfPriceVnd` | `47200` | assumption: V02 §3 household markup, no kitchen-cleaner anchor. |
| `C18-01.pack.label` | `gói 6ml` | assumption: V02 §2 one trial wash. |
| `C18-01.pack.standardUnits` | `1` | assumption: V02 §2 shampoo-only game wash. |
| `C18-01.pack.capacityUnits` | `1` | assumption: V02 §2 conservative minimum integer footprint. |
| `C18-01.expiryDays` | `730` | assumption: V02 §2 M1 laundry long-life horizon. |
| `C18-01.wholesalePriceVnd` | `1600` | assumption: V02 §3 low upfront trial outlay. |
| `C18-01.shelfPriceVnd` | `2000` | assumption: V02 §3 trial premium per dose versus bottle. |
| `C18-02.pack.label` | `chai 600ml` | anchor: V02 §2 shampoo bottle scale. |
| `C18-02.pack.standardUnits` | `100` | assumption: V02 §2 same game dose as sachet. |
| `C18-02.pack.capacityUnits` | `2` | assumption: V02 §2 bottle space rounded upward. |
| `C18-02.expiryDays` | `730` | assumption: V02 §2 M1 laundry long-life horizon. |
| `C18-02.wholesalePriceVnd` | `112000` | assumption: V02 §3 derive from near-anchor shelf scale. |
| `C18-02.shelfPriceVnd` | `140000` | anchor: V02 §3 rounded generic shampoo price. |
| `C18-03.pack.label` | `chai 800g` | anchor: V02 §2 body-wash bottle scale. |
| `C18-03.pack.standardUnits` | `80` | assumption: V02 §2 body-wash-only doses. |
| `C18-03.pack.capacityUnits` | `2` | assumption: V02 §2 M1 powder-pack footprint comparator. |
| `C18-03.expiryDays` | `730` | assumption: V02 §2 M1 laundry long-life horizon. |
| `C18-03.wholesalePriceVnd` | `84000` | assumption: V02 §3 derive from anchored shelf scale. |
| `C18-03.shelfPriceVnd` | `105000` | anchor: V02 §3 body-wash listing scale, generic game price. |
| `C19-01.pack.label` | `gói cỡ S 60 miếng` | anchor: V02 §2 unambiguous small-size piece-count listing. |
| `C19-01.pack.standardUnits` | `60` | anchor: V02 §2 pieces in correct-size pack. |
| `C19-01.pack.capacityUnits` | `12` | assumption: V02 §2 bulky absorbent-pack space. |
| `C19-01.expiryDays` | `730` | assumption: V02 §2 M1 long-life horizon pending product label. |
| `C19-01.wholesalePriceVnd` | `144000` | assumption: V02 §3 derive from near-anchor shelf scale. |
| `C19-01.shelfPriceVnd` | `172800` | anchor: V02 §3 rounded generic small-diaper price. |
| `C19-02.pack.label` | `gói cỡ L 88 miếng` | anchor: V02 §2 large-size piece-count listing. |
| `C19-02.pack.standardUnits` | `88` | anchor: V02 §2 separate correct-size eligibility. |
| `C19-02.pack.capacityUnits` | `18` | assumption: V02 §2 scale small-diaper footprint upward by count. |
| `C19-02.expiryDays` | `730` | assumption: V02 §2 same unmeasured hygiene-pack horizon. |
| `C19-02.wholesalePriceVnd` | `324000` | assumption: V02 §3 derive from near-anchor shelf scale. |
| `C19-02.shelfPriceVnd` | `388800` | anchor: V02 §3 exact game price near large-diaper listing. |
| `C19-03.pack.label` | `gói 80 tờ` | anchor: V02 §2 baby-wipe sheet-count listing. |
| `C19-03.pack.standardUnits` | `80` | anchor: V02 §2 wipe sheets, never diaper replacement. |
| `C19-03.pack.capacityUnits` | `2` | assumption: V02 §2 compact wet-pack handling. |
| `C19-03.expiryDays` | `730` | assumption: V02 §2 unopened-pack horizon, not measured wipe stability. |
| `C19-03.wholesalePriceVnd` | `27000` | assumption: V02 §3 derive from near-anchor shelf scale. |
| `C19-03.shelfPriceVnd` | `32400` | anchor: V02 §3 rounded generic wipe price. |
| `C20-01.pack.label` | `lốc 6 cuộn` | anchor: V02 §2 toilet-paper roll-count listings. |
| `C20-01.pack.standardUnits` | `6` | anchor: V02 §2 rolls, no invented sheets per roll. |
| `C20-01.pack.capacityUnits` | `10` | assumption: V02 §2 low-density paper costs extra space. |
| `C20-01.expiryDays` | `730` | assumption: V02 §2 game inventory-aging cap, not natural paper expiry. |
| `C20-01.wholesalePriceVnd` | `45000` | assumption: V02 §3 derive from mid-range shelf scale. |
| `C20-01.shelfPriceVnd` | `53100` | anchor: V02 §3 mid-range generic multi-roll price. |
| `C20-02.pack.label` | `hộp 180 tờ` | anchor: V02 §2 facial-tissue sheet-count listing. |
| `C20-02.pack.standardUnits` | `180` | anchor: V02 §2 facial sheets, separate from toilet/kitchen uses. |
| `C20-02.pack.capacityUnits` | `3` | assumption: V02 §2 bulky-box footprint. |
| `C20-02.expiryDays` | `730` | assumption: V02 §2 same game inventory-aging cap. |
| `C20-02.wholesalePriceVnd` | `20000` | assumption: V02 §3 derive from near-anchor shelf scale. |
| `C20-02.shelfPriceVnd` | `23600` | anchor: V02 §3 generic price below tissue listing. |
| `C20-03.pack.label` | `cuộn 100 tờ` | assumption: V02 §2 one kitchen roll, no direct anchor. |
| `C20-03.pack.standardUnits` | `100` | assumption: V02 §2 kitchen-only sheet count. |
| `C20-03.pack.capacityUnits` | `3` | assumption: V02 §2 same bulky-paper handling allowance. |
| `C20-03.expiryDays` | `730` | assumption: V02 §2 same game inventory-aging cap. |
| `C20-03.wholesalePriceVnd` | `16000` | assumption: V02 §3 lower-outlay kitchen roll. |
| `C20-03.shelfPriceVnd` | `18880` | assumption: V02 §3 household markup, no kitchen-paper anchor. |

### Supplier offers

All offers are V02 §4 game assumptions, not actual supplier quotations. Cheap/balanced/fast costs follow its standard wholesale fractions except retained C16 costs and the explicit T262d C12/C14/C18-01/C19 overrides below (all to measure; coverage evidence is named per changed row). MOQ values use its per-SKU base-lot reasons and bulk/small-lot multipliers. Ambient, frozen and fresh lead profiles preserve distinct handling. Daily capacity, credit and reliability are **to measure**, not implied infinite supply.

| Field | Value | Source and one-line reason |
|---|---|---|
| `sup_beta_c11_cheap.C11-01.unitCostVnd` | `12960` | assumption: V02 §4 slow bulk cost. |
| `sup_beta_c11_cheap.C11-01.moq` | `48` | assumption: V02 §4 compact-can bulk lot. |
| `sup_beta_c11_cheap.C11-01.leadTimeDays` | `5` | assumption: V02 §4 ambient cheap route. |
| `sup_beta_c11_balanced.C11-01.unitCostVnd` | `13680` | assumption: V02 §4 balanced cost. |
| `sup_beta_c11_balanced.C11-01.moq` | `24` | assumption: V02 §4 compact-can base case. |
| `sup_beta_c11_balanced.C11-01.leadTimeDays` | `3` | assumption: V02 §4 ambient balanced route. |
| `sup_beta_c11_fast.C11-01.unitCostVnd` | `14400` | assumption: V02 §4 fast-source premium. |
| `sup_beta_c11_fast.C11-01.moq` | `12` | assumption: V02 §4 half base case. |
| `sup_beta_c11_fast.C11-01.leadTimeDays` | `2` | assumption: V02 §4 ambient fast route. |
| `sup_beta_c11_cheap.C11-02.unitCostVnd` | `23040` | assumption: V02 §4 slow bulk cost. |
| `sup_beta_c11_cheap.C11-02.moq` | `24` | assumption: V02 §4 dearer-meat bulk lot. |
| `sup_beta_c11_cheap.C11-02.leadTimeDays` | `5` | assumption: V02 §4 ambient cheap route. |
| `sup_beta_c11_balanced.C11-02.unitCostVnd` | `24320` | assumption: V02 §4 balanced cost. |
| `sup_beta_c11_balanced.C11-02.moq` | `12` | assumption: V02 §4 dearer-meat base lot. |
| `sup_beta_c11_balanced.C11-02.leadTimeDays` | `3` | assumption: V02 §4 ambient balanced route. |
| `sup_beta_c11_fast.C11-02.unitCostVnd` | `25600` | assumption: V02 §4 fast-source premium. |
| `sup_beta_c11_fast.C11-02.moq` | `6` | assumption: V02 §4 half base lot. |
| `sup_beta_c11_fast.C11-02.leadTimeDays` | `2` | assumption: V02 §4 ambient fast route. |
| `sup_beta_c11_cheap.C11-03.unitCostVnd` | `14400` | assumption: V02 §4 slow bulk cost. |
| `sup_beta_c11_cheap.C11-03.moq` | `24` | assumption: V02 §4 larger-can bulk lot. |
| `sup_beta_c11_cheap.C11-03.leadTimeDays` | `5` | assumption: V02 §4 ambient cheap route. |
| `sup_beta_c11_balanced.C11-03.unitCostVnd` | `15200` | assumption: V02 §4 balanced cost. |
| `sup_beta_c11_balanced.C11-03.moq` | `12` | assumption: V02 §4 larger-can base lot. |
| `sup_beta_c11_balanced.C11-03.leadTimeDays` | `3` | assumption: V02 §4 ambient balanced route. |
| `sup_beta_c11_fast.C11-03.unitCostVnd` | `16000` | assumption: V02 §4 fast-source premium. |
| `sup_beta_c11_fast.C11-03.moq` | `6` | assumption: V02 §4 half base lot. |
| `sup_beta_c11_fast.C11-03.leadTimeDays` | `2` | assumption: V02 §4 ambient fast route. |
| `sup_beta_c12_cheap.C12-01.unitCostVnd` | `11025` | assumption: T262d, to measure; 73.5% of wholesale narrows contribution after coverage `new_urban-C12` 2300M / `residential-C12` 1948M; frequency separately supports suburban 277M. |
| `sup_beta_c12_cheap.C12-01.moq` | `48` | assumption: V02 §4 small-snack bulk case. |
| `sup_beta_c12_cheap.C12-01.leadTimeDays` | `5` | assumption: V02 §4 ambient cheap route. |
| `sup_beta_c12_balanced.C12-01.unitCostVnd` | `11625` | assumption: T262d, to measure; 77.5% of wholesale, motivated by coverage `new_urban-C12` 2300M / `residential-C12` 1948M profit. |
| `sup_beta_c12_balanced.C12-01.moq` | `24` | assumption: V02 §4 small-snack base case. |
| `sup_beta_c12_balanced.C12-01.leadTimeDays` | `3` | assumption: V02 §4 ambient balanced route. |
| `sup_beta_c12_fast.C12-01.unitCostVnd` | `12225` | assumption: T262d, to measure; 81.5% of wholesale, motivated by coverage `new_urban-C12` 2300M / `residential-C12` 1948M profit. |
| `sup_beta_c12_fast.C12-01.moq` | `12` | assumption: V02 §4 half base case. |
| `sup_beta_c12_fast.C12-01.leadTimeDays` | `2` | assumption: V02 §4 ambient fast route. |
| `sup_beta_c12_cheap.C12-02.unitCostVnd` | `14700` | assumption: T262d, to measure; 73.5% of wholesale, motivated by coverage `new_urban-C12` 2300M / `residential-C12` 1948M profit. |
| `sup_beta_c12_cheap.C12-02.moq` | `48` | assumption: V02 §4 same sharing-snack bulk case. |
| `sup_beta_c12_cheap.C12-02.leadTimeDays` | `5` | assumption: V02 §4 ambient cheap route. |
| `sup_beta_c12_balanced.C12-02.unitCostVnd` | `15500` | assumption: T262d, to measure; 77.5% of wholesale, motivated by coverage `new_urban-C12` 2300M / `residential-C12` 1948M profit. |
| `sup_beta_c12_balanced.C12-02.moq` | `24` | assumption: V02 §4 same small-snack base case. |
| `sup_beta_c12_balanced.C12-02.leadTimeDays` | `3` | assumption: V02 §4 ambient balanced route. |
| `sup_beta_c12_fast.C12-02.unitCostVnd` | `16300` | assumption: T262d, to measure; 81.5% of wholesale, motivated by coverage `new_urban-C12` 2300M / `residential-C12` 1948M profit. |
| `sup_beta_c12_fast.C12-02.moq` | `12` | assumption: V02 §4 half base case. |
| `sup_beta_c12_fast.C12-02.leadTimeDays` | `2` | assumption: V02 §4 ambient fast route. |
| `sup_beta_c12_cheap.C12-03.unitCostVnd` | `164640` | assumption: T262d, to measure; 73.5% of wholesale, motivated by coverage `new_urban-C12` 2300M / `residential-C12` 1948M profit. |
| `sup_beta_c12_cheap.C12-03.moq` | `12` | assumption: V02 §4 expensive gift bulk lot limits exposure. |
| `sup_beta_c12_cheap.C12-03.leadTimeDays` | `5` | assumption: V02 §4 ambient cheap route. |
| `sup_beta_c12_balanced.C12-03.unitCostVnd` | `173600` | assumption: T262d, to measure; 77.5% of wholesale, motivated by coverage `new_urban-C12` 2300M / `residential-C12` 1948M profit. |
| `sup_beta_c12_balanced.C12-03.moq` | `6` | assumption: V02 §4 small high-value gift base lot. |
| `sup_beta_c12_balanced.C12-03.leadTimeDays` | `3` | assumption: V02 §4 ambient balanced route. |
| `sup_beta_c12_fast.C12-03.unitCostVnd` | `182560` | assumption: T262d, to measure; 81.5% of wholesale, motivated by coverage `new_urban-C12` 2300M / `residential-C12` 1948M profit. |
| `sup_beta_c12_fast.C12-03.moq` | `3` | assumption: V02 §4 half gift base lot. |
| `sup_beta_c12_fast.C12-03.leadTimeDays` | `2` | assumption: V02 §4 ambient fast route. |
| `sup_beta_c13_cheap.C13-01.unitCostVnd` | `7200` | assumption: V02 §4 slow bulk cost. |
| `sup_beta_c13_cheap.C13-01.moq` | `48` | assumption: V02 §4 small-snack bulk case. |
| `sup_beta_c13_cheap.C13-01.leadTimeDays` | `5` | assumption: V02 §4 ambient cheap route. |
| `sup_beta_c13_balanced.C13-01.unitCostVnd` | `7600` | assumption: V02 §4 balanced cost. |
| `sup_beta_c13_balanced.C13-01.moq` | `24` | assumption: V02 §4 small-snack base case. |
| `sup_beta_c13_balanced.C13-01.leadTimeDays` | `3` | assumption: V02 §4 ambient balanced route. |
| `sup_beta_c13_fast.C13-01.unitCostVnd` | `8000` | assumption: V02 §4 fast-source premium. |
| `sup_beta_c13_fast.C13-01.moq` | `12` | assumption: V02 §4 half base case. |
| `sup_beta_c13_fast.C13-01.leadTimeDays` | `2` | assumption: V02 §4 ambient fast route. |
| `sup_beta_c13_cheap.C13-02.unitCostVnd` | `8640` | assumption: V02 §4 slow bulk cost. |
| `sup_beta_c13_cheap.C13-02.moq` | `48` | assumption: V02 §4 same snack bulk case. |
| `sup_beta_c13_cheap.C13-02.leadTimeDays` | `5` | assumption: V02 §4 ambient cheap route. |
| `sup_beta_c13_balanced.C13-02.unitCostVnd` | `9120` | assumption: V02 §4 balanced cost. |
| `sup_beta_c13_balanced.C13-02.moq` | `24` | assumption: V02 §4 same snack base case. |
| `sup_beta_c13_balanced.C13-02.leadTimeDays` | `3` | assumption: V02 §4 ambient balanced route. |
| `sup_beta_c13_fast.C13-02.unitCostVnd` | `9600` | assumption: V02 §4 fast-source premium. |
| `sup_beta_c13_fast.C13-02.moq` | `12` | assumption: V02 §4 half base case. |
| `sup_beta_c13_fast.C13-02.leadTimeDays` | `2` | assumption: V02 §4 ambient fast route. |
| `sup_beta_c13_cheap.C13-03.unitCostVnd` | `17280` | assumption: V02 §4 slow bulk cost. |
| `sup_beta_c13_cheap.C13-03.moq` | `24` | assumption: V02 §4 premium-nut bulk lot. |
| `sup_beta_c13_cheap.C13-03.leadTimeDays` | `5` | assumption: V02 §4 ambient cheap route. |
| `sup_beta_c13_balanced.C13-03.unitCostVnd` | `18240` | assumption: V02 §4 balanced cost. |
| `sup_beta_c13_balanced.C13-03.moq` | `12` | assumption: V02 §4 smaller high-value nut lot. |
| `sup_beta_c13_balanced.C13-03.leadTimeDays` | `3` | assumption: V02 §4 ambient balanced route. |
| `sup_beta_c13_fast.C13-03.unitCostVnd` | `19200` | assumption: V02 §4 fast-source premium. |
| `sup_beta_c13_fast.C13-03.moq` | `6` | assumption: V02 §4 half nut base lot. |
| `sup_beta_c13_fast.C13-03.leadTimeDays` | `2` | assumption: V02 §4 ambient fast route. |
| `sup_beta_c14_cheap.C14-01.unitCostVnd` | `46800` | assumption: T262d, to measure; 78% of wholesale narrows spread after coverage `new_urban-C14` 3206M / `residential-C14` 1717M profit; storage eligibility is unchanged. |
| `sup_beta_c14_cheap.C14-01.moq` | `24` | assumption: V02 §4 frozen bulk lot limits equipment exposure. |
| `sup_beta_c14_cheap.C14-01.leadTimeDays` | `3` | assumption: V02 §4 frozen cheap route. |
| `sup_beta_c14_balanced.C14-01.unitCostVnd` | `49200` | assumption: T262d, to measure; 82% of wholesale, motivated by coverage `new_urban-C14` 3206M / `residential-C14` 1717M profit. |
| `sup_beta_c14_balanced.C14-01.moq` | `12` | assumption: V02 §4 small frozen base lot. |
| `sup_beta_c14_balanced.C14-01.leadTimeDays` | `2` | assumption: V02 §4 frozen balanced route. |
| `sup_beta_c14_fast.C14-01.unitCostVnd` | `51600` | assumption: T262d, to measure; 86% of wholesale, motivated by coverage `new_urban-C14` 3206M / `residential-C14` 1717M profit. |
| `sup_beta_c14_fast.C14-01.moq` | `6` | assumption: V02 §4 half frozen base lot. |
| `sup_beta_c14_fast.C14-01.leadTimeDays` | `1` | assumption: V02 §4 frozen fast route. |
| `sup_beta_c14_cheap.C14-02.unitCostVnd` | `49920` | assumption: T262d, to measure; 78% of wholesale, motivated by coverage `new_urban-C14` 3206M / `residential-C14` 1717M profit. |
| `sup_beta_c14_cheap.C14-02.moq` | `24` | assumption: V02 §4 same frozen-meal bulk lot. |
| `sup_beta_c14_cheap.C14-02.leadTimeDays` | `3` | assumption: V02 §4 frozen cheap route. |
| `sup_beta_c14_balanced.C14-02.unitCostVnd` | `52480` | assumption: T262d, to measure; 82% of wholesale, motivated by coverage `new_urban-C14` 3206M / `residential-C14` 1717M profit. |
| `sup_beta_c14_balanced.C14-02.moq` | `12` | assumption: V02 §4 same frozen-meal base lot. |
| `sup_beta_c14_balanced.C14-02.leadTimeDays` | `2` | assumption: V02 §4 frozen balanced route. |
| `sup_beta_c14_fast.C14-02.unitCostVnd` | `55040` | assumption: T262d, to measure; 86% of wholesale, motivated by coverage `new_urban-C14` 3206M / `residential-C14` 1717M profit. |
| `sup_beta_c14_fast.C14-02.moq` | `6` | assumption: V02 §4 half frozen base lot. |
| `sup_beta_c14_fast.C14-02.leadTimeDays` | `1` | assumption: V02 §4 frozen fast route. |
| `sup_beta_c14_cheap.C14-03.unitCostVnd` | `31200` | assumption: T262d, to measure; 78% of wholesale, motivated by coverage `new_urban-C14` 3206M / `residential-C14` 1717M profit. |
| `sup_beta_c14_cheap.C14-03.moq` | `24` | assumption: V02 §4 same frozen-meal bulk lot. |
| `sup_beta_c14_cheap.C14-03.leadTimeDays` | `3` | assumption: V02 §4 frozen cheap route. |
| `sup_beta_c14_balanced.C14-03.unitCostVnd` | `32800` | assumption: T262d, to measure; 82% of wholesale, motivated by coverage `new_urban-C14` 3206M / `residential-C14` 1717M profit. |
| `sup_beta_c14_balanced.C14-03.moq` | `12` | assumption: V02 §4 same frozen-meal base lot. |
| `sup_beta_c14_balanced.C14-03.leadTimeDays` | `2` | assumption: V02 §4 frozen balanced route. |
| `sup_beta_c14_fast.C14-03.unitCostVnd` | `34400` | assumption: T262d, to measure; 86% of wholesale, motivated by coverage `new_urban-C14` 3206M / `residential-C14` 1717M profit. |
| `sup_beta_c14_fast.C14-03.moq` | `6` | assumption: V02 §4 half frozen base lot. |
| `sup_beta_c14_fast.C14-03.leadTimeDays` | `1` | assumption: V02 §4 frozen fast route. |
| `sup_beta_c15_cheap.C15-01.unitCostVnd` | `8640` | assumption: V02 §4 slow bulk cost. |
| `sup_beta_c15_cheap.C15-01.moq` | `12` | assumption: V02 §4 short-life leaf bulk micro-lot. |
| `sup_beta_c15_cheap.C15-01.leadTimeDays` | `2` | assumption: V02 §4 fresh cheap route, fragile arrival. |
| `sup_beta_c15_balanced.C15-01.unitCostVnd` | `9120` | assumption: V02 §4 balanced cost. |
| `sup_beta_c15_balanced.C15-01.moq` | `6` | assumption: V02 §4 short-life leaf base micro-lot. |
| `sup_beta_c15_balanced.C15-01.leadTimeDays` | `1` | assumption: V02 §4 fresh balanced route. |
| `sup_beta_c15_fast.C15-01.unitCostVnd` | `9600` | assumption: V02 §4 fast-source premium. |
| `sup_beta_c15_fast.C15-01.moq` | `3` | assumption: V02 §4 half leaf base lot. |
| `sup_beta_c15_fast.C15-01.leadTimeDays` | `0` | assumption: V02 §4 fresh same-day local supply. |
| `sup_beta_c15_cheap.C15-02.unitCostVnd` | `14400` | assumption: V02 §4 slow bulk cost. |
| `sup_beta_c15_cheap.C15-02.moq` | `16` | assumption: V02 §4 longer-lived tomato bulk lot. |
| `sup_beta_c15_cheap.C15-02.leadTimeDays` | `2` | assumption: V02 §4 fresh cheap route. |
| `sup_beta_c15_balanced.C15-02.unitCostVnd` | `15200` | assumption: V02 §4 balanced cost. |
| `sup_beta_c15_balanced.C15-02.moq` | `8` | assumption: V02 §4 longer-lived tomato base lot. |
| `sup_beta_c15_balanced.C15-02.leadTimeDays` | `1` | assumption: V02 §4 fresh balanced route. |
| `sup_beta_c15_fast.C15-02.unitCostVnd` | `16000` | assumption: V02 §4 fast-source premium. |
| `sup_beta_c15_fast.C15-02.moq` | `4` | assumption: V02 §4 half tomato base lot. |
| `sup_beta_c15_fast.C15-02.leadTimeDays` | `0` | assumption: V02 §4 fresh same-day local supply. |
| `sup_beta_c15_cheap.C15-03.unitCostVnd` | `25920` | assumption: V02 §4 slow bulk cost. |
| `sup_beta_c15_cheap.C15-03.moq` | `12` | assumption: V02 §4 bulky fruit bulk lot. |
| `sup_beta_c15_cheap.C15-03.leadTimeDays` | `2` | assumption: V02 §4 fresh cheap route. |
| `sup_beta_c15_balanced.C15-03.unitCostVnd` | `27360` | assumption: V02 §4 balanced cost. |
| `sup_beta_c15_balanced.C15-03.moq` | `6` | assumption: V02 §4 bulky fruit base lot. |
| `sup_beta_c15_balanced.C15-03.leadTimeDays` | `1` | assumption: V02 §4 fresh balanced route. |
| `sup_beta_c15_fast.C15-03.unitCostVnd` | `28800` | assumption: V02 §4 fast-source premium. |
| `sup_beta_c15_fast.C15-03.moq` | `3` | assumption: V02 §4 half fruit base lot. |
| `sup_beta_c15_fast.C15-03.leadTimeDays` | `0` | assumption: V02 §4 fresh same-day local supply. |
| `sup_beta_c16_cheap.C16-01.unitCostVnd` | `19000` | assumption: V02 §4 retain cheapest M1 powder cost. |
| `sup_beta_c16_cheap.C16-01.moq` | `40` | assumption: V02 §4 double M1-based powder lot. |
| `sup_beta_c16_cheap.C16-01.leadTimeDays` | `5` | assumption: V02 §4 ambient cheap route, not M1 lead. |
| `sup_beta_c16_balanced.C16-01.unitCostVnd` | `20000` | assumption: V02 §4 alternate-source balanced cost. |
| `sup_beta_c16_balanced.C16-01.moq` | `20` | assumption: V02 §4 retain M1 base powder MOQ. |
| `sup_beta_c16_balanced.C16-01.leadTimeDays` | `3` | assumption: V02 §4 ambient balanced route. |
| `sup_beta_c16_fast.C16-01.unitCostVnd` | `21000` | assumption: V02 §4 alternate-source fast premium. |
| `sup_beta_c16_fast.C16-01.moq` | `10` | assumption: V02 §4 half powder base lot. |
| `sup_beta_c16_fast.C16-01.leadTimeDays` | `2` | assumption: V02 §4 ambient fast route. |
| `sup_beta_c16_cheap.C16-02.unitCostVnd` | `50000` | assumption: V02 §4 retain cheapest M1 liquid cost. |
| `sup_beta_c16_cheap.C16-02.moq` | `32` | assumption: V02 §4 double even-rounded liquid lot. |
| `sup_beta_c16_cheap.C16-02.leadTimeDays` | `5` | assumption: V02 §4 ambient cheap route, not M1 lead. |
| `sup_beta_c16_balanced.C16-02.unitCostVnd` | `52000` | assumption: V02 §4 alternate-source balanced cost. |
| `sup_beta_c16_balanced.C16-02.moq` | `16` | assumption: V02 §4 round M1 lot to even count. |
| `sup_beta_c16_balanced.C16-02.leadTimeDays` | `3` | assumption: V02 §4 ambient balanced route. |
| `sup_beta_c16_fast.C16-02.unitCostVnd` | `54600` | assumption: V02 §4 alternate-source fast premium. |
| `sup_beta_c16_fast.C16-02.moq` | `8` | assumption: V02 §4 half even liquid base lot. |
| `sup_beta_c16_fast.C16-02.leadTimeDays` | `2` | assumption: V02 §4 ambient fast route. |
| `sup_beta_c16_cheap.C16-03.unitCostVnd` | `29000` | assumption: V02 §4 retain cheapest M1 softener cost. |
| `sup_beta_c16_cheap.C16-03.moq` | `40` | assumption: V02 §4 double M1-based softener lot. |
| `sup_beta_c16_cheap.C16-03.leadTimeDays` | `5` | assumption: V02 §4 ambient cheap route, not M1 lead. |
| `sup_beta_c16_balanced.C16-03.unitCostVnd` | `30400` | assumption: V02 §4 alternate-source balanced cost. |
| `sup_beta_c16_balanced.C16-03.moq` | `20` | assumption: V02 §4 retain M1 softener base MOQ. |
| `sup_beta_c16_balanced.C16-03.leadTimeDays` | `3` | assumption: V02 §4 ambient balanced route. |
| `sup_beta_c16_fast.C16-03.unitCostVnd` | `31920` | assumption: V02 §4 alternate-source fast premium. |
| `sup_beta_c16_fast.C16-03.moq` | `10` | assumption: V02 §4 half softener base lot. |
| `sup_beta_c16_fast.C16-03.leadTimeDays` | `2` | assumption: V02 §4 ambient fast route. |
| `sup_beta_c17_cheap.C17-01.unitCostVnd` | `33840` | assumption: V02 §4 slow bulk cost. |
| `sup_beta_c17_cheap.C17-01.moq` | `24` | assumption: V02 §4 large dishwashing-bottle bulk lot. |
| `sup_beta_c17_cheap.C17-01.leadTimeDays` | `5` | assumption: V02 §4 ambient cheap route. |
| `sup_beta_c17_balanced.C17-01.unitCostVnd` | `35720` | assumption: V02 §4 balanced cost. |
| `sup_beta_c17_balanced.C17-01.moq` | `12` | assumption: V02 §4 large-bottle even handling lot. |
| `sup_beta_c17_balanced.C17-01.leadTimeDays` | `3` | assumption: V02 §4 ambient balanced route. |
| `sup_beta_c17_fast.C17-01.unitCostVnd` | `37600` | assumption: V02 §4 fast-source premium. |
| `sup_beta_c17_fast.C17-01.moq` | `6` | assumption: V02 §4 half dishwashing base lot. |
| `sup_beta_c17_fast.C17-01.leadTimeDays` | `2` | assumption: V02 §4 ambient fast route. |
| `sup_beta_c17_cheap.C17-02.unitCostVnd` | `21600` | assumption: V02 §4 slow bulk cost. |
| `sup_beta_c17_cheap.C17-02.moq` | `40` | assumption: V02 §4 M1 bottle-based bulk lot. |
| `sup_beta_c17_cheap.C17-02.leadTimeDays` | `5` | assumption: V02 §4 ambient cheap route. |
| `sup_beta_c17_balanced.C17-02.unitCostVnd` | `22800` | assumption: V02 §4 balanced cost. |
| `sup_beta_c17_balanced.C17-02.moq` | `20` | assumption: V02 §4 M1 softener-size base lot. |
| `sup_beta_c17_balanced.C17-02.leadTimeDays` | `3` | assumption: V02 §4 ambient balanced route. |
| `sup_beta_c17_fast.C17-02.unitCostVnd` | `24000` | assumption: V02 §4 fast-source premium. |
| `sup_beta_c17_fast.C17-02.moq` | `10` | assumption: V02 §4 half floor-cleaner base lot. |
| `sup_beta_c17_fast.C17-02.leadTimeDays` | `2` | assumption: V02 §4 ambient fast route. |
| `sup_beta_c17_cheap.C17-03.unitCostVnd` | `28800` | assumption: V02 §4 slow bulk cost. |
| `sup_beta_c17_cheap.C17-03.moq` | `24` | assumption: V02 §4 narrower task-specific bulk lot. |
| `sup_beta_c17_cheap.C17-03.leadTimeDays` | `5` | assumption: V02 §4 ambient cheap route. |
| `sup_beta_c17_balanced.C17-03.unitCostVnd` | `30400` | assumption: V02 §4 balanced cost. |
| `sup_beta_c17_balanced.C17-03.moq` | `12` | assumption: V02 §4 narrower task-specific base lot. |
| `sup_beta_c17_balanced.C17-03.leadTimeDays` | `3` | assumption: V02 §4 ambient balanced route. |
| `sup_beta_c17_fast.C17-03.unitCostVnd` | `32000` | assumption: V02 §4 fast-source premium. |
| `sup_beta_c17_fast.C17-03.moq` | `6` | assumption: V02 §4 half kitchen-cleaner base lot. |
| `sup_beta_c17_fast.C17-03.leadTimeDays` | `2` | assumption: V02 §4 ambient fast route. |
| `sup_beta_c18_cheap.C18-01.unitCostVnd` | `552` | assumption: T262d, to measure; subtract 600 VND per sachet to repair coverage `central_market-C18` −363M / `industrial-C18` −90M without enlarging bottle margins. |
| `sup_beta_c18_cheap.C18-01.moq` | `200` | assumption: V02 §4 tiny-trial-sachet bulk lot. |
| `sup_beta_c18_cheap.C18-01.leadTimeDays` | `5` | assumption: V02 §4 ambient cheap route. |
| `sup_beta_c18_balanced.C18-01.unitCostVnd` | `616` | assumption: T262d, to measure; subtract the same 600 VND per sachet, motivated by coverage `central_market-C18` −363M / `industrial-C18` −90M profit. |
| `sup_beta_c18_balanced.C18-01.moq` | `100` | assumption: V02 §4 M1 noodle-packet scale base lot. |
| `sup_beta_c18_balanced.C18-01.leadTimeDays` | `3` | assumption: V02 §4 ambient balanced route. |
| `sup_beta_c18_fast.C18-01.unitCostVnd` | `680` | assumption: T262d, to measure; subtract the same 600 VND per sachet, motivated by coverage `central_market-C18` −363M / `industrial-C18` −90M profit. |
| `sup_beta_c18_fast.C18-01.moq` | `50` | assumption: V02 §4 half sachet base lot. |
| `sup_beta_c18_fast.C18-01.leadTimeDays` | `2` | assumption: V02 §4 ambient fast route. |
| `sup_beta_c18_cheap.C18-02.unitCostVnd` | `80640` | assumption: V02 §4 slow bulk cost. |
| `sup_beta_c18_cheap.C18-02.moq` | `24` | assumption: V02 §4 expensive personal-care bottle bulk lot. |
| `sup_beta_c18_cheap.C18-02.leadTimeDays` | `5` | assumption: V02 §4 ambient cheap route. |
| `sup_beta_c18_balanced.C18-02.unitCostVnd` | `85120` | assumption: V02 §4 balanced cost. |
| `sup_beta_c18_balanced.C18-02.moq` | `12` | assumption: V02 §4 expensive bottle base lot below laundry. |
| `sup_beta_c18_balanced.C18-02.leadTimeDays` | `3` | assumption: V02 §4 ambient balanced route. |
| `sup_beta_c18_fast.C18-02.unitCostVnd` | `89600` | assumption: V02 §4 fast-source premium. |
| `sup_beta_c18_fast.C18-02.moq` | `6` | assumption: V02 §4 half shampoo-bottle base lot. |
| `sup_beta_c18_fast.C18-02.leadTimeDays` | `2` | assumption: V02 §4 ambient fast route. |
| `sup_beta_c18_cheap.C18-03.unitCostVnd` | `60480` | assumption: V02 §4 slow bulk cost. |
| `sup_beta_c18_cheap.C18-03.moq` | `24` | assumption: V02 §4 same personal-care bottle bulk lot. |
| `sup_beta_c18_cheap.C18-03.leadTimeDays` | `5` | assumption: V02 §4 ambient cheap route. |
| `sup_beta_c18_balanced.C18-03.unitCostVnd` | `63840` | assumption: V02 §4 balanced cost. |
| `sup_beta_c18_balanced.C18-03.moq` | `12` | assumption: V02 §4 same personal-care bottle base lot. |
| `sup_beta_c18_balanced.C18-03.leadTimeDays` | `3` | assumption: V02 §4 ambient balanced route. |
| `sup_beta_c18_fast.C18-03.unitCostVnd` | `67200` | assumption: V02 §4 fast-source premium. |
| `sup_beta_c18_fast.C18-03.moq` | `6` | assumption: V02 §4 half body-wash base lot. |
| `sup_beta_c18_fast.C18-03.leadTimeDays` | `2` | assumption: V02 §4 ambient fast route. |
| `sup_beta_c19_cheap.C19-01.unitCostVnd` | `79200` | assumption: T262d, to measure; 55% of wholesale supports coverage `new_urban-C19` 60M with 363 stock-out days; halved category frequency separately restrains `residential-C19` 2127M. |
| `sup_beta_c19_cheap.C19-01.moq` | `12` | assumption: V02 §4 bulky correct-size diaper bulk lot. |
| `sup_beta_c19_cheap.C19-01.leadTimeDays` | `5` | assumption: V02 §4 ambient cheap route. |
| `sup_beta_c19_balanced.C19-01.unitCostVnd` | `84960` | assumption: T262d, to measure; 59% of wholesale, motivated by coverage `new_urban-C19` 60M; paired with lower frequency for `residential-C19` 2127M. |
| `sup_beta_c19_balanced.C19-01.moq` | `6` | assumption: V02 §4 small bulky-diaper base lot. |
| `sup_beta_c19_balanced.C19-01.leadTimeDays` | `3` | assumption: V02 §4 ambient balanced route. |
| `sup_beta_c19_fast.C19-01.unitCostVnd` | `90720` | assumption: T262d, to measure; 63% of wholesale, motivated by coverage `new_urban-C19` 60M; paired with lower frequency for `residential-C19` 2127M. |
| `sup_beta_c19_fast.C19-01.moq` | `3` | assumption: V02 §4 half small-diaper base lot. |
| `sup_beta_c19_fast.C19-01.leadTimeDays` | `2` | assumption: V02 §4 ambient fast route. |
| `sup_beta_c19_cheap.C19-02.unitCostVnd` | `178200` | assumption: T262d, to measure; 55% of wholesale, motivated by coverage `new_urban-C19` 60M; paired with lower frequency for `residential-C19` 2127M. |
| `sup_beta_c19_cheap.C19-02.moq` | `8` | assumption: V02 §4 dearer bulkier diaper bulk lot. |
| `sup_beta_c19_cheap.C19-02.leadTimeDays` | `5` | assumption: V02 §4 ambient cheap route. |
| `sup_beta_c19_balanced.C19-02.unitCostVnd` | `191160` | assumption: T262d, to measure; 59% of wholesale, motivated by coverage `new_urban-C19` 60M; paired with lower frequency for `residential-C19` 2127M. |
| `sup_beta_c19_balanced.C19-02.moq` | `4` | assumption: V02 §4 dearer bulkier diaper base lot. |
| `sup_beta_c19_balanced.C19-02.leadTimeDays` | `3` | assumption: V02 §4 ambient balanced route. |
| `sup_beta_c19_fast.C19-02.unitCostVnd` | `204120` | assumption: T262d, to measure; 63% of wholesale, motivated by coverage `new_urban-C19` 60M; paired with lower frequency for `residential-C19` 2127M. |
| `sup_beta_c19_fast.C19-02.moq` | `2` | assumption: V02 §4 half large-diaper base lot. |
| `sup_beta_c19_fast.C19-02.leadTimeDays` | `2` | assumption: V02 §4 ambient fast route. |
| `sup_beta_c19_cheap.C19-03.unitCostVnd` | `14850` | assumption: T262d, to measure; 55% of wholesale, motivated by coverage `new_urban-C19` 60M; paired with lower frequency for `residential-C19` 2127M. |
| `sup_beta_c19_cheap.C19-03.moq` | `48` | assumption: V02 §4 compact wipe-pack bulk case. |
| `sup_beta_c19_cheap.C19-03.leadTimeDays` | `5` | assumption: V02 §4 ambient cheap route. |
| `sup_beta_c19_balanced.C19-03.unitCostVnd` | `15930` | assumption: T262d, to measure; 59% of wholesale, motivated by coverage `new_urban-C19` 60M; paired with lower frequency for `residential-C19` 2127M. |
| `sup_beta_c19_balanced.C19-03.moq` | `24` | assumption: V02 §4 compact wipe base case near M1 yogurt. |
| `sup_beta_c19_balanced.C19-03.leadTimeDays` | `3` | assumption: V02 §4 ambient balanced route. |
| `sup_beta_c19_fast.C19-03.unitCostVnd` | `17010` | assumption: T262d, to measure; 63% of wholesale, motivated by coverage `new_urban-C19` 60M; paired with lower frequency for `residential-C19` 2127M. |
| `sup_beta_c19_fast.C19-03.moq` | `12` | assumption: V02 §4 half wipe base case. |
| `sup_beta_c19_fast.C19-03.leadTimeDays` | `2` | assumption: V02 §4 ambient fast route. |
| `sup_beta_c20_cheap.C20-01.unitCostVnd` | `32400` | assumption: V02 §4 slow bulk cost. |
| `sup_beta_c20_cheap.C20-01.moq` | `16` | assumption: V02 §4 bulky roll-pack bulk lot. |
| `sup_beta_c20_cheap.C20-01.leadTimeDays` | `5` | assumption: V02 §4 ambient cheap route. |
| `sup_beta_c20_balanced.C20-01.unitCostVnd` | `34200` | assumption: V02 §4 balanced cost. |
| `sup_beta_c20_balanced.C20-01.moq` | `8` | assumption: V02 §4 bulky paper base lot below M1 cartons. |
| `sup_beta_c20_balanced.C20-01.leadTimeDays` | `3` | assumption: V02 §4 ambient balanced route. |
| `sup_beta_c20_fast.C20-01.unitCostVnd` | `36000` | assumption: V02 §4 fast-source premium. |
| `sup_beta_c20_fast.C20-01.moq` | `4` | assumption: V02 §4 half toilet-paper base lot. |
| `sup_beta_c20_fast.C20-01.leadTimeDays` | `2` | assumption: V02 §4 ambient fast route. |
| `sup_beta_c20_cheap.C20-02.unitCostVnd` | `14400` | assumption: V02 §4 slow bulk cost. |
| `sup_beta_c20_cheap.C20-02.moq` | `24` | assumption: V02 §4 bulky tissue-box bulk lot. |
| `sup_beta_c20_cheap.C20-02.leadTimeDays` | `5` | assumption: V02 §4 ambient cheap route. |
| `sup_beta_c20_balanced.C20-02.unitCostVnd` | `15200` | assumption: V02 §4 balanced cost. |
| `sup_beta_c20_balanced.C20-02.moq` | `12` | assumption: V02 §4 bulky box base lot below compact M1 packs. |
| `sup_beta_c20_balanced.C20-02.leadTimeDays` | `3` | assumption: V02 §4 ambient balanced route. |
| `sup_beta_c20_fast.C20-02.unitCostVnd` | `16000` | assumption: V02 §4 fast-source premium. |
| `sup_beta_c20_fast.C20-02.moq` | `6` | assumption: V02 §4 half tissue-box base lot. |
| `sup_beta_c20_fast.C20-02.leadTimeDays` | `2` | assumption: V02 §4 ambient fast route. |
| `sup_beta_c20_cheap.C20-03.unitCostVnd` | `11520` | assumption: V02 §4 slow bulk cost. |
| `sup_beta_c20_cheap.C20-03.moq` | `24` | assumption: V02 §4 same bulky-paper bulk lot. |
| `sup_beta_c20_cheap.C20-03.leadTimeDays` | `5` | assumption: V02 §4 ambient cheap route. |
| `sup_beta_c20_balanced.C20-03.unitCostVnd` | `12160` | assumption: V02 §4 balanced cost. |
| `sup_beta_c20_balanced.C20-03.moq` | `12` | assumption: V02 §4 same bulky-paper base lot. |
| `sup_beta_c20_balanced.C20-03.leadTimeDays` | `3` | assumption: V02 §4 ambient balanced route. |
| `sup_beta_c20_fast.C20-03.unitCostVnd` | `12800` | assumption: V02 §4 fast-source premium. |
| `sup_beta_c20_fast.C20-03.moq` | `6` | assumption: V02 §4 half kitchen-paper base lot. |
| `sup_beta_c20_fast.C20-03.leadTimeDays` | `2` | assumption: V02 §4 ambient fast route. |

### Integration limits and owner requests

- V02 demand/eligibility/fit, price sensitivity, markup parameters, seasons, pantry and online rules are not category/SKU/supplier fields. T253 and the model/channel owners must carry them into the later Beta loader without duplicating demand or flattening unlike use groups. C12 gift/everyday seasons and freezer/child-size gates need the documented contract/model decisions.
- V02 C16 reference shelf prices intentionally differ from retail at the retained runtime markup. This catalogue preserves that seam; B01/B02 and balance acceptance remain coordinator/Modal work.
- Proposed Beta lot origin: age expiry from supplier origin at order creation through transit, never restart on receipt/resale. This game assumption leaves the cheap fresh-leaf route with one day on arrival. The existing engine instead creates expiry at receipt (`round.ts`: receipt day plus SKU expiry days), and the schema has no Beta lot-origin flag. Coordinator/engine owner must approve and gate the Beta convention before activation, preserving M1 replay. T251 records exact offers and changes no engine behavior.
- Supplier daily capacity, credit, reliability and fresh-quality decay are **to measure**. No values or behavior were invented. This is not a runnable or balance-approved content version.
- New export to wire: `betaIndustries11To20`. Coordinator/T253 combines its three arrays with T250 and region/market content; M1 stays untouched.

## Beta: Five playable regions: geometry, outlets, cohorts, rents, wages

T252 adds `packages/content/src/beta-regions.ts`, exporting **`betaRegionContent`** only. M1, its loader and its replay data are unchanged. This is a content fragment, **not** a loadable Beta scenario. `cohorts` contains only the contract's `id`, `regionId`, `clusterId`, `count` fields; T253 must add the complete 20-industry envelopes, demand, sensitivity and wallet matrix before `ContentSchema.parse`. Do not fill missing economics with zeros or treat the schema-integration test's four-category budgets as Beta data.

Authority: `docs/content-beta/decisions.md` U01/U03/U07 overrides the older unresolved map draft: all five named regions are now open, with twelve opening outlets per company and eight companies. Geometry follows `docs/design/screens/14-setup-beta.html`; its illustrative population/rent/outlet labels are not binding calibration. Names and group archetypes come from `docs/content-beta/map.md` and M1. New public profiles are qualitative **game assumptions**, not measured rankings or forecasts; M1's two profiles remain unchanged. Central market is MID, new urban HIGH, suburban LOW; warehouse labels identify depots and imply no new capacity. Delivery notes are flavor, not route costs or enforced access restrictions.

**Scaling rule (game assumption):** active M1 catchments × `(12 / 6) × (8 / 4) = 4`. Double the physical outlet count by cloning each M1 outlet once, preserving each outlet's shelf/credit/term and each household's identity mix. Outlets are shared by companies (`sim-core/src/setup.ts`), not allocated exclusively: twelve physical outlets per region allow all eight companies to start there; ninety-six physical outlets are not required. Catchments grow for both coverage and competition; per-company depot rent and the legacy wage baseline grow only with coverage (×2), not the total number of competitors. No profitability/capacity balance claim follows from this rule.

Every numeric field is covered below, with wildcard paths applying the stated value/formula to every matching row. Coordinates are abstract map units, not metres; no route-distance matrix is asserted. Money is integer VND/week unless stated otherwise. Every inferred or rounded value is explicitly a **Game assumption**. Research references mean the supplied `docs/content-beta/research-anchors.md` (access date 2026-12-01), not newly verified market evidence.

### Map and regional facts

| Field | Value | Authority / reason |
|---|---|---|
| `map.version` | 1 | Source: GDD §15 map identity; preserve the existing geometry version. |
| `map.width` | 1000 | Source: screen 14 SVG viewBox; retain M1 coordinates. |
| `map.height` | 700 | Source: screen 14 SVG viewBox; retain M1 coordinates. |
| `startingOutletCount` | 12 | Source: decisions U03 and GDD §15 starting_outlets. |
| `regions.*.outletCount` | 12 | Game assumption: one shared opening network per region, no exclusive company allocation; 60 physical outlets total. |
| `regions.industrial.households` | 18400 | Game assumption: current M1 4600 ×4, preserving its active catchment composition rather than mixing historical whole-district figures. |
| `regions.residential.households` | 20000 | Game assumption: current M1 5000 ×4; screen 14's 21600 is illustrative, not a replacement for U01's M1 baseline. |
| `regions.central_market.households` | 15200 | Game assumption: adopt screen 14's illustrative catchment, smaller and denser than residential; not population research. |
| `regions.new_urban.households` | 24800 | Game assumption: adopt screen 14's illustrative apartment-heavy catchment, largest household pool. |
| `regions.suburban.households` | 12300 | Game assumption: adopt screen 14's illustrative sparse catchment, smallest pool. |
| `regions.industrial.weeklyRentVnd` | 2100000 | Game assumption: current M1 1050000 ×2 for coverage; research §5 industrial warehouse 8–15M/month ÷4.3 ≈1.86–3.49M/week is a rough plausibility anchor, not a fitted lease. |
| `regions.residential.weeklyRentVnd` | 1750000 | Game assumption: current M1 875000 ×2; research §5 residential listings 4.5–12M/month ÷4.3 ≈1.05–2.79M/week bracket a shared local depot. |
| `regions.central_market.weeklyRentVnd` | 800000 | Game assumption: T262d, to measure; 5800000 → 800000 gives a 260M/year fixed-cost reduction, motivated by coverage `central_market-C03` −264M / `central_market-C18` −363M and C02/C05 297M/156M. Balance lever, not a newly researched central lease; supersedes the research §5 listing proxy. |
| `regions.new_urban.weeklyRentVnd` | 4400000 | Game assumption: T262d, to measure; 2800000 → 4400000 adds 83.2M/year fixed cost, motivated by coverage `new_urban-C04` 3045M / `new_urban-C09` 2731M / `new_urban-C14` 3206M. Balance lever, not a sourced new-apartment lease; supersedes the research §5 listing proxy. |
| `regions.suburban.weeklyRentVnd` | 350000 | Game assumption: T262d, to measure; 1050000 → 350000 reduces fixed cost by 36.4M/year, motivated by coverage `suburban-C01` −50M / `suburban-C11` 216M / `suburban-C17` 180M. Balance lever, not a researched peripheral lease; supersedes the research §5 listing proxy. |
| `regions.industrial.baseWeeklyWageVndByRole.sales` | 2000000 | Game assumption: M1 1000000 ×2; 8.6M/month near research §6 entry FMCG 8–12M. |
| `regions.industrial.baseWeeklyWageVndByRole.warehouse` | 1600000 | Game assumption: M1 800000 ×2; 6.88M/month is deliberately below research's skilled keeper 10–12M proxy, representing entry handling labor, not sourced pay. |
| `regions.industrial.baseWeeklyWageVndByRole.admin` | 1800000 | Game assumption: M1 900000 ×2; 7.74M/month near research §6 rural average 7.9M proxy; admin-specific pay is not sourced. |
| `regions.residential.baseWeeklyWageVndByRole.sales` | 2000000 | Game assumption: same scaled M1 baseline as industrial; research §6 provides no industrial/residential wage gap. |
| `regions.residential.baseWeeklyWageVndByRole.warehouse` | 1600000 | Game assumption: same scaled entry-handler baseline as industrial, not a skilled-keeper salary estimate. |
| `regions.residential.baseWeeklyWageVndByRole.admin` | 1800000 | Game assumption: same scaled M1 baseline; no invented empirical zone differential. |
| `regions.central_market.baseWeeklyWageVndByRole.sales` | 2600000 | Game assumption: 11.18M/month within research §6 FMCG 9–12M, with central-zone premium for gameplay. |
| `regions.central_market.baseWeeklyWageVndByRole.warehouse` | 2500000 | Game assumption: 10.75M/month within research §6 skilled keeper 10–12M proxy, central access complexity. |
| `regions.central_market.baseWeeklyWageVndByRole.admin` | 2400000 | Game assumption: 10.32M/month near research §6 urban average 10.6M; role-specific pay not sourced. |
| `regions.new_urban.baseWeeklyWageVndByRole.sales` | 2500000 | Game assumption: 10.75M/month within research §6 FMCG 9–12M, slightly below central-zone gameplay premium. |
| `regions.new_urban.baseWeeklyWageVndByRole.warehouse` | 2400000 | Game assumption: 10.32M/month within research §6 skilled keeper proxy, modern-depot labor. |
| `regions.new_urban.baseWeeklyWageVndByRole.admin` | 2300000 | Game assumption: 9.89M/month near research §6 national/urban 9–10.6M proxy; no sourced regional admin schedule. |
| `regions.suburban.baseWeeklyWageVndByRole.sales` | 2000000 | Game assumption: 8.6M/month near research §6 entry FMCG 8–12M; cheaper peripheral labor market. |
| `regions.suburban.baseWeeklyWageVndByRole.warehouse` | 1800000 | Game assumption: 7.74M/month near research §6 rural 7.9M proxy; above legacy entry-handling baseline for longer routes. |
| `regions.suburban.baseWeeklyWageVndByRole.admin` | 1800000 | Game assumption: 7.74M/month near the same rural average; no empirical role split asserted. |
| `regions.industrial.publicProfile.customerGroups.0.shareBps` | 5435 | Game assumption: retain M1 rounded factory-gate share (10000 / 18400 households). |
| `regions.industrial.publicProfile.customerGroups.1.shareBps` | 4565 | Game assumption: retain M1 complementary dormitory share. |
| `regions.residential.publicProfile.customerGroups.*.shareBps` | 5000 | Game assumption: retain M1's equal two-group split. |
| `regions.central_market.publicProfile.customerGroups.0.shareBps` | 6000 | Game assumption: retain map draft/screen 14 market-shopper archetype share; households are modeled catchment equivalents, not additional visitors. |
| `regions.central_market.publicProfile.customerGroups.1.shareBps` | 2500 | Game assumption: retain central-household archetype share. |
| `regions.central_market.publicProfile.customerGroups.2.shareBps` | 1500 | Game assumption: retain small-trader archetype share. |
| `regions.new_urban.publicProfile.customerGroups.0.shareBps` | 6000 | Game assumption: retain young-family archetype share. |
| `regions.new_urban.publicProfile.customerGroups.1.shareBps` | 3000 | Game assumption: retain apartment-resident archetype share; disjoint household groups, not overlapping families. |
| `regions.new_urban.publicProfile.customerGroups.2.shareBps` | 1000 | Game assumption: retain service-shop archetype share as household equivalents. |
| `regions.suburban.publicProfile.customerGroups.0.shareBps` | 7000 | Game assumption: retain suburban-household archetype share. |
| `regions.suburban.publicProfile.customerGroups.1.shareBps` | 2000 | Game assumption: retain farming-household archetype share. |
| `regions.suburban.publicProfile.customerGroups.2.shareBps` | 1000 | Game assumption: retain roadside-shop archetype share as household equivalents. |
| `regions.industrial.publicProfile.traits.shiftBuying` | 85 | Game assumption: retain M1 high shift-time rank. |
| `regions.industrial.publicProfile.traits.priceSensitivity` | 55 | Game assumption: retain M1 display rank, not hidden utility coefficient. |
| `regions.industrial.publicProfile.traits.outletDensity` | 50 | Game assumption: retain M1 relative display rank, not outlets/km². |
| `regions.industrial.publicProfile.traits.localSupply` | 35 | Game assumption: retain M1 display rank; T253 must calibrate supply independently. |
| `regions.residential.publicProfile.traits.shiftBuying` | 20 | Game assumption: retain M1 low shift-time rank. |
| `regions.residential.publicProfile.traits.priceSensitivity` | 55 | Game assumption: retain M1 display rank. |
| `regions.residential.publicProfile.traits.outletDensity` | 50 | Game assumption: retain M1 display rank, no new density measurement. |
| `regions.residential.publicProfile.traits.localSupply` | 30 | Game assumption: retain M1 display rank. |
| `regions.central_market.publicProfile.traits.shiftBuying` | 88 | Game assumption: screen 14 daily-buying score used as a market-session timing proxy in this existing trait; not factory shifts. |
| `regions.central_market.publicProfile.traits.priceSensitivity` | 75 | Game assumption: screen 14 high bargaining/price-awareness rank. |
| `regions.central_market.publicProfile.traits.outletDensity` | 95 | Game assumption: screen 14 compact central-market rank despite equal physical outlet counts. |
| `regions.central_market.publicProfile.traits.localSupply` | 78 | Game assumption: screen 14 strong local-market competition rank, not measured supply share. |
| `regions.new_urban.publicProfile.traits.shiftBuying` | 60 | Game assumption: screen 14 daily-buying score used as a recurring apartment-delivery timing proxy. |
| `regions.new_urban.publicProfile.traits.priceSensitivity` | 35 | Game assumption: screen 14 convenience-oriented family rank. |
| `regions.new_urban.publicProfile.traits.outletDensity` | 50 | Game assumption: screen 14 mid-density rank. |
| `regions.new_urban.publicProfile.traits.localSupply` | 25 | Game assumption: screen 14 lower local-alternative rank. |
| `regions.suburban.publicProfile.traits.shiftBuying` | 40 | Game assumption: moderate market-day timing proxy, not industrial shift work; no measured score supplied. |
| `regions.suburban.publicProfile.traits.priceSensitivity` | 85 | Game assumption: strong price awareness for the low-purchasing-power archetype. |
| `regions.suburban.publicProfile.traits.outletDensity` | 35 | Game assumption: spread-out catchment, same outlet count over a larger map footprint. |
| `regions.suburban.publicProfile.traits.localSupply` | 90 | Game assumption: strong farm/local-market alternatives, not measured share. |

### Cluster anchors and outlet geometry

| Field | Value | Authority / reason |
|---|---|---|
| `clusters.ind_factory_gate.position.x` | 625 | Source: screen 14 Nhà Máy pin; preserve M1 neighborhood. |
| `clusters.ind_factory_gate.position.y` | 158 | Source: screen 14 Nhà Máy pin. |
| `clusters.ind_worker_dorm.position.x` | 735 | Source: screen 14 Ký Túc Xá pin. |
| `clusters.ind_worker_dorm.position.y` | 132 | Source: screen 14 Ký Túc Xá pin. |
| `clusters.res_market_square.position.x` | 185 | Game assumption: M1 middle outlet anchor; retain original Chợ Dân Sinh rather than renaming/moving it to screen 14's illustrative Chợ Sáng. |
| `clusters.res_market_square.position.y` | 220 | Game assumption: M1 middle outlet anchor, inside screen 14 residential polygon. |
| `clusters.res_central_avenue.position.x` | 285 | Game assumption: M1 middle outlet anchor, preserve Phố Trung Tâm. |
| `clusters.res_central_avenue.position.y` | 185 | Game assumption: M1 middle outlet anchor, inside screen 14 residential polygon. |
| `clusters.ct_market_gate.position.x` | 560 | Source: screen 14 Cổng Chợ pin. |
| `clusters.ct_market_gate.position.y` | 365 | Source: screen 14 Cổng Chợ pin. |
| `clusters.ct_old_street.position.x` | 640 | Source: screen 14 Phố Cổ pin. |
| `clusters.ct_old_street.position.y` | 355 | Source: screen 14 Phố Cổ pin. |
| `clusters.urban_apartments.position.x` | 800 | Source: screen 14 Chung Cư A pin. |
| `clusters.urban_apartments.position.y` | 395 | Source: screen 14 Chung Cư A pin. |
| `clusters.urban_services.position.x` | 892 | Source: screen 14 Phố Dịch Vụ pin. |
| `clusters.urban_services.position.y` | 392 | Source: screen 14 Phố Dịch Vụ pin. |
| `clusters.sub_junction.position.x` | 430 | Source: screen 14 Ngã Ba pin. |
| `clusters.sub_junction.position.y` | 535 | Source: screen 14 Ngã Ba pin. |
| `clusters.sub_country_market.position.x` | 600 | Source: screen 14 Chợ Quê pin. |
| `clusters.sub_country_market.position.y` | 540 | Source: screen 14 Chợ Quê pin. |
| `clusters.sub_bus_stop.position.x` | 760 | Source: screen 14 Trạm Xe pin. |
| `clusters.sub_bus_stop.position.y` | 525 | Source: screen 14 Trạm Xe pin. |
| `clusters.sub_highway.position.x` | 870 | Source: screen 14 Trục Quốc Lộ pin. |
| `clusters.sub_highway.position.y` | 548 | Source: screen 14 Trục Quốc Lộ pin. |
| `outlets.*.position.x` | Legacy outlets: unchanged M1 x; new clusters: cluster.x + ((index % 3) − 1) ×10, zero-based index | Game assumption: three columns at −10/0/+10 map units; distinct shops around each anchor, verified against actual screen polygons rather than rectangular bounds. |
| `outlets.*.position.y` | Legacy original y unchanged, clone y = original y +20; new clusters: cluster.y + floor(index / 3) ×10 | Game assumption: two rows for six-outlet clusters, one row for three-outlet suburban clusters; offsets are display spacing, not travel times. |

Two original clusters per industrial/residential region each get six outlets (three originals plus three clones). New central/urban clusters each get six; the four suburban clusters each get three. Original IDs survive, cloned IDs append `_beta`, new outlet IDs append `_01` through `_06` (or `_03`). Original M1 primary storage survives; new outlets use primary `ambient` with authoritative multi-handling flags. No real company or vendor is named in the fragment's public strings.

### Shelf capacity, credit, term and storage flags

| Field | Value | Authority / reason |
|---|---|---|
| `outlets.*.shelfCapacityPacks` | M1 originals/clones: 9600/8000/6400/12000 as on their source outlet; new central/urban: 12000; suburban: 8000 | Game assumption: preserve each legacy outlet's T57 throughput; use M1's large avenue shelf for central/urban and ordinary shelf for peripheral shops. Packs, not household demand units. |
| `outlets.*.creditLimitVnd` | M1 originals/clones: 240000000/192000000/160000000/128000000/320000000 as on source outlet; new central/urban: 320000000; suburban: 160000000 | Game assumption: preserve T57 revolving-credit headroom per outlet; large urban versus ordinary peripheral proxy, not company starting cash or a public credit offer. |
| `outlets.*.receivableDays` | 7 | Source: GDD §15 GT range 7–14 days; retain M1's lower-bound term rather than adding a cash-cycle variable. |

Storage flags are **game assumptions**, not researched refrigerator penetration. All sixty outlets have `ambient=true` and `fresh=true` (fresh display/rapid turnover is distinct from chilled storage). Original industrial/residential `chilled` outlets and their clones support chilled; only residential chilled clones also support frozen. Industrial frozen remains absent. New central/urban outlets with index <5 support chilled (ten per region); central index <3 supports frozen (six), urban index <4 supports frozen (eight). Suburban chilled/frozen are both false: preserve the mockup's explicit unsupported C06/C14 behavior, rather than interpreting its decorative cold bar as eligibility. Counts in ambient/chilled/frozen/fresh order: industrial 12/4/0/12, residential 12/4/2/12, central 12/10/6/12, urban 12/10/8/12, suburban 12/0/0/12. Each primary storage flag is true. No cabinet-purchase path is introduced (decisions setup ruling). These flags establish eligible destinations, not proof that starting frozen/chilled networks or cold-chain capacity are balanced.

### Cohort identities and counts (hidden from public content)

| Field | Value | Authority / reason |
|---|---|---|
| `cohorts.cohort_ind_gate.count` | 10000 | Game assumption: M1 2500 ×4, same industrial factory catchment and ID. |
| `cohorts.cohort_ind_dorm.count` | 8400 | Game assumption: M1 2100 ×4, same dormitory catchment and ID; industrial total 18400. |
| `cohorts.cohort_res_market.count` | 10000 | Game assumption: M1 2500 ×4, same residential market catchment and ID. |
| `cohorts.cohort_res_avenue.count` | 10000 | Game assumption: M1 2500 ×4, same avenue catchment and ID; residential total 20000. |
| `cohorts.cohort_ct_shoppers.count` | 9120 | Game assumption: 15200 ×60%, assigned to Cổng Chợ; catchment equivalents, no double-counted tourists. |
| `cohorts.cohort_ct_households.count` | 3800 | Game assumption: 15200 ×25%, assigned to Phố Cổ. |
| `cohorts.cohort_ct_traders.count` | 2280 | Game assumption: 15200 ×15%, assigned to Cổng Chợ; central total 15200. |
| `cohorts.cohort_urban_families.count` | 14880 | Game assumption: 24800 ×60%, assigned to Chung Cư A. |
| `cohorts.cohort_urban_residents.count` | 7440 | Game assumption: 24800 ×30%, disjoint resident catchment in Chung Cư A. |
| `cohorts.cohort_urban_services.count` | 2480 | Game assumption: 24800 ×10%, assigned to Phố Dịch Vụ; urban total 24800. |
| `cohorts.cohort_sub_junction.count` | 4305 | Game assumption: half of 12300 ×70% suburban households, assigned to Ngã Ba. |
| `cohorts.cohort_sub_bus_stop.count` | 4305 | Game assumption: other half of the same suburban-household group, assigned to Trạm Xe; split avoids an empty catchment. |
| `cohorts.cohort_sub_farmers.count` | 2460 | Game assumption: 12300 ×20%, assigned to Chợ Quê. |
| `cohorts.cohort_sub_roadside.count` | 1230 | Game assumption: 12300 ×10%, assigned to Trục Quốc Lộ; suburban total 12300. |

**Limits / owner handoff:** these are uncalibrated seeds, not a measured eight-company economy. T253 must complete economics, finite local supply and seasons, retaining M1 per-household values where applicable before tuning the expanded industry matrix. Cold-network selection, demand/throughput, wages/rents and common-sector competition need coordinator-run Modal balance experiments. Logistics by route and retail-site rows remain **to measure** and belong to other tasks; this fragment adds no fake distances, sites, capacities or route-cost schema. Site owners must reference these cluster/region IDs and in-polygon coordinates. Coordinator wires the single new `betaRegionContent` export; no package version, public projection, loader or contract export is changed here.

## Beta: Industries C01–C10 goods, suppliers and categories

T250 adds standalone Beta data and its focused test. Sources: [V01](content-beta/values-C01-C10.md), [industries](content-beta/industries.md), [decisions](content-beta/decisions.md) U02/U04/U05/U07, GDD §§4.6/15 and M1 conventions above. **All economics are proposed game assumptions, not observed Vietnamese market statistics or accepted balance calibration.** V01 anchor confidence/limitations and its weakest-value register still apply. Legacy data, exports, versions, golden arrays and saves are unchanged.

### Assembly and unresolved representation

- Export requested: `betaIndustries01To10`. Its categories, skus, suppliers and seasons use existing schemas. `marketCategoryOverrides` picks existing categoryId/outletMarkupBps fields: merge into complete market rows, never substitute for required no-buy/supplier-beta inputs. `cohortOverrides` picks regionId/priceSensitivityByCategoryBps: merge into each regional cohort's category map, not supplier beta. Neither override key is a new ContentSchema field. This is not a complete playable Content; do not spread the whole object into ContentSchema.
- Catalogue: C01–C10, three goods per category, stable category-nn SKU IDs per U02; no extra M1 noodle carton. Generic Vietnamese goods names and supplier labels `Nguồn hàng mô phỏng <category name> — Tiết kiệm/Cân bằng/Giao nhanh` are fictional game labels, not procurement partners. Supplier IDs use `sup_<category>_<economy|balanced|fast>`. No real brand/vendor is copied from research.
- Storage: C06 chilled; others ambient (V01 §3; GDD §15). C06 suppliers require chilled-capable transport/storage throughout lead time, which SupplierSchema cannot encode. Finite capacity, credit and reliability remain **to measure** by the supply owner; absence is not infinite supply or perfect reliability.
- Comparison units/groups follow V01 §3. Category units: C01 500 ml; C02/C05 20 ml; C03/C09 `theo nhóm so sánh` because use units differ; C04 2 g cup; C06 snack portion; C07 meal; C08 100 g dry rice; C10 100 ml. Footprints are abstract, not measured freight. Sweet/black coffee, everyday/gift tea, cow/nut milk, yogurt/fermented drink, white/brown rice and each sauce/granule use remain separate. Fictional brand IDs `beta_<category>`, mixWeight 1 and qualityBps 10000 are neutral game assumptions needed to encode choice groups, not frequencies or measured brand preferences. No cross-group substitutions are supplied.
- B01: markup on wholesale, half-up shelves to 100 VND; references align with V01, not M1's old shelves. B02: retain V01 regional beta8/9/10 category overrides. Both remain coordinator-review proposals, not accepted balance findings.
- Seasons: H for C01/C02; N for C03; P for C05/C07/C08/C09/C10; Y for C06. Run-up excludes coffee/yogurt; heat includes only water/refreshments/yogurt; post-Tết excludes C04. Shared budget explicitly scopes these ten categories, not future C11–C20. Do not stack another copy of M1 seasons. Neutral unlisted weeks have no row; demand and budget are distinct effects.
- **Known limit (F11 coordinator exception): use-group seasons.** SeasonSchema supports only category/region scopes, and the market seam has no calendar week of year. C04-01/C04-02 need T: 11000 / 9000 at weeks 47→3 / 4–6; C04-03 needs G: 13000 / 7000 in those windows; other weeks are neutral 10000. These exact V01 §7 game assumptions stay here, not flattened into category-wide tea effects. C04 currently has neutral demand seasons and its existing budget seasons. Beta remains playable; the omission is not a claim of complete seasonal fidelity. Complete this after coordinator-approved group scope and calendar-week plumbing; absolute match day must not stand in for week of year.
- V01 §§5–6 fit vectors, envelopes, fractional purchase opportunities and online eligibility remain inputs for T253/channel/model owners. Preserve use groups and aggregate exact expectations before integer allocation; never round per household or assign fractions to mixWeight. No households, wallets, opening inventory, online reach, freight or supplier-beta/no-buy values are fabricated. C04 online is disabled by U05; rare-gift affordability remains unresolved.

- **T262a historical record (coordinator ruling 2026-12-04), superseded by T262d: C10 procurement spread — game assumption, to measure.** The figures and measurements in this paragraph describe the T262a state, not current costs or opening assets; T262d below replaces its 94% proposal after coverage found four losing oil seats. [R18 §4](reviews/r18-c10-outlier.md#4-smallest-content-only-candidate-and-confirmation) found the tested 90%-of-wholesale cost arm still put the oil pair first/second at 816.543M / 1,019.689M annual profit in one stationary seed; its 94% proposal was a sensitivity calculation, not a simulation. Apply balanced cost = 94% of reference wholesale: C10-01/02/03 **18,800 / 47,000 / 89,300 VND** (formerly 15,000 / 37,500 / 71,250). Existing economy/balanced/fast factors **0.96 / 1 / 1.04** give economy **18,048 / 45,120 / 85,728** and fast **19,552 / 48,880 / 92,872 VND**; all are exact whole VND, so no rounding adjustment is needed. Lead times, MOQs, reference wholesale/shelf prices and demand stay unchanged. The [research anchor](content-beta/research-anchors.md#2-wholesale--trade-margin) is only a **low-confidence generic FMCG distributor 5–15% gross-spread estimate**, not an oil acquisition quote: economy/balanced reference spreads **9.76% / 6%** fall inside it, fast **2.24%** is an intentionally expensive service option below it. GDD §4.13's **15–25% player-company margin aim remains in tension**, not satisfied by this procurement assumption; discount/rescue economics, weak-region and seasonal viability remain **to measure** by the coordinator. The unchanged equal-value assembler derives C10 opening quantities **223 / 223 / 89 → 178 / 178 / 71 packs** at the new economy costs: **17,330,592 VND**, below the unchanged **17,401,263-VND** target by **70,671 VND**, within the existing one-pack-per-SKU remainder bound (**148,896 VND**). Quantities are derived, not stored; no assembler edit or extra opening asset is needed. This is not balance acceptance; content versioning, golden regeneration and the paired Modal confirmation remain coordinator-owned.

### Numeric provenance (one row per source number; exact supplier derivations below)

Paths key array entries by id, skuId, categoryId or regionId; effects use their zero-based index. Wildcards apply to all matching rows unless an explicit regional exception overrides them. Economy/fast numbers derive from the individually documented balanced numbers using the exact rules/constants below; the focused test checks provenance for all 552 exported numeric fields. Money is integer VND per sale pack; MOQ is integer sale packs; life/lead times are days. Weeks are inclusive weeks of year; 47→3 wraps annually. Each exact number below has a V01 reason or an explicit neutral representation assumption. Research anchors inform choices, not wholesale quotes.

| Numeric path | Value | Source / reason |
|---|---|---|
| `skus.*.choice.mixWeight` | 1 | game assumption: neutral within-brand format weight; not V01 opportunity frequency. |
| `skus.*.choice.qualityBps` | 10000 | game assumption: neutral quality; no quality premium supplied by V01. |
| `skus.C01-01.pack.standardUnits` | 1 | game assumption: V01 §3 retains one M1 500 ml unit. |
| `skus.C01-01.pack.capacityUnits` | 1 | game assumption: V01 §3 retains M1 minimum footprint. |
| `skus.C01-01.expiryDays` | 365 | game assumption: V01 §3 retains M1 water life, not a verified label. |
| `skus.C01-01.wholesalePriceVnd` | 4000 | game assumption: V01 §4 retains M1 wholesale. |
| `skus.C01-01.shelfPriceVnd` | 4600 | game assumption: V01 §4 wholesale ×1.15 near case-derived water anchor. |
| `skus.C01-02.pack.standardUnits` | 3 | game assumption: V01 §3 converts 1.5 L to 500 ml units. |
| `skus.C01-02.pack.capacityUnits` | 2 | game assumption: V01 §3 retains M1 large-water footprint. |
| `skus.C01-02.expiryDays` | 365 | game assumption: V01 §3 retains M1 ambient water life. |
| `skus.C01-02.wholesalePriceVnd` | 8000 | game assumption: V01 §4 retains M1 large-water wholesale. |
| `skus.C01-02.shelfPriceVnd` | 9200 | game assumption: V01 §4 wholesale ×1.15 inside case-derived anchor band. |
| `skus.C01-03.pack.standardUnits` | 6 | game assumption: V01 §3 retains M1 six-bottle conversion. |
| `skus.C01-03.pack.capacityUnits` | 4 | game assumption: V01 §3 retains M1 six-pack footprint. |
| `skus.C01-03.expiryDays` | 365 | game assumption: V01 §3 bundling does not extend M1 water life. |
| `skus.C01-03.wholesalePriceVnd` | 22000 | game assumption: V01 §4 retains M1 multipack discount. |
| `skus.C01-03.shelfPriceVnd` | 25300 | game assumption: V01 §4 wholesale ×1.15, discounted against six singles. |
| `skus.C02-01.pack.standardUnits` | 25 | game assumption: V01 §3 500 ml divided by 20 ml comparison quantum. |
| `skus.C02-01.pack.capacityUnits` | 1 | game assumption: V01 §3 copies M1 small-bottle footprint. |
| `skus.C02-01.expiryDays` | 180 | game assumption: V01 §3 sealed drink uses M1 noodle horizon, not a label. |
| `skus.C02-01.wholesalePriceVnd` | 8000 | game assumption: V01 §4 twice M1 small-water wholesale for flavored drink. |
| `skus.C02-01.shelfPriceVnd` | 9600 | game assumption: V01 §4 wholesale ×1.20 near soda anchor, no tea quote. |
| `skus.C02-02.pack.standardUnits` | 16 | game assumption: V01 §3 anchored 320 ml can divided by 20 ml. |
| `skus.C02-02.pack.capacityUnits` | 1 | game assumption: V01 §3 M1 minimum footprint for smaller can. |
| `skus.C02-02.expiryDays` | 180 | game assumption: V01 §3 same sealed-drink horizon as bottled tea. |
| `skus.C02-02.wholesalePriceVnd` | 8000 | game assumption: V01 §4 same flavored-refreshment wholesale as tea. |
| `skus.C02-02.shelfPriceVnd` | 9600 | game assumption: V01 §4 wholesale ×1.20 near case-derived soda anchor. |
| `skus.C02-03.pack.standardUnits` | 9 | game assumption: V01 §3 180 ml carton divided by 20 ml. |
| `skus.C02-03.pack.capacityUnits` | 1 | game assumption: V01 §3 M1 minimum small-carton footprint. |
| `skus.C02-03.expiryDays` | 180 | game assumption: V01 §3 same sealed-drink horizon as tea/soda. |
| `skus.C02-03.wholesalePriceVnd` | 5000 | game assumption: V01 §4 1.25 × M1 small-water wholesale. |
| `skus.C02-03.shelfPriceVnd` | 6000 | game assumption: V01 §4 wholesale ×1.20 near small-milk pricing, not juice quote. |
| `skus.C03-01.pack.standardUnits` | 1 | game assumption: V01 §3 one preparation per anchored 16 g sachet. |
| `skus.C03-01.pack.capacityUnits` | 1 | game assumption: V01 §3 M1 minimum sachet footprint. |
| `skus.C03-01.expiryDays` | 365 | game assumption: V01 §3 sealed dry stock uses M1 water horizon. |
| `skus.C03-01.wholesalePriceVnd` | 2800 | game assumption: V01 §4 0.7 × M1 small-water wholesale for low-ticket sachet. |
| `skus.C03-01.shelfPriceVnd` | 3500 | game assumption: V01 §4 wholesale ×1.25 near instant-coffee sachet anchor. |
| `skus.C03-02.pack.standardUnits` | 20 | game assumption: V01 §3 200 g pouch divided by 10 g preparation. |
| `skus.C03-02.pack.capacityUnits` | 2 | game assumption: V01 §3 twice M1 minimum footprint for pouch. |
| `skus.C03-02.expiryDays` | 180 | game assumption: V01 §3 conservative M1 noodle horizon for ground aroma. |
| `skus.C03-02.wholesalePriceVnd` | 60000 | game assumption: V01 §4 15 × M1 small-water wholesale for multi-serving pouch. |
| `skus.C03-02.shelfPriceVnd` | 75000 | game assumption: V01 §4 wholesale ×1.25 near instant price per preparation, not ground quote. |
| `skus.C03-03.pack.standardUnits` | 1 | game assumption: V01 §3 one 10 g black-coffee preparation per filter bag. |
| `skus.C03-03.pack.capacityUnits` | 1 | game assumption: V01 §3 M1 minimum filter-bag footprint. |
| `skus.C03-03.expiryDays` | 180 | game assumption: V01 §3 same aroma-sensitive life as ground pouch. |
| `skus.C03-03.wholesalePriceVnd` | 8000 | game assumption: V01 §4 twice M1 small-water wholesale for convenience bag. |
| `skus.C03-03.shelfPriceVnd` | 10000 | game assumption: V01 §4 wholesale ×1.25, convenience premium without direct quote. |
| `skus.C04-01.pack.standardUnits` | 50 | game assumption: V01 §3 100 g pouch divided by 2 g cup. |
| `skus.C04-01.pack.capacityUnits` | 1 | game assumption: V01 §3 M1 minimum dry-tea footprint. |
| `skus.C04-01.expiryDays` | 365 | game assumption: V01 §3 sealed tea uses M1 water inventory horizon. |
| `skus.C04-01.wholesalePriceVnd` | 32000 | game assumption: V01 §4 eight times M1 small-water wholesale for multi-cup pouch. |
| `skus.C04-01.shelfPriceVnd` | 40000 | game assumption: V01 §4 wholesale ×1.25, loose-cup discount versus tea-box anchor. |
| `skus.C04-02.pack.standardUnits` | 25 | game assumption: V01 §3 anchored box of 25 bags, one bag per cup. |
| `skus.C04-02.pack.capacityUnits` | 1 | game assumption: V01 §3 M1 minimum tea-box footprint. |
| `skus.C04-02.expiryDays` | 365 | game assumption: V01 §3 same dry-tea life as loose pouch. |
| `skus.C04-02.wholesalePriceVnd` | 30000 | game assumption: V01 §4 chosen for 25% markup inside tea-box anchor band. |
| `skus.C04-02.shelfPriceVnd` | 37500 | game assumption: V01 §4 wholesale ×1.25 inside low-confidence tea-bag snippet band. |
| `skus.C04-03.pack.standardUnits` | 100 | game assumption: V01 §3 two 100 g teas divided by 2 g gift cup; separate use group. |
| `skus.C04-03.pack.capacityUnits` | 4 | game assumption: V01 §3 decorative volume like M1 water six-pack. |
| `skus.C04-03.expiryDays` | 365 | game assumption: V01 §3 gift packaging does not extend dry-tea life. |
| `skus.C04-03.wholesalePriceVnd` | 120000 | game assumption: V01 §4 3.75 × loose-tea wholesale for double tea plus gifting premium. |
| `skus.C04-03.shelfPriceVnd` | 150000 | game assumption: V01 §4 wholesale ×1.25, not a sourced gift quote. |
| `skus.C05-01.pack.standardUnits` | 9 | game assumption: V01 §3 anchored 180 ml UHT carton divided by 20 ml. |
| `skus.C05-01.pack.capacityUnits` | 1 | game assumption: V01 §3 M1 minimum small-carton footprint. |
| `skus.C05-01.expiryDays` | 180 | game assumption: V01 §3 unopened UHT uses M1 noodle horizon, not label dating. |
| `skus.C05-01.wholesalePriceVnd` | 5000 | game assumption: V01 §4 1.25 × M1 small-water wholesale for family grocery. |
| `skus.C05-01.shelfPriceVnd` | 5800 | game assumption: V01 §4 wholesale ×1.15 half-up to 100 VND, near promotional carton anchor. |
| `skus.C05-02.pack.standardUnits` | 50 | game assumption: V01 §3 one liter divided by 20 ml. |
| `skus.C05-02.pack.capacityUnits` | 2 | game assumption: V01 §3 M1 large-water footprint for larger milk carton. |
| `skus.C05-02.expiryDays` | 180 | game assumption: V01 §3 same unopened UHT life as small carton. |
| `skus.C05-02.wholesalePriceVnd` | 26000 | game assumption: V01 §4 small-carton scaled volume with larger-pack discount. |
| `skus.C05-02.shelfPriceVnd` | 29900 | game assumption: V01 §4 wholesale ×1.15, lower per liter, no direct large-carton anchor. |
| `skus.C05-03.pack.standardUnits` | 54 | game assumption: V01 §3 six 180 ml nut cartons divided by 20 ml; separate milk use. |
| `skus.C05-03.pack.capacityUnits` | 4 | game assumption: V01 §3 bundle footprint like M1 water six-pack. |
| `skus.C05-03.expiryDays` | 180 | game assumption: V01 §3 same sealed UHT horizon, not cold-yogurt life. |
| `skus.C05-03.wholesalePriceVnd` | 48000 | game assumption: V01 §4 six premium nut cartons, M1 bundle-pricing logic. |
| `skus.C05-03.shelfPriceVnd` | 55200 | game assumption: V01 §4 wholesale ×1.15, premium bundle rather than cow-milk case observation. |
| `skus.C06-01.pack.standardUnits` | 1 | game assumption: V01 §3 retains M1 pot serving. |
| `skus.C06-01.pack.capacityUnits` | 1 | game assumption: V01 §3 retains M1 pot footprint. |
| `skus.C06-01.expiryDays` | 30 | game assumption: V01 §3 retains M1 chilled life below weak anchor ceiling. |
| `skus.C06-01.wholesalePriceVnd` | 6000 | game assumption: V01 §4 retains M1 yogurt wholesale. |
| `skus.C06-01.shelfPriceVnd` | 6900 | game assumption: V01 §4 wholesale ×1.15, not M1's inconsistent shelf benchmark. |
| `skus.C06-02.pack.standardUnits` | 4 | game assumption: V01 §3 retains M1 four-pot conversion. |
| `skus.C06-02.pack.capacityUnits` | 3 | game assumption: V01 §3 retains M1 chilled multipack footprint. |
| `skus.C06-02.expiryDays` | 30 | game assumption: V01 §3 bundling does not extend chilled-pot life. |
| `skus.C06-02.wholesalePriceVnd` | 22000 | game assumption: V01 §4 retains M1 chilled multipack wholesale/discount. |
| `skus.C06-02.shelfPriceVnd` | 25300 | game assumption: V01 §4 wholesale ×1.15; drinkable-yogurt range is only weak comparator. |
| `skus.C06-03.pack.standardUnits` | 1 | game assumption: V01 §3 retains M1 65 ml snack serving in separate fermented-drink group. |
| `skus.C06-03.pack.capacityUnits` | 1 | game assumption: V01 §3 retains M1 chilled-bottle footprint. |
| `skus.C06-03.expiryDays` | 35 | game assumption: V01 §3 retains M1, not ambient-drink proxy shelf life. |
| `skus.C06-03.wholesalePriceVnd` | 7000 | game assumption: V01 §4 retains M1 chilled-drink wholesale. |
| `skus.C06-03.shelfPriceVnd` | 8100 | game assumption: V01 §4 wholesale ×1.15 half-up to 100 VND; ambient proxy not a cold quote. |
| `skus.C07-01.pack.standardUnits` | 1 | game assumption: V01 §3 retains M1 one-meal packet conversion. |
| `skus.C07-01.pack.capacityUnits` | 1 | game assumption: V01 §3 retains M1 75 g packet footprint. |
| `skus.C07-01.expiryDays` | 180 | game assumption: V01 §3 retains M1 near noodle shelf-life anchor. |
| `skus.C07-01.wholesalePriceVnd` | 3600 | game assumption: V01 §4 retains M1 noodle-packet wholesale. |
| `skus.C07-01.shelfPriceVnd` | 3900 | game assumption: V01 §4 wholesale ×1.09 half-up to 100 VND near case-derived packet anchor. |
| `skus.C07-02.pack.standardUnits` | 1 | game assumption: V01 §3 retains M1 one-meal cup conversion. |
| `skus.C07-02.pack.capacityUnits` | 1 | game assumption: V01 §3 retains M1 65 g cup footprint. |
| `skus.C07-02.expiryDays` | 180 | game assumption: V01 §3 retains M1 cup horizon near noodle-life anchor. |
| `skus.C07-02.wholesalePriceVnd` | 10000 | game assumption: V01 §4 retains M1 despite cheaper researched cup comparators. |
| `skus.C07-02.shelfPriceVnd` | 10900 | game assumption: V01 §4 wholesale ×1.09, deliberately M1-scaled weak value. |
| `skus.C07-03.pack.standardUnits` | 1 | game assumption: V01 §3 one phở meal, not a fourth carton SKU. |
| `skus.C07-03.pack.capacityUnits` | 2 | game assumption: V01 §3 larger 90 g packet at twice M1 packet footprint. |
| `skus.C07-03.expiryDays` | 180 | game assumption: V01 §3 same M1 instant-meal life, not a sourced phở label. |
| `skus.C07-03.wholesalePriceVnd` | 6000 | game assumption: V01 §4 differentiated phở at 5/3 × M1 packet wholesale. |
| `skus.C07-03.shelfPriceVnd` | 6500 | game assumption: V01 §4 wholesale ×1.09 half-up to 100 VND, not noodle-strand proxy price. |
| `skus.C08-01.pack.standardUnits` | 50 | game assumption: V01 §3 GDD 5 kg bag divided by 100 g dry rice. |
| `skus.C08-01.pack.capacityUnits` | 10 | game assumption: V01 §3 abstract 500 g per footprint unit, not freight measurement. |
| `skus.C08-01.expiryDays` | 365 | game assumption: V01 §3 conservative M1 water horizon below weak white-rice ceiling. |
| `skus.C08-01.wholesalePriceVnd` | 84000 | game assumption: V01 §4 chosen under thin staple markup near standard-rice anchor. |
| `skus.C08-01.shelfPriceVnd` | 92400 | game assumption: V01 §4 wholesale ×1.10 near Jasmine 5 kg anchor, not premium rice. |
| `skus.C08-02.pack.standardUnits` | 20 | game assumption: V01 §3 GDD 2 kg bag divided by 100 g dry rice. |
| `skus.C08-02.pack.capacityUnits` | 4 | game assumption: V01 §3 same abstract rice mass-footprint scaling. |
| `skus.C08-02.expiryDays` | 365 | game assumption: V01 §3 same white-rice horizon as standard bag. |
| `skus.C08-02.wholesalePriceVnd` | 38000 | game assumption: V01 §4 standard-rice volume scaled with premium/smaller-pack surcharge. |
| `skus.C08-02.shelfPriceVnd` | 41800 | game assumption: V01 §4 wholesale ×1.10, no direct matching 2 kg quote. |
| `skus.C08-03.pack.standardUnits` | 10 | game assumption: V01 §3 GDD 1 kg bag divided by 100 g dry rice; separate diet use. |
| `skus.C08-03.pack.capacityUnits` | 2 | game assumption: V01 §3 same abstract rice footprint scaling. |
| `skus.C08-03.expiryDays` | 180 | game assumption: V01 §3 short end of weak brown-rice guidance, matching M1 noodles. |
| `skus.C08-03.wholesalePriceVnd` | 26000 | game assumption: V01 §4 niche premium ticket, not authoritative 1 kg listing. |
| `skus.C08-03.shelfPriceVnd` | 28600 | game assumption: V01 §4 wholesale ×1.10; marketplace proxy not a verified matching quote. |
| `skus.C09-01.pack.standardUnits` | 65 | game assumption: V01 §3 anchored 650 ml bottle divided by 10 ml cooking dose. |
| `skus.C09-01.pack.capacityUnits` | 2 | game assumption: V01 §3 M1 large-water bottle footprint. |
| `skus.C09-01.expiryDays` | 365 | game assumption: V01 §3 sealed pantry condiment uses M1 water horizon, no label source. |
| `skus.C09-01.wholesalePriceVnd` | 40000 | game assumption: V01 §4 chosen for markup near 650 ml fish-sauce anchor. |
| `skus.C09-01.shelfPriceVnd` | 48000 | game assumption: V01 §4 wholesale ×1.20 near fish-sauce anchor. |
| `skus.C09-02.pack.standardUnits` | 50 | game assumption: V01 §3 anchored 500 ml divided by 10 ml soy-sauce dose. |
| `skus.C09-02.pack.capacityUnits` | 1 | game assumption: V01 §3 M1 small-water footprint. |
| `skus.C09-02.expiryDays` | 365 | game assumption: V01 §3 same sealed pantry horizon as fish sauce. |
| `skus.C09-02.wholesalePriceVnd` | 10000 | game assumption: V01 §4 lower mass-market choice at 2.5 × M1 small-water wholesale. |
| `skus.C09-02.shelfPriceVnd` | 12000 | game assumption: V01 §4 wholesale ×1.20 inside broad soy-sauce anchor band. |
| `skus.C09-03.pack.standardUnits` | 90 | game assumption: V01 §3 weak 900 g snippet pack divided by 10 g seasoning dose. |
| `skus.C09-03.pack.capacityUnits` | 3 | game assumption: V01 §3 three times minimum footprint for pantry pouch. |
| `skus.C09-03.expiryDays` | 365 | game assumption: V01 §3 sealed dry seasoning uses M1 water horizon, not a label. |
| `skus.C09-03.wholesalePriceVnd` | 60000 | game assumption: V01 §4 chosen to match weak granule anchor under markup. |
| `skus.C09-03.shelfPriceVnd` | 72000 | game assumption: V01 §4 wholesale ×1.20 at promotional snippet anchor, low confidence. |
| `skus.C10-01.pack.standardUnits` | 4 | game assumption: V01 §3 GDD 400 ml bottle divided by 100 ml cooking unit. |
| `skus.C10-01.pack.capacityUnits` | 1 | game assumption: V01 §3 M1 small-water footprint. |
| `skus.C10-01.expiryDays` | 365 | game assumption: V01 §3 sealed oil uses M1 water horizon; no shelf-life anchor. |
| `skus.C10-01.wholesalePriceVnd` | 20000 | game assumption: V01 §4 40% of liter wholesale, no invented small-pack surcharge. |
| `skus.C10-01.shelfPriceVnd` | 22400 | game assumption: V01 §4 wholesale ×1.12 from liter choice, no small-bottle quote. |
| `skus.C10-02.pack.standardUnits` | 10 | game assumption: V01 §3 GDD liter bottle divided by 100 ml cooking unit. |
| `skus.C10-02.pack.capacityUnits` | 2 | game assumption: V01 §3 M1 large-water footprint. |
| `skus.C10-02.expiryDays` | 365 | game assumption: V01 §3 same unopened oil horizon as small bottle. |
| `skus.C10-02.wholesalePriceVnd` | 50000 | game assumption: V01 §4 chosen so markup sits inside researched liter band. |
| `skus.C10-02.shelfPriceVnd` | 56000 | game assumption: V01 §4 wholesale ×1.12 within liter oil anchor band. |
| `skus.C10-03.pack.standardUnits` | 20 | game assumption: V01 §3 GDD 2 L container divided by 100 ml cooking unit. |
| `skus.C10-03.pack.capacityUnits` | 4 | game assumption: V01 §3 twice liter-bottle footprint. |
| `skus.C10-03.expiryDays` | 365 | game assumption: V01 §3 larger oil container does not extend life. |
| `skus.C10-03.wholesalePriceVnd` | 95000 | game assumption: V01 §4 twice liter wholesale less 5% volume discount. |
| `skus.C10-03.shelfPriceVnd` | 106400 | game assumption: V01 §4 wholesale ×1.12 inside researched large-oil anchor band. |
| `suppliers.sup_C01_balanced.offers.C01-01.unitCostVnd` | 2800 | game assumption: V01 §4 retains M1 T57 70% of wholesale. |
| `suppliers.sup_C01_balanced.offers.C01-01.moq` | 50 | game assumption: V01 §4 retains M1 single-water lot. |
| `suppliers.sup_C01_balanced.offers.C01-01.leadTimeDays` | 2 | game assumption: V01 §4 optional schedule retains M1 single-water timing. |
| `suppliers.sup_C01_balanced.offers.C01-02.unitCostVnd` | 5600 | game assumption: V01 §4 retains M1 T57 70% of wholesale. |
| `suppliers.sup_C01_balanced.offers.C01-02.moq` | 30 | game assumption: V01 §4 retains M1 large-water lot. |
| `suppliers.sup_C01_balanced.offers.C01-02.leadTimeDays` | 2 | game assumption: V01 §4 optional schedule retains M1 large-water timing. |
| `suppliers.sup_C01_balanced.offers.C01-03.unitCostVnd` | 15400 | game assumption: V01 §4 retains M1 T57 70% of wholesale. |
| `suppliers.sup_C01_balanced.offers.C01-03.moq` | 20 | game assumption: V01 §4 retains M1 six-pack lot, not bottle count. |
| `suppliers.sup_C01_balanced.offers.C01-03.leadTimeDays` | 3 | game assumption: V01 §4 optional schedule retains M1 six-pack timing. |
| `suppliers.sup_C02_balanced.offers.C02-01.unitCostVnd` | 5800 | game assumption: T262d, to measure; 72.5% of wholesale widens contribution for coverage `central_market-C02` 297M / `industrial-C02` 441M profit, without increasing capacity-bound frequency. |
| `suppliers.sup_C02_balanced.offers.C02-01.moq` | 50 | game assumption: V01 §4 copies M1 small-water lot for same-volume bottle. |
| `suppliers.sup_C02_balanced.offers.C02-01.leadTimeDays` | 3 | game assumption: V01 §4 optional three-day baseline for new categories. |
| `suppliers.sup_C02_balanced.offers.C02-02.unitCostVnd` | 5800 | game assumption: T262d, to measure; same 72.5% wholesale ratio as C02-01, motivated by coverage `central_market-C02` 297M / `industrial-C02` 441M profit. |
| `suppliers.sup_C02_balanced.offers.C02-02.moq` | 50 | game assumption: V01 §4 copies M1 ambient single-serve lot. |
| `suppliers.sup_C02_balanced.offers.C02-02.leadTimeDays` | 3 | game assumption: V01 §4 optional three-day baseline for new categories. |
| `suppliers.sup_C02_balanced.offers.C02-03.unitCostVnd` | 3625 | game assumption: T262d, to measure; same 72.5% wholesale ratio, motivated by coverage `central_market-C02` 297M / `industrial-C02` 441M profit. |
| `suppliers.sup_C02_balanced.offers.C02-03.moq` | 50 | game assumption: V01 §4 M1 small-water lot for small carton. |
| `suppliers.sup_C02_balanced.offers.C02-03.leadTimeDays` | 3 | game assumption: V01 §4 optional three-day baseline for new categories. |
| `suppliers.sup_C03_balanced.offers.C03-01.unitCostVnd` | 1400 | game assumption: T262d, to measure; 50% of wholesale repairs low-ticket contribution in coverage `central_market-C03` −264M / `new_urban-C03` −98M / `residential-C03` −102M; other coffee costs stay unchanged. |
| `suppliers.sup_C03_balanced.offers.C03-01.moq` | 100 | game assumption: V01 §4 M1 packet lot for high-count small sachet. |
| `suppliers.sup_C03_balanced.offers.C03-01.leadTimeDays` | 3 | game assumption: V01 §4 optional three-day baseline for new categories. |
| `suppliers.sup_C03_balanced.offers.C03-02.unitCostVnd` | 45000 | game assumption: V01 §4 M1 noodle-packet 75% cost ratio for coffee pouch. |
| `suppliers.sup_C03_balanced.offers.C03-02.moq` | 10 | game assumption: V01 §4 M1 carton lot for higher-ticket multi-serving pouch. |
| `suppliers.sup_C03_balanced.offers.C03-02.leadTimeDays` | 3 | game assumption: V01 §4 optional three-day baseline for new categories. |
| `suppliers.sup_C03_balanced.offers.C03-03.unitCostVnd` | 6000 | game assumption: V01 §4 M1 noodle-packet 75% cost ratio for filter bag. |
| `suppliers.sup_C03_balanced.offers.C03-03.moq` | 40 | game assumption: V01 §4 M1 fast-cup lot for premium single preparation. |
| `suppliers.sup_C03_balanced.offers.C03-03.leadTimeDays` | 3 | game assumption: V01 §4 optional three-day baseline for new categories. |
| `suppliers.sup_C04_balanced.offers.C04-01.unitCostVnd` | 26400 | game assumption: T262d, to measure; 82.5% of wholesale narrows spread in coverage `new_urban-C04` 3045M / `residential-C04` 2237M profit. |
| `suppliers.sup_C04_balanced.offers.C04-01.moq` | 20 | game assumption: V01 §4 M1 detergent lot for multi-use pantry pouch. |
| `suppliers.sup_C04_balanced.offers.C04-01.leadTimeDays` | 3 | game assumption: V01 §4 optional three-day baseline for new categories. |
| `suppliers.sup_C04_balanced.offers.C04-02.unitCostVnd` | 24750 | game assumption: T262d, to measure; same 82.5% wholesale ratio, motivated by coverage `new_urban-C04` 3045M / `residential-C04` 2237M profit. |
| `suppliers.sup_C04_balanced.offers.C04-02.moq` | 20 | game assumption: V01 §4 same M1 multi-use replenishment scale as loose tea. |
| `suppliers.sup_C04_balanced.offers.C04-02.leadTimeDays` | 3 | game assumption: V01 §4 optional three-day baseline for new categories. |
| `suppliers.sup_C04_balanced.offers.C04-03.unitCostVnd` | 99000 | game assumption: T262d, to measure; same 82.5% wholesale ratio, motivated by coverage `new_urban-C04` 3045M / `residential-C04` 2237M profit. |
| `suppliers.sup_C04_balanced.offers.C04-03.moq` | 5 | game assumption: V01 §4 M1 fast-carton lot limits seasonal high-ticket stock. |
| `suppliers.sup_C04_balanced.offers.C04-03.leadTimeDays` | 3 | game assumption: V01 §4 optional three-day baseline for new categories. |
| `suppliers.sup_C05_balanced.offers.C05-01.unitCostVnd` | 3500 | game assumption: T262d, to measure; 70% of wholesale increases contribution in coverage `central_market-C05` 156M / `new_urban-C05` 316M, both with 364 stock-out days. |
| `suppliers.sup_C05_balanced.offers.C05-01.moq` | 50 | game assumption: V01 §4 M1 small-water lot for ambient cartons. |
| `suppliers.sup_C05_balanced.offers.C05-01.leadTimeDays` | 3 | game assumption: V01 §4 optional three-day baseline for new categories. |
| `suppliers.sup_C05_balanced.offers.C05-02.unitCostVnd` | 18200 | game assumption: T262d, to measure; same 70% wholesale ratio, motivated by coverage `central_market-C05` 156M / `new_urban-C05` 316M profit. |
| `suppliers.sup_C05_balanced.offers.C05-02.moq` | 20 | game assumption: V01 §4 M1 water-six-pack lot for higher-ticket stock-up. |
| `suppliers.sup_C05_balanced.offers.C05-02.leadTimeDays` | 3 | game assumption: V01 §4 optional three-day baseline for new categories. |
| `suppliers.sup_C05_balanced.offers.C05-03.unitCostVnd` | 33600 | game assumption: T262d, to measure; same 70% wholesale ratio, motivated by coverage `central_market-C05` 156M / `new_urban-C05` 316M profit. |
| `suppliers.sup_C05_balanced.offers.C05-03.moq` | 10 | game assumption: V01 §4 M1 carton lot for higher-ticket six-carton bundle. |
| `suppliers.sup_C05_balanced.offers.C05-03.leadTimeDays` | 3 | game assumption: V01 §4 optional three-day baseline for new categories. |
| `suppliers.sup_C06_balanced.offers.C06-01.unitCostVnd` | 4200 | game assumption: V01 §4 retains M1 T57 70% of wholesale. |
| `suppliers.sup_C06_balanced.offers.C06-01.moq` | 50 | game assumption: V01 §4 retains M1 chilled-pot lot. |
| `suppliers.sup_C06_balanced.offers.C06-01.leadTimeDays` | 2 | game assumption: V01 §4 optional schedule retains M1 chilled-pot timing. |
| `suppliers.sup_C06_balanced.offers.C06-02.unitCostVnd` | 15400 | game assumption: V01 §4 retains M1 T57 70% of wholesale. |
| `suppliers.sup_C06_balanced.offers.C06-02.moq` | 25 | game assumption: V01 §4 retains M1 four-pot lot. |
| `suppliers.sup_C06_balanced.offers.C06-02.leadTimeDays` | 2 | game assumption: V01 §4 optional schedule retains M1 chilled multipack timing. |
| `suppliers.sup_C06_balanced.offers.C06-03.unitCostVnd` | 4900 | game assumption: V01 §4 retains M1 T57 70% of wholesale. |
| `suppliers.sup_C06_balanced.offers.C06-03.moq` | 40 | game assumption: V01 §4 retains M1 chilled-drink lot. |
| `suppliers.sup_C06_balanced.offers.C06-03.leadTimeDays` | 3 | game assumption: V01 §4 optional schedule retains M1 chilled-drink timing. |
| `suppliers.sup_C07_balanced.offers.C07-01.unitCostVnd` | 2250 | game assumption: T262d, to measure; 62.5% of wholesale repairs contribution in coverage `industrial-C07` 10M / `new_urban-C07` 112M, with 364/362 stock-out days. |
| `suppliers.sup_C07_balanced.offers.C07-01.moq` | 100 | game assumption: V01 §4 retains M1 balanced packet lot. |
| `suppliers.sup_C07_balanced.offers.C07-01.leadTimeDays` | 3 | game assumption: V01 §4 optional schedule retains M1 packet timing. |
| `suppliers.sup_C07_balanced.offers.C07-02.unitCostVnd` | 6000 | game assumption: T262d, to measure; 60% of wholesale retains the cup's relative contribution premium while repairing coverage `industrial-C07` 10M / `new_urban-C07` 112M profit. |
| `suppliers.sup_C07_balanced.offers.C07-02.moq` | 60 | game assumption: V01 §4 retains M1 balanced cup lot. |
| `suppliers.sup_C07_balanced.offers.C07-02.leadTimeDays` | 3 | game assumption: V01 §4 optional schedule retains M1 balanced cup timing. |
| `suppliers.sup_C07_balanced.offers.C07-03.unitCostVnd` | 3750 | game assumption: T262d, to measure; 62.5% of wholesale, same ratio as the packet; coverage `industrial-C07` 10M / `new_urban-C07` 112M motivates category contribution repair. |
| `suppliers.sup_C07_balanced.offers.C07-03.moq` | 80 | game assumption: V01 §4 M1 alternate packet lot for lower-volume phở. |
| `suppliers.sup_C07_balanced.offers.C07-03.leadTimeDays` | 4 | game assumption: V01 §4 optional schedule interpolates M1 noodle offers' timing. |
| `suppliers.sup_C08_balanced.offers.C08-01.unitCostVnd` | 63000 | game assumption: V01 §4 M1 noodle-packet 75% cost ratio, not farm-gate quote. |
| `suppliers.sup_C08_balanced.offers.C08-01.moq` | 5 | game assumption: V01 §4 M1 fast-carton lot for heavy/high-ticket bag. |
| `suppliers.sup_C08_balanced.offers.C08-01.leadTimeDays` | 3 | game assumption: V01 §4 optional three-day baseline for new categories. |
| `suppliers.sup_C08_balanced.offers.C08-02.unitCostVnd` | 28500 | game assumption: V01 §4 M1 noodle-packet 75% cost ratio for fragrant rice. |
| `suppliers.sup_C08_balanced.offers.C08-02.moq` | 10 | game assumption: V01 §4 M1 carton lot for medium rice bag. |
| `suppliers.sup_C08_balanced.offers.C08-02.leadTimeDays` | 3 | game assumption: V01 §4 optional three-day baseline for new categories. |
| `suppliers.sup_C08_balanced.offers.C08-03.unitCostVnd` | 19500 | game assumption: V01 §4 M1 noodle-packet 75% cost ratio for niche rice. |
| `suppliers.sup_C08_balanced.offers.C08-03.moq` | 10 | game assumption: V01 §4 M1 carton lot limits slower niche stock. |
| `suppliers.sup_C08_balanced.offers.C08-03.leadTimeDays` | 3 | game assumption: V01 §4 optional three-day baseline for new categories. |
| `suppliers.sup_C09_balanced.offers.C09-01.unitCostVnd` | 32800 | game assumption: T262d, to measure; 82% of wholesale narrows spread in coverage `new_urban-C09` 2731M / `residential-C09` 2207M profit. |
| `suppliers.sup_C09_balanced.offers.C09-01.moq` | 20 | game assumption: V01 §4 M1 detergent lot for multi-use bottle. |
| `suppliers.sup_C09_balanced.offers.C09-01.leadTimeDays` | 3 | game assumption: V01 §4 optional three-day baseline for new categories. |
| `suppliers.sup_C09_balanced.offers.C09-02.unitCostVnd` | 8200 | game assumption: T262d, to measure; same 82% wholesale ratio, motivated by coverage `new_urban-C09` 2731M / `residential-C09` 2207M profit. |
| `suppliers.sup_C09_balanced.offers.C09-02.moq` | 30 | game assumption: V01 §4 M1 large-water lot for lower-ticket bottle. |
| `suppliers.sup_C09_balanced.offers.C09-02.leadTimeDays` | 3 | game assumption: V01 §4 optional three-day baseline for new categories. |
| `suppliers.sup_C09_balanced.offers.C09-03.unitCostVnd` | 49200 | game assumption: T262d, to measure; same 82% wholesale ratio, motivated by coverage `new_urban-C09` 2731M / `residential-C09` 2207M profit. |
| `suppliers.sup_C09_balanced.offers.C09-03.moq` | 10 | game assumption: V01 §4 M1 carton lot for high-ticket pantry pouch. |
| `suppliers.sup_C09_balanced.offers.C09-03.leadTimeDays` | 3 | game assumption: V01 §4 optional three-day baseline for new categories. |
| `suppliers.sup_C10_balanced.offers.C10-01.unitCostVnd` | 15700 | game assumption: T262d, to measure; 78.5% of wholesale supersedes T262a's 94% over-correction after coverage `central_market-C10` −648M / `industrial-C10` −378M / `new_urban-C10` −461M / `residential-C10` −390M. |
| `suppliers.sup_C10_balanced.offers.C10-01.moq` | 30 | game assumption: V01 §4 M1 large-water lot for small pantry bottle. |
| `suppliers.sup_C10_balanced.offers.C10-01.leadTimeDays` | 3 | game assumption: V01 §4 optional three-day baseline for new categories. |
| `suppliers.sup_C10_balanced.offers.C10-02.unitCostVnd` | 39250 | game assumption: T262d, to measure; same 78.5% wholesale ratio, motivated by coverage `central_market-C10` −648M / `new_urban-C10` −461M; T262a's 94% is superseded. |
| `suppliers.sup_C10_balanced.offers.C10-02.moq` | 20 | game assumption: V01 §4 M1 detergent lot for multi-use oil bottle. |
| `suppliers.sup_C10_balanced.offers.C10-02.leadTimeDays` | 3 | game assumption: V01 §4 optional three-day baseline for new categories. |
| `suppliers.sup_C10_balanced.offers.C10-03.unitCostVnd` | 74575 | game assumption: T262d, to measure; same 78.5% wholesale ratio, motivated by coverage `central_market-C10` −648M / `new_urban-C10` −461M; T262a's 94% is superseded. |
| `suppliers.sup_C10_balanced.offers.C10-03.moq` | 10 | game assumption: V01 §4 M1 carton lot limits upfront cash for large container. |
| `suppliers.sup_C10_balanced.offers.C10-03.leadTimeDays` | 3 | game assumption: V01 §4 optional three-day baseline for new categories. |
| `marketCategoryOverrides.C01.outletMarkupBps` | 1500 | game assumption: V01 §2 retains M1 water markup on wholesale. |
| `marketCategoryOverrides.C02.outletMarkupBps` | 2000 | game assumption: V01 §2 M1 water plus 500 bps for differentiated refreshment. |
| `marketCategoryOverrides.C03.outletMarkupBps` | 2500 | game assumption: V01 §2 M1 water plus 1000 bps for home-brewing differentiation. |
| `marketCategoryOverrides.C04.outletMarkupBps` | 2500 | game assumption: V01 §2 same dry/gift markup as coffee. |
| `marketCategoryOverrides.C05.outletMarkupBps` | 1500 | game assumption: V01 §2 same markup as M1 yogurt without cold chain. |
| `marketCategoryOverrides.C06.outletMarkupBps` | 1500 | game assumption: V01 §2 retains M1 yogurt markup, not old shelf/wholesale ratio. |
| `marketCategoryOverrides.C07.outletMarkupBps` | 900 | game assumption: V01 §2 retains M1 thin staple markup inside GDD seed band. |
| `marketCategoryOverrides.C08.outletMarkupBps` | 1000 | game assumption: V01 §2 M1 noodles plus 100 bps for heavy-bag handling. |
| `marketCategoryOverrides.C09.outletMarkupBps` | 2000 | game assumption: V01 §2 M1 water plus 500 bps for flavor-specific replenishment. |
| `marketCategoryOverrides.C10.outletMarkupBps` | 1200 | game assumption: V01 §2 between M1 noodle/water markup for price-per-liter staple. |
| `cohortOverrides.*.priceSensitivityByCategoryBps.C01` | 100000 | game assumption: V01 §2 M1 general beta10; residential exception below. |
| `cohortOverrides.residential.priceSensitivityByCategoryBps.C01` | 80000 | game assumption: V01 §2 retains M1 T78 residential water override. |
| `cohortOverrides.*.priceSensitivityByCategoryBps.C02` | 100000 | game assumption: V01 §2 M1 general beta10 for substitutable refreshment. |
| `cohortOverrides.*.priceSensitivityByCategoryBps.C03` | 80000 | game assumption: V01 §2 0.8 × M1 general beta10 for habitual coffee, not measured loyalty. |
| `cohortOverrides.*.priceSensitivityByCategoryBps.C04` | 80000 | game assumption: V01 §2 0.8 × M1 general beta10 for habitual/gift tea. |
| `cohortOverrides.*.priceSensitivityByCategoryBps.C05` | 100000 | game assumption: V01 §2 M1 general beta10 for recurring family price comparisons. |
| `cohortOverrides.*.priceSensitivityByCategoryBps.C06` | 100000 | game assumption: V01 §2 M1 general beta10 except industrial override below. |
| `cohortOverrides.industrial.priceSensitivityByCategoryBps.C06` | 90000 | game assumption: V01 §2 retains M1 T78 industrial yogurt override. |
| `cohortOverrides.*.priceSensitivityByCategoryBps.C07` | 100000 | game assumption: V01 §2 retains M1 beta10 including industrial control, not GDD beta2.5. |
| `cohortOverrides.*.priceSensitivityByCategoryBps.C08` | 100000 | game assumption: V01 §2 M1 general beta10 for explicit price-per-kg comparison. |
| `cohortOverrides.*.priceSensitivityByCategoryBps.C09` | 80000 | game assumption: V01 §2 0.8 × M1 general beta10 for flavor habit; unlike uses still separate. |
| `cohortOverrides.*.priceSensitivityByCategoryBps.C10` | 100000 | game assumption: V01 §2 M1 general beta10; wallet constraints remain distinct. |
| `seasons.beta_c01_c10_year_end_budget.fromWeek` | 47 | game assumption: V01 §7 fixed M1 T61 year-end budget start, not lunar date. |
| `seasons.beta_c01_c10_year_end_budget.toWeek` | 3 | game assumption: V01 §7 inclusive wrapping holiday budget end. |
| `seasons.beta_c01_c10_year_end_budget.effects.0.bps` | 11000 | game assumption: V01 §7 retains M1 year-end budget separately from demand. |
| `seasons.beta_c01_c10_tet_run_up.fromWeek` | 47 | game assumption: V01 §7 H/P fixed M1 stocking start, all regions. |
| `seasons.beta_c01_c10_tet_run_up.toWeek` | 3 | game assumption: V01 §7 H/P inclusive wrapping stocking end. |
| `seasons.beta_c01_c10_tet_run_up.effects.0.bps` | 11500 | game assumption: V01 §7 copies M1 water/noodle run-up, not coffee/yogurt/tea. |
| `seasons.beta_c01_c10_post_tet.fromWeek` | 4 | game assumption: V01 §7 H/N/P/Y shared post-Tết start. |
| `seasons.beta_c01_c10_post_tet.toWeek` | 6 | game assumption: V01 §7 inclusive post-Tết end. |
| `seasons.beta_c01_c10_post_tet.effects.0.bps` | 8500 | game assumption: V01 §7 retains M1 post-Tết dip; unresolved tea excluded. |
| `seasons.beta_c01_c10_hot_season.fromWeek` | 14 | game assumption: V01 §7 H/Y fixed M1 hot-season start, not measured weather. |
| `seasons.beta_c01_c10_hot_season.toWeek` | 30 | game assumption: V01 §7 H/Y inclusive hot-season end, same in all regions. |
| `seasons.beta_c01_c10_hot_season.effects.0.bps` | 11500 | game assumption: V01 §7 retains M1 water/yogurt heat lift, extends to refreshment only. |

Supplier derivations (V01 §4, applied separately to every documented balanced offer): economy cost = C × 96 / 100; fast cost = C × 104 / 100; economy MOQ = 2 × q; fast MOQ = ceil(q / 2); economy days = d + 2; fast days = max(1, d − 1). All selected costs yield integer VND; no rounding or alternate schedule is applied. Current T262d balanced cost ratios to wholesale are C01/C05/C06 70%, C02 72.5%, C03-01 50% (other coffee 75%), C04 82.5%, C07-01/C07-03 62.5%, C07-02 60%, C08 75%, C09 82%, C10 78.5%. Every changed cost and its economy/fast derivative is a game assumption, **to measure**, motivated by the corresponding coverage rows above; exact current spread exceptions are listed in the T262d section. These are before operating costs, not evidence of net margin targets.

| Derivation constant | Value | Source / reason |
|---|---|---|
| `economyCostPercent` | 96 | game assumption: V01 §4 four-percent discount for slower/bulk purchases. |
| `fastCostPercent` | 104 | game assumption: V01 §4 four-percent premium for speed near M1 cup premium. |
| `percentDenominator` | 100 | game assumption: percentage arithmetic, not an economic parameter. |
| `economyMoqMultiplier` | 2 | game assumption: V01 §4 double lot trades cash/stock risk for lower cost. |
| `fastMoqDivisor` | 2 | game assumption: V01 §4 halve lot, ceiling preserves positive integer packs. |
| `economyExtraDays` | 2 | game assumption: V01 §4 optional slow schedule trades timing for cost. |
| `fastDaysReduction` | 1 | game assumption: V01 §4 optional fast schedule shortens base by one day. |
| `minimumFastDays` | 1 | game assumption: V01 §4 optional fast schedule has one-day floor. |

## Beta: Channel, site and online seed data

T238 owns `packages/content/src/beta-channels.ts`. `createBetaChannels(content)` returns **public `channels` and separate hidden `onlineReach`**, for the coordinator to attach to a new Beta content version. It never enables channels in M1 or modifies its input. The assembled result passes `ContentSchema`, including geometry and cross-reference validation. Sources: [GDD v1.3](Thuong_Chien_Online_GDD_TDD_v1.3_Final.md) §4.12 and §15, [map draft](content-beta/map.md), [risk draft](content-beta/risk.md), [decisions U01/U05/U07](content-beta/decisions.md), and [research anchors §5/§7](content-beta/research-anchors.md). These are **game seeds, not measured market economics**; balance measurements belong on Modal.

### Site placement, units and nonnumeric choices

- **Game assumption:** one contested owned-store site per each of the five approved regions; scarce sites give companies a reason to bid instead of replacing the entire GT network. No new GT outlets, suppliers, regions, clusters, cohorts or goods are invented here; those belong to their content owners.
- **Game assumption:** each site's cluster is the region's lexicographically first actual cluster, at that cluster's position, or the lexicographically first outlet's position in that cluster when the cluster has no position. Co-location is a schematic catchment pin, not another GT outlet or a route-distance estimate. Missing geometry fails explicitly; no zero-coordinate fallback. All five regions must have geometry even if a region is not yet open.
- **Game assumption:** site ids are `site_<regionId>`; public site names Cổng Xưởng, Phố Nhà, Chợ Giữa, Phố Mới and Vườn Ven are fictional. Channels use generic MARKETPLACE/D2C kinds rather than real marketplace names (S4 decisions). Public channel fields contain no vendor names. The caller must supply valid content, not untrusted vendor labels.
- **Game assumption:** every owned site permits ambient/chilled/frozen/fresh storage; fixtures and basic cold/fresh handling are included in opening capex. This does not upgrade any GT outlet or waive regional industry setup restrictions. No extra equipment economics are silently introduced.
- **Game assumption, corrected by F11 #9:** restricted categories use the physical winners explicitly named in V01 §6 / V02 §6, not maximum consumption quanta: C01-03, C02-01, C05-03, C07-03, C08-01, C09-03, C10-03, C11-03, C12-03, C13-03. Each is LARGE and uniquely online-eligible within its restricted category. C07's 75 g / 65 g / 90 g packs all represent one meal; only C07-03 is the physical winner. Unrestricted/disabled categories retain standard-unit-based pack labels, which do not gate their eligibility. Review this explicit table whenever the versioned catalogue changes.
- GDD §4.12/§15: C01/C02/C07/C08/C09–C13 need LARGE packs; C05 also needs LARGE packs to implement the explicit milk-by-carton fit in §4.12.409 (**game assumption:** the catalogue's largest milk pack is the carton proxy, not a measured parcel-profit threshold). Ambient C03/C16–C20 permit either pack class. C04 is disabled by U05; C06/C14/C15 and any nonambient SKU are disabled. Every actual SKU has an explicit true/false eligibility row.
- **Game assumption:** every actual cohort/category has PLANNED and IMMEDIATE_USE reach rows. The regional planned seed is uniform across cohorts/categories with an eligible SKU, not a fitted category adoption rate. Categories without an eligible SKU have zero reach. Reach is shared online access, not an independent demand pool per marketplace/D2C, and must not be counted twice. Hidden reach is never nested in public `channels`.
- GDD §15: GT starts available; owned stores require equipped DMS/ERP/TMS and keep existing commitments after downgrade. Marketplace has no player-owned web exposure; D2C creates web exposure. The risk draft's digital-order/web/DC targeting uses those flags; this task adds no real cyber behaviour.

### Numeric channel seeds — one value and reason per row

Array paths use channel kind where needed and `[*]` otherwise. All money is integer VND; capacity is integer packs; fee/reach values are bps. Rent is **included**, not added on top of the fixed cash cost. Coordinates are inherited rather than independently calibrated numbers.

| Field | Value | Source / reason |
|---|---|---|
| `channels.openingRules.gt.receivableDays` | 7 days | GDD §15 permits 7–14; game assumption selects the short end for cash rotation, matching current M1 GT terms. |
| `channels.openingRules.ownedStore.requiredActiveStars.DMS` | 2 stars | GDD §15 owned-store opening gate. |
| `channels.openingRules.ownedStore.requiredActiveStars.ERP` | 2 stars | GDD §15 owned-store opening gate. |
| `channels.openingRules.ownedStore.requiredActiveStars.TMS` | 2 stars | GDD §15 owned-store opening gate. |
| `channels.retailSites[*].position.x` | inherited canonical map coordinate | Game assumption for co-located catchment pins; inherited from the selected cluster/outlet, validated against map width. |
| `channels.retailSites[*].position.y` | inherited canonical map coordinate | Game assumption for co-located catchment pins; inherited from the selected cluster/outlet, validated against map height. |
| `channels.retailSites[*].shelfCapacityPacks` | 1500 packs | game assumption — small dedicated store shelf, sized for five days at the service ceiling; not a GT shelf-capacity change. |
| `channels.retailSites[*].dailyServiceCapacityPacks` | 300 packs/day | game assumption — modest staffed counter; separates shelf space from service throughput pending channel balance tests. |
| `channels.retailSites[*].openingCostVnd` | 60_000_000 | GDD §15 owned-store capex seed; includes the assumed store handling equipment. |
| `channels.retailSites[*].weeklyRentVnd` (industrial) | 1_800_000 | game assumption — about 7.74M/month using research §5's 4.3-week conversion, near the 7–8M industrial-belt small-shop asking-rent anchor; not a lease quote. |
| `channels.retailSites[*].weeklyRentVnd` (residential) | 1_500_000 | game assumption — about 6.45M/month, inside research §5's 4.5–12M small residential-shop range. |
| `channels.retailSites[*].weeklyRentVnd` (central_market) | 4_000_000 | game assumption — about 17.2M/month, a central-location premium but below the approximate 25M centre listing anchor for a smaller schematic store. |
| `channels.retailSites[*].weeklyRentVnd` (new_urban) | 3_000_000 | game assumption — about 12.9M/month, a modern-location premium over the ordinary residential site, below the centre anchor. |
| `channels.retailSites[*].weeklyRentVnd` (suburban) | 1_000_000 | game assumption — about 4.3M/month, a deliberately low-rent fringe-site proxy near the lowest residential listing; no measured suburban lease evidence. |
| `channels.retailSites[*].weeklyFixedCashCostVnd` | 6_000_000 | GDD §15 owned-store fixed cash seed; rent is a component, the remainder covers abstract nonpayroll operating costs/utilities. Uniform total preserves the GDD baseline; regional nonrent splits are game assumptions, not payroll estimates. T240b2 staffing uses existing sales-role payroll, not an additional site wage charge. |
| `channels.retailSites[*].buildDays` | 7 days | GDD §15 owned-store build seed; opens the week after signing. |
| `channels.retailSites[*].staffRequired` | 2 people | game assumption — coordinator's T240b2 ruling: one small store, two shifts; commit existing sales-role headcount while pending/open and release it on close. Payroll wages are unchanged; balance may revise this headcount. Absent staffing keeps legacy content valid but makes a site unavailable to open. |
| `channels.onlineChannels[MARKETPLACE].requiredActiveStars.ERP` | 0 stars | GDD §4.12: manual/free ERP may open the channel. |
| `channels.onlineChannels[MARKETPLACE].setupVnd` | 0 | GDD §4.12: no setup payment; this does not imply zero recurring/fulfilment costs. |
| `channels.onlineChannels[MARKETPLACE].buildDays` | 0 days | GDD §4.12/§15: starts available in the opening week, with no construction wait. |
| `channels.onlineChannels[MARKETPLACE].platformFeeBps` | 1800 bps | GDD §4.12/§15: platform commission seed on delivered gross sales. |
| `channels.onlineChannels[MARKETPLACE].settlementDays` | 7 days | GDD §4.12/§15: platform settlement delay. |
| `channels.onlineChannels[D2C].requiredActiveStars.DMS` | 1 star | GDD §4.12/§15: equipped DMS opening prerequisite. |
| `channels.onlineChannels[D2C].requiredActiveStars.CRM` | 1 star | GDD §4.12/§15: equipped CRM opening prerequisite. |
| `tech.families[crm].basePriceVnd` | 1,500,000 | T394 B-2, Actions `tv14-t367-crm-8be775d`: adopt T367 CRM acquisition price; baseline remains 15,000,000. |
| `tech.families[crm].stars[*].weeklyFeeVnd` | 30,000 / 60,000 / 120,000 | T394 B-2, Actions `tv14-t367-crm-8be775d`: T367 fees for 1★ / 2★ / 3★; baseline remains 300,000 / 600,000 / 1,200,000. |
| `channels.onlineChannels[D2C].setupVnd` | 20_000_000 | GDD §4.12/§15: web setup payment. |
| `channels.onlineChannels[D2C].buildDays` | 7 days | GDD §4.12/§15: activates the week after opening is locked. |
| `channels.onlineChannels[D2C].weeklyFixedVnd` | 2_000_000 | GDD §4.12/§15: recurring D2C fixed expense. |
| `channels.onlineChannels[D2C].paymentFeeBps` | 200 bps | GDD §4.12/§15: payment fee seed, separate from marketplace commission. |
| `channels.onlineChannels[D2C].prepaidSettlementDays` | 2 days | GDD §4.12/§15: prepaid cash settlement delay. |
| `onlineReach[*].reachBps` (industrial PLANNED) | 600 bps | GDD §4.12/§15 game assumption seed, pending calibration; uniformly applied to eligible categories/cohorts. |
| `onlineReach[*].reachBps` (residential PLANNED) | 1200 bps | GDD §4.12/§15 game assumption seed, pending calibration; uniformly applied to eligible categories/cohorts. |
| `onlineReach[*].reachBps` (central_market PLANNED) | 900 bps | game assumption — intermediate adoption between industrial and residential; walk-in market shoppers still dominate. |
| `onlineReach[*].reachBps` (new_urban PLANNED) | 1600 bps | game assumption — digitally inclined apartment/young-family catchment; modest premium over residential, not survey evidence. |
| `onlineReach[*].reachBps` (suburban PLANNED) | 400 bps | game assumption — lower access than industrial because of a dispersed catchment and parcel friction, not measured internet penetration. |
| `onlineReach[*].reachBps` (IMMEDIATE_USE or category without an eligible SKU) | 0 bps | GDD §4.12 immediate-use exclusion; game assumption makes disabled-category reach explicitly zero rather than omitting the row. |

Activation is contract state, not a new content field: GDD build durations and `RetailSiteStateSchema`/`OnlineChannelStateSchema` imply site/D2C `activationWeek = signed/openedWeek + 1`, marketplace `activationWeek = openedWeek`. The contract permits final-week commitments to record activation at week 53; this does not extend a 52-week match. No absolute activation week is invented in the seed catalogue.

### Explicit unresolved economics — null means to measure, never free

The contract's nullable fields retain every unknown. The GDD's combined packing/shipping worked example is **not** a reusable tariff, and research §7's carrier quotations do not determine the seller's shipping share. No null below may silently become zero or a claim that online unit economics were calibrated.

| Field | Value / status | Source / reason |
|---|---|---|
| `channels.onlineChannels[MARKETPLACE].weeklyFixedVnd` | null — to measure | GDD specifies zero setup but no recurring marketplace fixed-cost schedule. |
| `channels.onlineChannels[MARKETPLACE].fulfilment.packingPerOrderVnd` | null — to measure | GDD lists packing, but does not price it separately from shipping. |
| `channels.onlineChannels[MARKETPLACE].fulfilment.sellerShippingPerOrderVnd` | null — to measure | GDD requires the seller's shipping share; parcel-rate research does not specify that share or basket weight. |
| `channels.onlineChannels[MARKETPLACE].fulfilment.returnHandlingPerOrderVnd` | null — to measure | GDD charges return handling without a tariff. |
| `channels.onlineChannels[MARKETPLACE].fulfilment.returnRateBps` | null — to measure | GDD supplies no observed return-rate seed. |
| `channels.onlineChannels[MARKETPLACE].fulfilment.returnDelayDays` | null — to measure | GDD returns inventory to the warehouse without a numeric delay. |
| `channels.onlineChannels[MARKETPLACE].fulfilment.newCustomerMarketingPerOrderVnd` | null — to measure | GDD says platform traffic is shared but does not establish a per-new-order marketing expense, including whether it is zero. |
| `channels.onlineChannels[MARKETPLACE].fulfilment.deliveryDays` | null — to measure | GDD allows 1–3 days; no single route/channel delay is selected or fitted. |
| `channels.onlineChannels[D2C].fulfilment.packingPerOrderVnd` | null — to measure | GDD lists packing, but does not split its worked-example combined cost. |
| `channels.onlineChannels[D2C].fulfilment.sellerShippingPerOrderVnd` | null — to measure | GDD makes the seller pay full shipping; basket weight, route and applicable tariff remain unknown. |
| `channels.onlineChannels[D2C].fulfilment.returnHandlingPerOrderVnd` | null — to measure | GDD requires a handling charge but supplies no tariff. |
| `channels.onlineChannels[D2C].fulfilment.returnRateBps` | null — to measure | GDD supplies no observed return-rate seed. |
| `channels.onlineChannels[D2C].fulfilment.returnDelayDays` | null — to measure | GDD supplies no warehouse-return transit delay. |
| `channels.onlineChannels[D2C].fulfilment.newCustomerMarketingPerOrderVnd` | null — to measure | GDD worked-example marketing cost is not an actual acquisition schedule. |
| `channels.onlineChannels[D2C].fulfilment.deliveryDays` | null — to measure | GDD allows 1–3 days, not a calibrated universal delivery delay. |
| `channels.onlineChannels[D2C].cod.refusalBps` | null — to measure | GDD says COD can be refused without selecting a refusal rate. |
| `channels.onlineChannels[D2C].cod.settlementDaysAfterDelivery` | null — to measure | GDD says COD cash arrives after delivery without specifying the remittance lag. |

Known limits: no fitted delivery-wait utility penalty, category-specific reach, D2C acquisition/returning-customer model, cold-equipment cost split, or supplier/route tariff is introduced. The assembled Beta map/goods/cohort catalogue is still another owner's responsibility; tests use a clearly test-only full-size fixture and do not assert its economics as calibration. Coordinator wiring must keep hidden reach out of public projections and treat unresolved economics as unresolved, not free.

## Beta: Disruption cards, hazards and insurance seed data

T239 owns `packages/content/src/beta-risk.ts`. All values are **game seeds, not measured real-world probabilities or vendor efficacy**. Sources: [risk draft](content-beta/risk.md), [GDD v1.3](Thuong_Chien_Online_GDD_TDD_v1.3_Final.md) §7.3–7.5, §8.4 and §15, and [S4 decisions](content-beta/decisions.md). `betaRisk` parses with the existing `RiskContentSchema`; `betaRiskScenarioRules` is integration metadata, **not an extra ContentSchema field**. It retains known rules missing from that frozen contract. `riskToMeasure` is a separate unresolved-input register, never a numeric default. Schema validity does not establish playability or completed calibration.

### Numeric seeds — one field/value per row

Paths use catalogue ids instead of array indices; other arrays use zero-based indices. Money is integer VND, effects/probabilities are bps, and rounds are match weeks. Fractional expected event counts are statistical targets, not money, units or weekly probabilities.

| Field | Value | Source / reason |
|---|---|---|
| `betaRisk.cards.channel_jam.costVnd` | `6000000` | GDD §7.5, §15:1542 — fixed card price. |
| `betaRisk.cards.channel_jam.recoveryFeeVnd` | `12000000` | GDD §7.5, §15:1542 — separate recovery fee, not lost revenue; ×3 by T388 (B-8 grid 4, Kaggle 4f0c5b6). |
| `betaRisk.cards.channel_jam.days` | `2` | GDD §7.5, §15:1542 — digital-channel interruption days. |
| `betaRisk.cards.channel_jam.throughputCutBps` | `6000` | GDD §7.5, §15:1542 — affected digital throughput reduction. |
| `betaRisk.cards.web_break.costVnd` | `6000000` | GDD §7.5, §15:1543 — fixed card price. |
| `betaRisk.cards.web_break.recoveryFeeVnd` | `12000000` | GDD §7.5, §15:1543 — separate recovery fee; ×3 by T388 (B-8 grid 4, Kaggle 4f0c5b6). |
| `betaRisk.cards.web_break.days` | `2` | GDD §7.5, §15:1543 — no new D2C web orders during interruption. |
| `betaRisk.cards.malware.costVnd` | `8000000` | GDD §7.5, §15:1544 — fixed card price. |
| `betaRisk.cards.malware.recoveryFeeVnd` | `18000000` | GDD §7.5, §15:1544 — separate recovery fee; ×3 by T388 (B-8 grid 4, Kaggle 4f0c5b6). |
| `betaRisk.cards.malware.days` | `3` | GDD §7.5, §15:1544 — affected processing days. |
| `betaRisk.cards.malware.capacityCutBps` | `5000` | GDD §7.5, §15:1544 — admin/warehouse order-processing reduction. |
| `betaRisk.cards.data_lock.costVnd` | `12000000` | GDD §7.5, §15:1545 — fixed card price. |
| `betaRisk.cards.data_lock.recoveryFeeVnd` | `30000000` | GDD §7.5, §15:1545 — separate recovery fee; ×3 by T388 (B-8 grid 4, Kaggle 4f0c5b6). |
| `betaRisk.cards.data_lock.days` | `3` | GDD §7.5, §15:1545 — manual-mode days. |
| `betaRisk.disruption.enabledFromRound` | `8` | GDD §7.5, §15:1531 — card unlock. |
| `betaRisk.disruption.baseSuccessBps` | `7000` | GDD §7.5, §15:1533 — before correct-type prevention. |
| `betaRisk.disruption.attackerCooldownRounds` | `3` | GDD §7.5, §15:1534 — minimum spacing between charged attempts. |
| `betaRisk.disruption.attackerSpendCapBpsOfOpeningCash` | `1000` | GDD §7.5, S4 decision — 10% of start-of-this-round cash, **not match-start cash**. |
| `betaRisk.disruption.targetShieldRounds` | `2` | GDD §7.5, §15:1536 — protection after a successful incident; integration must preserve contract shield timing. |
| `betaRisk.disruption.maxImpactIncidentsPerTargetPerRound` | `1` | GDD §7.5, §15:1537 — excess targeting refunded before additional impact. |
| `betaRisk.disruption.impactCapBpsOfAffectedWeeklyVolume` | `2500` | GDD §7.5, §15:1538 — affected operational bucket, not all company output. |
| `betaRisk.disruption.trace.baseBps` | `1000` | GDD §7.5, §15:1539 — base trace probability. |
| `betaRisk.disruption.trace.socBpsByStar.0` | `3000` | GDD §7.5, §15:1539 — target SOC at first star. |
| `betaRisk.disruption.trace.socBpsByStar.1` | `5000` | GDD §7.5, §15:1539 — target SOC at second star. |
| `betaRisk.disruption.trace.socBpsByStar.2` | `7000` | GDD §7.5, §15:1539 — target SOC at third star. |
| `betaRisk.disruption.trace.fineMultiplier` | `3` | GDD §7.5, §15:1539 — card-cost multiplier paid to system, not victim. |
| `betaRisk.disruption.trace.trustPenaltyRounds` | `2` | GDD §7.5, §15:1539 — dealer penalty applies in weeks +1/+2 after a successful traced card; T326 rules out failed-card trust penalties. |
| `anPhuBeta.traceTrustPenaltyBps` | `2000` | T326 coordinator ruling: −20% GT reorder packs is a visible but non-blocking dealer-confidence cost for two weeks; game assumption **to measure**, not shopper loyalty or measured elasticity. |
| `betaRisk.cyber.totalWeeklyBaseHazardBps` | `15` | GDD §7.3–7.4, §15:1527 — TOTAL hazard per exposed company-week, never per threat. |
| `betaRisk.cyber.exposureMultiplierBps.0` | `5000` | GDD §7.3 — lower exposure multiplier bound. |
| `betaRisk.cyber.exposureMultiplierBps.1` | `20000` | GDD §7.3 — upper exposure multiplier bound. |
| `betaRisk.cyber.earlyProtectionRounds` | `3` | GDD §7.3, §15:1528 — no destructive background incidents during opening rounds. |
| `betaRisk.cyber.majorIncidentCooldownRounds` | `4` | GDD §7.3, §15:1529 — major damaging background-event spacing. |
| `betaRisk.cyber.weeklyCapacityLossCapBps` | `3000` | GDD §7.3 — maximum unprotected weekly capacity loss. |
| `betaRisk.cyber.directLossCapBpsOfPositiveEquity` | `500` | game assumption — existing T204 contract selects a 5% positive-equity ceiling from GDD §7.3's proposed alternatives; this is a ceiling, not a measured loss rate or proof of strict <5%. |
| `betaRisk.cyber.directLossCapBpsOfOpeningCash` | `3000` | game assumption — existing T204 contract also retains GDD §7.3's 30% start-of-week cash ceiling; do not treat the two ceilings as additive budgets. |
| `betaRisk.hazards.events.storm_flood.days.0` | `2` | GDD §8.4, §15:1556 — shortest storm duration. |
| `betaRisk.hazards.events.storm_flood.days.1` | `4` | GDD §8.4, §15:1556 — longest storm duration. |
| `betaRisk.hazards.events.storm_flood.routeCapacityCutBps` | `5000` | GDD §8.4, §15:1556 — exposed-route capacity reduction. |
| `betaRisk.hazards.events.warehouse_flood.inventoryLossCapBps` | `1500` | GDD §8.4, §15:1557 — warehouse inventory-value ceiling, not guaranteed loss. |
| `betaRisk.hazards.events.power_outage.days.0` | `1` | GDD §8.4, §15:1558 — shortest power outage. |
| `betaRisk.hazards.events.power_outage.days.1` | `2` | GDD §8.4, §15:1558 — longest power outage. |
| `betaRisk.hazards.events.datacenter_outage.days.0` | `1` | GDD §8.4, §15:1559 — shortest manual-mode duration. |
| `betaRisk.hazards.events.datacenter_outage.days.1` | `3` | GDD §8.4, §15:1559 — longest manual-mode duration. |
| `betaRisk.hazards.events.datacenter_outage.orderCapacityCutBps` | `4000` | GDD §8.4, §15:1559 — order-processing capacity reduction. |
| `betaRisk.hazards.seasonWindowRounds` | `6` | GDD §8.4, §15:1548 — public season-window length. |
| `betaRisk.hazards.seasonEveryRounds` | `26` | GDD §8.4, §15:1549 — one window per block; calendar placement is not selected here. |
| `betaRisk.hazards.warningLeadRounds` | `1` | GDD §8.4, §15:1550 — warning lead time. |
| `betaRisk.hazards.warningHitBps` | `7000` | GDD §8.4, §15:1551 — warning precision, not weekly hazard or detection sensitivity. |
| `betaRisk.hazards.earlyProtectionRounds` | `3` | GDD §8.4, §15:1552 — natural-disaster protection. |
| `betaRisk.hazards.majorEventCooldownRounds` | `4` | GDD §8.4, §15:1553 — company-level major-event spacing. |
| `betaRisk.hazards.directLossCapBpsOfPositiveEquity` | `1000` | GDD §8.4, §15:1554 — direct-loss ceiling; contract uses positive equity, not an invented negative loss. |
| `betaRisk.insurance.weeklyPremiumBpsOfAverageInventory` | `30` | GDD §8.4, §15:1560 — average inventory cost premium per week. |
| `betaRisk.insurance.payoutBpsOfLostCost` | `8000` | GDD §8.4, §15:1560 — share of eligible lost inventory cost, never lost sales. |
| `betaRisk.insurance.payoutDelayDays` | `14` | GDD §8.4, §15:1560 — delayed settlement. |
| `betaRiskScenarioRules.insurance.activationDelayRounds` | `1` | S4 decision — enrolment takes effect next week, no retroactive coverage. |
| `betaRiskScenarioRules.insurance.requiredErpStars` | `0` | GDD §8.4 — basic manual ERP action; no paid software prerequisite. |
| `betaRiskScenarioRules.hazards.shortMatch.matchWeeks` | `12` | GDD §8.4 — fast-test scenario format, not default player setup. |
| `betaRiskScenarioRules.hazards.shortMatch.eventCount` | `1` | GDD §8.4 — exactly one event only if the optional scenario is enabled. |
| `betaRiskScenarioRules.hazards.shortMatch.eventRoundRange.0` | `5` | GDD §8.4 — earliest short-scenario event round. |
| `betaRiskScenarioRules.hazards.shortMatch.eventRoundRange.1` | `10` | GDD §8.4 — latest short-scenario event round. |
| `betaRiskScenarioRules.hazards.expectedEvents.0.matchWeeks` | `26` | GDD §8.4 — medium-match target horizon. |
| `betaRiskScenarioRules.hazards.expectedEvents.0.range.0` | `1` | GDD §8.4 — lower expected event-count target. |
| `betaRiskScenarioRules.hazards.expectedEvents.0.range.1` | `1.5` | GDD §8.4 — upper expected count, not a fabricated weekly rate. |
| `betaRiskScenarioRules.hazards.expectedEvents.1.matchWeeks` | `52` | GDD §8.4 — full Beta horizon. |
| `betaRiskScenarioRules.hazards.expectedEvents.1.range.0` | `2` | GDD §8.4 — lower expected event-count target. |
| `betaRiskScenarioRules.hazards.expectedEvents.1.range.1` | `3` | GDD §8.4 — upper expected event-count target. |

### Catalogue labels, eligibility and typed counters

- Card and hazard ids exactly preserve GDD §15. Vietnamese display names describe abstract simulation incidents, not real attack instructions. `malware` uses the public label “Sự cố máy trạm” (game assumption: neutral incident wording, same mechanics). No vendor or marketplace identity is needed in these public fields.
- GDD §7.5: `channel_jam.needs=digital_order_channel` means D2C or a paid DMS order portal; `web_break.needs=d2c_web` means D2C only and `stopsNewOrders=true`; `malware.needs=any` covers all business workstations; `data_lock.needs=vendor_app` needs at least one paid vendor app and sets `manualMode=true`, `disablesAutomation=true`.
- GDD §7.4–7.5 and existing typed counter contract: channel jam uses Anti-DDoS impact and Cloud recovery; web disruption uses WAF prevention and SOC/SIEM recovery; malware uses EDR prevention, SOC/SIEM recovery, Backup/DR impact; data lock uses EDR prevention and Backup/DR recovery. These are family relationships, **not invented effect coefficients**. Backup's malware data protection must not reduce warehouse/admin throughput. For data lock, recovery represents reduced manual-mode downtime once, not an additional impact multiplier. Cloud's coefficient remains `to measure`; it cannot borrow an infrastructure-cost discount as recovery efficacy.
- GDD §8.4: `warehouse_flood.scope=WAREHOUSE`; `power_outage.scope=REGION`, `affectsStorage=[chilled,frozen]`; `datacenter_outage.scope=COMPANY`, `needs=vendor_app`, `manualMode=true`, `disablesAutomation=true`, `stopsNewD2cOrders=true`. `storm_flood.scope=REGION` is a **game assumption**: choose the regional form explicitly allowed by the GDD; route-only scheduling remains an integration concern, not a duplicate catalogue id.
- GDD §8.4: insurance `coveredHazardIds=[warehouse_flood,power_outage]`, `coversLostRevenue=false`; `hazards.tutorialEnabled=false`, `shortMatch.optionalScenario=true`. S4 decision: `cardSpendCashBasis=start_of_round`. User decision U06 overrides the GDD's deferred human PvP: full-length Beta permits human card opponents; Tutorial/Casual retain the Peace switch for hazards/cards. No match-setting default is silently enabled by importing this catalogue.

### Explicit measurement register and integration limits

Every entry below is exported in `riskToMeasure` with the literal value `to measure`. Missing numbers are not zero, unlimited, evenly distributed or inferred from expected totals. GDD/draft references explain why each is unresolved.

| Field | Value | Reason |
|---|---|---|
| `riskToMeasure.hazardWeeklyProbabilitiesAndTypeWeights` | `to measure` | GDD §8.4 supplies expected totals only; per-week/type rates are absent. |
| `riskToMeasure.seasonCalendarPlacementAndRegionRouteWeights` | `to measure` | GDD §8.4 does not locate windows or select regional/route odds. |
| `riskToMeasure.warningFalseNegativesAndRegionalBands` | `to measure` | GDD §8.4 warning precision does not specify recall or band thresholds. |
| `riskToMeasure.stormOutletClosureAndPantryWalletEffects` | `to measure` | GDD §8.4 supplies qualitative closure, stockpiling and wallet effects only. |
| `riskToMeasure.warehouseFloodDamageDistributionAndDuration` | `to measure` | GDD §8.4 gives a loss ceiling, not loss distribution/duration. |
| `riskToMeasure.elevatedStorageCostAndEffect` | `to measure` | GDD §8.4 response has no price/effect seed. |
| `riskToMeasure.powerSpoilagePerHourAndLostTradingHours` | `to measure` | GDD §8.4 does not quantify spoilage or store hours. |
| `riskToMeasure.generatorCostFuelAndCapacity` | `to measure` | GDD §8.4 generator economics absent. |
| `riskToMeasure.datacenterRateRecoveryFeeAndStormWindowEligibility` | `to measure` | GDD §8.4 does not specify frequency, separate fee or season restriction. |
| `riskToMeasure.cloudRecoveryCoefficientAndSecondaryCounterScopes` | `to measure` | GDD §7.4–7.5/§8.4 secondary relationships do not fully specify typed effects; Cloud catalogue only supplies infrastructure-cost savings. |
| `riskToMeasure.cyberExposureFunctionAndEligibleThreatWeights` | `to measure` | GDD §7.3 gives bounds, not exposure function or allocation weights. |
| `riskToMeasure.cyberOutageFeesAndImpactDistribution` | `to measure` | GDD §7.3 ordinary outage description does not quantify per-threat losses/fees. |
| `riskToMeasure.publicDefenseBandThresholds` | `to measure` | GDD §7.5 thin/medium/thick count/star cutoffs absent. |
| `riskToMeasure.traceTrustPenaltyMagnitude` | `to measure` | T326 seeds optional top-level `Content.traceTrustPenaltyBps = 2000` in an-phu-beta; duration comes from GDD §7.5. GT supplier orders are multiplied by 8000/10000 after normal allocation/caps, floored to whole packs, without reallocating withheld packs; absent/zero field preserves legacy behavior. Magnitude still needs calibration. |
| `riskToMeasure.npcAggressionDefenseBandAndCashBufferFunctions` | `to measure` | GDD §7.5 supplies a score shape but no numeric policy functions. |
| `riskToMeasure.insuranceAverageInventorySampling` | `to measure` | GDD §8.4 does not choose averaging samples; existing contracts floor integer premium/payout calculations. |
| `riskToMeasure.insuranceDeductibleVnd` | `to measure` | S4 decision/GDD §8.4 leave deductible unresolved, not zero. |
| `riskToMeasure.insurancePayoutCeilingVnd` | `to measure` | S4 decision/GDD §8.4 leave ceiling unresolved, not unlimited. |
| `riskToMeasure.insuranceLapseAndCancellation` | `to measure` | S4 fixes activation only; renewal, nonpayment and cancellation semantics remain unspecified. |
| `riskToMeasure.lossClaimAndCashReservationOrder` | `to measure` | GDD §7.4/§8.4 prohibit double loss but do not fully order overlapping loss caps, obligations and claims. |
| `riskToMeasure.modeAndLengthDefaults` | `to measure` | U06 fixes full-length PvP permission, not every mode/length's risk defaults. |
| `riskToMeasure.webInFlightOrders` | `to measure` | GDD §7.5 stops new web orders but does not resolve already accepted orders. |

Existing callers to preserve: `ContentSchema` and `fixtureBetaContent`, card resolution (`risk/cards.ts`), background incidents (`risk/cyber.ts`), hazards (`risk/hazards.ts`), and their contract/engine fixtures. T239 changes none of them, no legacy content, no exports or package versions. Coordinator wiring must consume the sidecars deliberately, validate any promoted metadata at its trust boundary, and preserve old-save behavior. Insurance enrolment timing is a known next-week rule, **not** an unresolved threshold. Scheduling, claim handling, cross-system financial-cap ordering, secondary effect activation and balancing require their owners; this seed-only validation is not end-to-end engine proof.

## Beta: T253 content version `an-phu-beta` (joins every Beta fragment)

`packages/content/src/an-phu-beta.ts` builds one `ContentSchema`-valid content from the fragments (`beta-regions`, `beta-industries-01-10`, `beta-industries-11-20`, `beta-channels`, `beta-risk`, `beta-tech`) plus `an-phu-m1` (roles, seasons, events, event rules). It is registered in the loader next to `an-phu-m1`, which is unchanged. Counts: 5 regions (all open), 12 clusters, 60 outlets, 20 categories, 60 SKUs, 60 suppliers, 14 cohorts, 560 online-reach rows, 35 seasons, 9 events. Every number below is a **game assumption** unless a source is named; none is measured. `betaToMeasure` (exported) lists each input still at a default; the keys are repeated here so the test can prove they are documented.

### Demand, budgets and wallets (hidden cohorts)

| Field | Value / rule | Source and reason |
|---|---|---|
| `cohorts.*.weeklyDemandUnits[Cxx]` | `round(sum over the category's SKUs of f x standardUnits x eligibleShare x fit)` per region | Compatibility field only: kept for legacy category consumers/API needs; not authoritative demand for Beta v3. T262d C01 = 16 industrial/residential (20 central, 16 new urban, 12 suburban), formerly 8 industrial/residential; C07 = 6 industrial / 4 residential, C06 = 4 / 5 retain prior values. C01's frequency change is a game assumption, to measure, motivated by coverage `suburban-C01` −50M. |
| `cohorts.*.weeklyDemandByGroupMilliUnits[groupId]` | `round(1000 x cohort.count x sum within group of f x standardUnits x eligibleShare x fit)` | F11 #6/#8 approved optional representation: TOTAL cohort weekly expected milli-standard-units, eligibility and regional fit included once, summed across households before rounding once per group. All actual groups are populated from demandRows using V01 §§5–6 / V02 §5. All cohorts of a region share the same rates (not M1 gate/dorm differences). V3 schedules whole units per group with deterministic fractional carry; absent map retains legacy equal splitting. T262d residential C20 is 1.65 toilet rolls / 39.6 facial sheets / 11 kitchen sheets per household before cohort aggregation (frequency ×1.1, to measure; coverage `suburban-C20` 322M / `central_market-C20` 443M); industrial C14 is 0.7425 units (0.3375 dumplings + 0.18 spring rolls + 0.225 fish balls) and C07 is 6.4 meals, not 1 and 6. |
| `cohorts.*.weeklyEnvelopeVnd[C01..C10]` | V01 section 5 vectors, per region | Copied. |
| `cohorts.*.weeklyEnvelopeVnd[C11..C20]` | per use group `ceil(1.2 x sum f x fit x shelf price)` to 1000 VND, weighted by the eligible share | V02 section 5 formula with current T262d frequencies (to measure, coverage `new_urban-C19` 60M / `residential-C19` 2127M). C16 residential remains 67000; C19 residential is now 12000, not the historical 24000: `ceil(0.06 * ceil(1.2 * 0.25 * 172800 / 1000) * 1000 + 0.09 * ceil(1.2 * 0.175 * 388800 / 1000) * 1000 + 0.15 * ceil(1.2 * 0.25 * 32400 / 1000) * 1000)` = `3120 + 7380 + 1500`. Envelopes and summed wallets recompute; they are not extra grants or independent tuning. |
| `cohorts.*.weeklyWalletVnd` | sum of that cohort's envelopes | Game assumption: no flexible money above the envelopes. Key `walletFlexibleHeadroomAndMaxTransaction`: headroom and `maxTransactionVnd` (absent) are to measure. Limit: budget-up seasons cannot raise spend under `logit-v3` until headroom exists. |
| `cohorts.*.priceSensitivityBps` | 100000 | M1 general beta 10. |
| `priceSensitivityByCategoryBps` C01-C10 | fragment `cohortOverrides` | Copied. |
| `priceSensitivityByCategoryBps` C11-C20 | 100000 (C11-13, C16, C17, C20), 90000 (C14, C15), 80000 (C18, C19) | V02 §5 category fallback. F11 #10 stores C12-03 `priceSensitivityBps=80000` on the SKU; v3 prefers it to cohort/category beta. No other SKU differs explicitly from its category beta in V01/V02. |
| `categories.*.publicProfile.regionFit` | HIGH if the region's demand is at least 1.1 x residential, LOW if at most 0.85 x, else MID | One public rule for all 20 industries; M1 labels were hand-set. `buyingPattern` is short text from the V01/V02 occasions, no numbers. |

### Market model inputs for `logit-v3` (hidden)

| Field | Value | Source and reason |
|---|---|---|
| `outletMarkupBps` | C01-C10 fragment; C11 2000, C12 2000, C13 2000, C14 2000, C15 2500, C16 1800, C17 1800, C18 2500, C19 2000, C20 1800 | V02 §3 category fallback. F11 #10 stores C12-03 `outletMarkupBps=2500` on the SKU, producing 224000 x 1.25 = 280000 VND rather than 268800; everyday biscuits/candy retain 2000. No other SKU differs explicitly from its category markup in V01/V02. V3 reorder consumes the override; initial setup shelf generation must also prefer it (request below). |
| `noBuyWeightBps` | C01 12000, C06 10000, C07 2500, C16 2500 (M1 tuned); every other category 2500 | Key `noBuyWeightC02toC05C07toC20`: 2500 is M1's T56 starting value (w0 = 0.25, 20 percent no-buy at reference price), the only value with a written reason. |
| `supplierBetaBps` | C01–C20: 60000 (β = 6) | T262g supersedes Beta's inherited C01 30000 / C07 10000 / others 25000; common two-seller contribution guard, game assumption **to measure** (`supplierBetaAllCategories`). See the T262g derivation below; M1 remains unchanged. |
| `substitution` (same / other outlet / defer / abandon) | C01 55/30/5/10, C07 45/31/15/9, C06 40/30/10/20, C16 40/35/20/5 percent (GDD 4.13); `maxDeferralDays` 7 | The four rows are the GDD's. Other categories take the row of their closest seeded analogue (C02 from C01; C03, C04, C05, C08-C13 from C07; C14, C15 from C06; C17-C20 from C16). C07 is the only row with a literature source. `maxDeferralDays` = 7 (one simulated week) has no source. Key `stockoutBranchesOutsideFourSeedCategoriesAndDeferralDays`. |
| `pantry` | C01 1 week, C07 2 weeks, C16 3 weeks, capacity = weeks x residential weekly units, decay 0; C06 off; no other category | GDD 4.13 gives only the labels medium / high / very high / off. The week counts are an ordinal reading of those labels. Key `pantryNumbersAndUnlabelledCategories`. |
| `regions.*.storeChoiceLambdaBps` | industrial 8000, residential 6000 (GDD 4.13); new regions 7000 | New regions use the mean of the two GDD values. `distancePenaltyBps` 0 (no distance effect). Key `storeChoiceLambdaNewRegionsAndDistancePenalty`. |
| `substitutions` (cross-use edges) | none | V01/V02 forbid automatic cross-use substitution (instant vs ground coffee, nut vs cow milk, diapers vs wipes, ...). Key `crossUseSubstitutionEdges`. |
| `localSupply` (240 rows) | `priceBps` 8000 (residential C01 8500, C06 8700 as in M1 T57/T78); `dailyPacksPerSku = round(share x 0.8 x D / (7n) x sum(1/units) / n)` with `share = region public localSupply rank / 150` | M1 T56 formula (share 1/3) times M1 T57's 0.7 calibration gives 7/30 at rank 35 (M1 industrial), which equals rank/150; the rank is the region's public local-supply trait. Industrial C01 supply now depends on T262d's new rounded category demand 16 (formerly 8); recompute per cluster from its cohorts rather than retaining the old fixed 356 = 4 x M1's 89 illustration. The frequency and its derived supply change are to measure, motivated by coverage `suburban-C01` −50M; local-supply ranks/prices and the heuristic itself are unchanged. Zero rows are dropped. Key `localSupplyShareAndPrice`. Heuristic only, not a measured supply. |

### Calendar and events

Seasons = the four C01-C10 fragment seasons, plus (assumptions from V02 section 7): C11-C20 year-end budget +10 percent (weeks 47-3); demand +15 percent in weeks 47-3 and -15 percent in weeks 4-6 for C11, C12, C14, C16, C20; C17 +10 / -10 percent; M1's 26 industrial pre-pay and pay-week budget seasons (weeks 3-52). M1's four category-wide seasons are not copied (the fragment versions replace them, no double effect). F11 #11 is an explicitly allowed known limit (`useGroupSeasonCalendarIntegration`): C04 stays neutral 10000 for everyday and gift tea instead of 11000/13000 in weeks 47→3 and 9000/7000 in weeks 4–6. C12-03 inherits everyday-snack 11500/8500 instead of gift 15000/5000 in those windows. All are neutral in week 46; the intended distinct profiles begin in week 47, include week 3, and switch at week 4. Fixing this requires both group-scoped season targets and authoritative calendar week of year at the market seam, respecting scenario start/year wrap. Do not infer calendar week from absolute match day, and do not stack the C12 category multiplier on a new gift profile. Beta is not disabled while this exception remains. Events are M1's nine types; any event whose M1 scope included the residential region now covers all five regions, categories unchanged, so only C01, C06, C07, C16 react (key `eventsOutsideFourSeedCategories`); `eventRules`, `scenarioStarts` and `modifierClampBps` are M1's.

### Other sections

| Field | Value | Source and reason |
|---|---|---|
| `startingCashVnd`, `startingWarehouseCapacityUnits`, workforce | 500,000,000; 24,000; 2 sales / 2 warehouse / 1 admin | Cash and workforce follow GDD section 15. Warehouse is a game assumption **to measure until G2 Beta passes**: Beta has 18,400 industrial households, 4× M1's 4,600; R15 measured 24,000 versus 12,000 units improving service-player fill from 38.3% to 51.8% in one industrial-C01 seed, still below the 60% floor. |
| `roles` | M1 roles with wages x2 | The regional wage fields override them; x2 follows the T252 rule that the legacy baseline grows with coverage. `dailyCapacity` and `logisticsPerPackVnd` (100) stay M1's; both are to measure per route and cold chain (key `logisticsPerPackAndRoleCapacity`). |
| `startingInventory` (60 lots) | One common cost-value target 17,280,000 VND; per-category quantities floored by pack weights `f x sum(regional households x eligible share)`; costs = cheapest supplier offers; expiry = catalogue shelf life | F11 #7 implements GDD §4.6 asset normalization without changing the common 500M cash. T262d supplier-cost changes make C07, not C01, the least costly weighted 6000-capacity basket: `6000 * (5*2160 + 2*5760 + 3600) / (5 + 2 + 2) = 17,280,000`. Floor each SKU quantity at this target, preserving pack mix and keeping capacity ≤6000. Each category's value is ≤target and shortfall is strictly less than the sum of its three pack costs; cross-category spread is bounded by the largest such remainder. Fractions use BigInt weights on common denominator 1200 (formerly 600) to exactly represent T262d C17-01 frequency 0.1625. Derived examples: C01 2822/940/313 packs; C10 212/212/84 at 15072/37680/71592 VND cost, total 17,197,152 VND. These are recomputed quantities, not new assets; supplier changes are to measure with coverage `industrial-C07` 10M / `new_urban-C07` 112M and losing C10 rows as their motivation. Calibration of the chosen target, not normalization itself, remains to measure (`openingInventoryTargetBalance`). Cold/fresh starting goods still spoil quickly. |
| `openingGtCoverDays` | 14, **to measure** | T302: GDD §4.10's 14-day outlet cover replaces one-pack cold-start trials only for opted-in content, bounded by real stock, shelf and credit; the shared baseline estimate and equal-outlet/catalogue assumptions are documented in [opening-gt.md](content-beta/opening-gt.md). Equal cost-value opening assets are unchanged. |
| `scoringTargets` | equity 1,000,000,000; cumulative profit 500,000,000; market share 1250 bps | GDD 8.3 says "calibrated at S0 from headless seeds" and gives no number. Placeholders: 2 x and 1 x the opening cash, and a fair 1/8 share of eight companies. Key `scoringTargets`. |
| `scoringV2SeatPar` | `scoringV2.seatPar`: 291 rows (97 offered seats × occupancy 1/2/3), mean 52-week profit of utility-v3 NPCs pinned to the seat; `costOfCapitalBps` 1000 | PO ruling 2026-12-04 (scoring v2, `docs/design/scoring-options.md`). Mean of `seat-par` seeds 1–4 at bffa69b (T381; seed 1 measured in T376, after T372 pruned online orders so every 52-week match finishes), source `docs/content-beta/seat-par-bffa69b.csv`; 16 cells are negative after 4 seeds (crowded suburban seats, industrial-C04, central_market-C14 at 2–3); the 858f06f table had 36, every C15 seat alone among them, scored by differential with a starting-cash floor (T316b). One seed per cell: re-measure with more seeds and on every content release. Key `scoringV2SeatPar`. |
| `sector.profiles` | handling, network from the GDD `category_profiles`; the buyer group equals the network | The engine's near switch needs storage, network and buyer group all equal; GDD 4.7 defines near as same storage and same network (C01 to C02), so the buyer group is set to the network. Fees and times are GDD section 15. |
| `research` | 4 / 12 / 52 weeks, forecast minimum 4 | decisions.md (DWH). |
| `finance` | T262c: 3 loan offers, 15-day cash-price credit terms for all 60 suppliers | Game assumptions, **to measure** (`loanOffersAndSupplierCreditTerms`); see the T262c section below for numbers, missing research anchors and no-arbitrage proof. Warehouse offers are separately approved in T318 below. |
| `erpAssetOffers` | T318: two global warehouse offers, all values **to measure** | Coordinator-approved optional schema supersedes T262c's blocked-offer limit; no regional rent reduction or depreciation is implied. |
| `erpAssetOffers[beta_warehouse_6000].warehouseCapacityUnits` | 6,000 | T318 example; one quarter of the existing Beta 24,000-unit warehouse; **to measure**. |
| `erpAssetOffers[beta_warehouse_6000].costVnd` | 27,300,000 | `2,100,000 industrial weekly rent × (6,000 / 24,000) × 52 weeks`; one Beta year of proportional rent is an uncalibrated capex anchor, **to measure**. |
| `erpAssetOffers[beta_warehouse_6000].resaleBps` | 6,000 | T318's 60% fallback, GDD has no warehouse resale override; applied to actual discounted payment, **to measure**. |
| `erpAssetOffers[beta_warehouse_12000].warehouseCapacityUnits` | 12,000 | T318 example; one half of the existing Beta warehouse; **to measure**. |
| `erpAssetOffers[beta_warehouse_12000].costVnd` | 54,600,000 | `2,100,000 × (12,000 / 24,000) × 52`; same linear price per unit, **to measure**. |
| `erpAssetOffers[beta_warehouse_12000].resaleBps` | 6,000 | Same 60% actual-paid-cost fallback; buying a larger lot creates no resale advantage, **to measure**. |
| `tech`, `risk`, `channels`, `onlineReach` | `betaTech`, `betaRisk`, `createBetaChannels` | Their own sections above; F11 #9 corrects physical-pack eligibility in the channel join. |

Carried from the tech and risk fragments (unchanged defaults, see their sections): `processLossBaselineAndWarehousePickUnits`, `theftLossBaseline`, `variableFreightBaselineAndSupplierDelayDistribution`, `forecastResidualModelAndObservedHistoryAvailability`, `retentionEligibilityAndMarketingProspectsPerVnd`, `adminWorkloadUnitsAndVariableAdminLedgerBucket`, `recurringItAndDistinctDigitalInfrastructureLedgerBuckets`, `syncLatencyAndOrdinaryInfrastructureRecoveryModel`, `controllableCollectionDelayAndFractionalCarryUnits`, `eligibleFacilityInvestmentAndWarehousePickBase`, `cyberExposureCounterAndDamageRecoveryModels`, `activePolicyLimitsAndBiDiagnosticCriteria`, `applicabilityScopeToBusinessExposureMapping`, `hazardWeeklyProbabilitiesAndTypeWeights`, `seasonCalendarPlacementAndRegionRouteWeights`, `warningFalseNegativesAndRegionalBands`, `stormOutletClosureAndPantryWalletEffects`, `warehouseFloodDamageDistributionAndDuration`, `elevatedStorageCostAndEffect`, `powerSpoilagePerHourAndLostTradingHours`, `generatorCostFuelAndCapacity`, `datacenterRateRecoveryFeeAndStormWindowEligibility`, `cloudRecoveryCoefficientAndSecondaryCounterScopes`, `cyberExposureFunctionAndEligibleThreatWeights`, `cyberOutageFeesAndImpactDistribution`, `publicDefenseBandThresholds`, `traceTrustPenaltyMagnitude`, `npcAggressionDefenseBandAndCashBufferFunctions`, `insuranceAverageInventorySampling`, `insuranceDeductibleVnd`, `insurancePayoutCeilingVnd`, `insuranceLapseAndCancellation`, `lossClaimAndCashReservationOrder`, `modeAndLengthDefaults`, `webInFlightOrders`.

### Limits

F11 #6/#8 replace the Beta v3 flat mix and household rounding with the approved cohort-total group milli-unit map. V3 emits group-specific needs and retains daily fractional carry; the category compatibility field remains for old consumers/API needs and does not override this schedule. Legacy content without the map retains equal splitting; `logit-v1`/`v2` ignore the new demand/consumer-beta fields. The exact opportunity rates remain uncalibrated game assumptions, not guaranteed realized sales: budgets, transaction limits, reach, finite stock and whole-pack carry still apply. Focused regressions use every actual C20/C14/C07 group with one-unit/one-VND pack clones and no-buy zero to isolate group demand/sales conservation; they are not a full-run profitability or handling approval.

Requests outside content ownership:
- Initial shelf-price generation in `packages/sim-core/src/setup.ts` must pass `sku.outletMarkupBps ?? categoryParams?.outletMarkupBps` into `shelfPrice`; preserve the category/default fallback when absent. V3 reorder is handled by the model owner, but setup must not still give C12-03 everyday markup on opening shelves. Legacy v1/v2 replay must remain unchanged.
- F11 #11 requires coordinator-approved group-scoped seasonal effects plus authoritative calendar week (scenario start and year wrap) through the market/modifier seam; keep the explicit exception above until then, not a Beta block.
- Online occasion partitions remain outside this patch: V02 §6 planned shares C13-03/C18-01=5000 and C19-01/C19-02=9000 need an approved SKU/occasion mapping before dispatch integration. New-region online propensities also still conflict (channel seeds 900/1600/400 versus V02 800/1800/500); coordinator must select the authoritative rates. Fulfilment/COD nulls remain unresolved, never free costs.

All hidden numbers and the opening target still need coordinator Modal calibration. No golden arrays or legacy content are changed by this content patch.

## Beta: T262d seat profit spread — procurement, frequency and rent

| Register | Value | Reason / evidence boundary |
|---|---|---|
| `betaToMeasure.seatProfitSpreadProcurementFrequencyAndRent` | `to measure` | Every T262d cost, derived offer, frequency, rent and downstream demand/budget/stock/preview change is a provisional game assumption, not balance acceptance. Coverage `f08d08e` is the pre-change measurement; the coordinator must measure the new 97 offered seats against positive annual profit and 0.4×–2.5× the new all-seat median. |

Evidence for all rows is [coverage-f08d08e.md](content-beta/coverage-f08d08e.md): one 52-week match per seat, seed 1, player `service2` p100-c14, utility-v2 NPCs, events/seasons/risks off. Its measured median 795M, range −648M–3206M, ten losses and three unsupported-storage crashes remain historical measurements, not rewritten predictions. The three unsupported seats are excluded by T313, not repaired by a fictitious cost or storage grant. Category/region decomposition and linear predictions belong to `content-beta/t262d-balance.md`; no new simulation or acceptance result is asserted here. R18 motivates procurement-first repair; R19 warns against pretending frequency, expiry or nominal audience guarantees executable profit. Pack units, expiry, household counts, wages, reference wholesale/shelf prices, lead times and MOQs are unchanged.

### Changed C01–C10 procurement values and exact derived offers

Costs below are whole VND per sale pack, in SKU order -01/-02/-03 unless a single SKU is named. Existing `sup_<category>_<economy|balanced|fast>` generation remains economy = balanced ×96/100 and fast = balanced ×104/100; **all three columns are game assumptions, to measure**, with the same evidence motivation as their category row. Individual balanced provenance rows above are updated in place; unchanged historical measurements are retained.

| Category / SKU | Economy costs | Balanced costs | Fast costs | Reason tied to coverage profit rows (M VND) |
|---|---|---|---|---|
| `C02` | 5568 / 5568 / 3480 | 5800 / 5800 / 3625 | 6032 / 6032 / 3770 | To measure: balanced ratio 75% → 72.5%; central_market 297 / industrial 441 are low, with 339/340 stock-out days, so improve contribution rather than adding frequency to constrained throughput. |
| `C03-01` | 1344 | 1400 | 1456 | To measure: balanced ratio 75% → 50%; central_market −264 / new_urban −98 / residential −102, each 364 stock-out days; repair sachet contribution, not the unchanged C03-02/C03-03 costs. |
| `C04` | 25344 / 23760 / 95040 | 26400 / 24750 / 99000 | 27456 / 25740 / 102960 | To measure: balanced ratio 75% → 82.5%; new_urban 3045 / residential 2237 are upper outliers, versus suburban 758. |
| `C05` | 3360 / 17472 / 32256 | 3500 / 18200 / 33600 | 3640 / 18928 / 34944 | To measure: balanced ratio 75% → 70%; central_market 156 / new_urban 316 with 364 stock-out days favor contribution repair. |
| `C07` | 2160 / 5760 / 3600 | 2250 / 6000 / 3750 | 2340 / 6240 / 3900 | To measure: balanced ratios 75%/72%/75% → 62.5%/60%/62.5%; industrial 10 / new_urban 112 / residential 224 show low meal contribution; 364/362/326 stock-out days argue against higher frequency. |
| `C09` | 31488 / 7872 / 47232 | 32800 / 8200 / 49200 | 34112 / 8528 / 51168 | To measure: balanced ratio 75% → 82%; new_urban 2731 / residential 2207 are upper outliers, versus suburban 833. |
| `C10` | 15072 / 37680 / 71592 | 15700 / 39250 / 74575 | 16328 / 40820 / 77558 | To measure: balanced ratio 94% → 78.5%; central_market −648 (bankrupt week 45) / industrial −378 / new_urban −461 / residential −390 disprove viability of T262a's over-correction in this coverage. |

C12/C14/C18-01/C19 use explicit `sup_beta_cXX_<cheap|balanced|fast>` offer rows, **not** the C01–C10 96/104 generator. Every changed cost is recorded in its existing provenance row above: C12 cost ratios 72/76/80% → 73.5/77.5/81.5%; C14 72/76/80% → 78/82/86%; C18-01 subtracts exactly 600 VND from each prior profile (1152/1216/1280 → 552/616/680); C19 72/76/80% → 55/59/63%. All are **to measure**. C12 new_urban 2300 / residential 1948 motivate narrower spreads, with frequency separately addressing suburban 277. C14 new_urban 3206 / residential 1717 motivate narrower spreads. C18 central_market −363 / industrial −90 motivate sachet-only repair. C19 new_urban 60 with 363 stock-out days, versus residential 2127 with 22, motivates wider per-pack contribution paired with lower frequency; it is not evidence of measured child-use rates.

### Every changed buying-frequency row

`f` is packs per eligible household per week before the unchanged eligibility and regional-fit vectors. Values and their derived group demand, rounded category compatibility demand, C11–C20 envelopes, summed wallets, pantry/local supply and opening weights are **game assumptions, to measure**; not guaranteed sales. Within each row, -01/-02/-03 are explicitly the three SKUs of the named category, including the separate gift/child-size uses.

| Category and exact SKU scope | `f(-01)` old → new | `f(-02)` old → new | `f(-03)` old → new | Multiplier / coverage evidence reason |
|---|---|---|---|---|
| `C01-01`, `C01-02`, `C01-03` | 3 → 6 | 1 → 2 | 1/3 → 2/3 | ×2, to measure: `suburban-C01` −50M with only 9 stock-out days suggests insufficient realized opportunity; central_market 223M also low. Costs remain unchanged; C01–C10 envelopes remain their fixed vectors. |
| `C11-01`, `C11-02`, `C11-03` | 0.3 → 0.39 | 0.1 → 0.13 | 0.1 → 0.13 | ×1.3, to measure: `suburban-C11` 216M / 8 stock-out days, versus new_urban 1536M, supports modest frequency rather than a category-wide wider spread. |
| `C12-01`, `C12-02`, `C12-03` | 0.5 → 7/12 | 0.15 → 0.175 | 0.01 → 7/600 | ×7/6, to measure: `suburban-C12` 277M / 14 stock-out days supports higher opportunity while narrower costs restrain new_urban 2300M / residential 1948M. Gift eligibility/season exception is unchanged. |
| `C17-01`, `C17-02`, `C17-03` | 0.125 → 0.1625 | 0.1 → 0.13 | 0.05 → 0.065 | ×1.3, to measure: `suburban-C17` 180M / 5 stock-out days and central_market 346M are low; costs stay unchanged. |
| `C19-01`, `C19-02`, `C19-03` | 0.5 → 0.25 | 0.35 → 0.175 | 0.5 → 0.25 | ×0.5, to measure: `residential-C19` 2127M / 22 stock-out days is high, while new_urban 60M / 363 days needs the paired spread repair; keep S/L/any-child eligibility distinct. |
| `C20-01`, `C20-02`, `C20-03` | 0.25 → 0.275 | 0.2 → 0.22 | 0.1 → 0.11 | ×1.1, to measure: `suburban-C20` 322M / 7 stock-out days and central_market 443M are low; costs stay unchanged. |

Opening-frequency integerization denominator is **1200**, formerly 600: C17-01 `0.1625 * 1200 = 195` is exact, whereas denominator 600 would round 97.5 to 98 and distort mix weights. This is representation arithmetic, not a demand multiplier. The target is recomputed from current cheapest offers and current eligible-weighted frequencies: **C07 sets 17,280,000 VND**, `6000*(5*2160 + 2*5760 + 3600)/(5+2+2)`, not the old C01 basket. C01 doubling leaves its relative opening mix 9:3:1 unchanged. No opening cash top-up is introduced.

### Regional rent changes and inherited amounts

All three rent edits and their expansion/sector-preview derivatives are **game assumptions, to measure**, not new researched leases. `central_market` 5,800,000 → **800,000 VND/week** changes 52-week profit by +260M at otherwise fixed operation, motivated by central C03 −264M / C18 −363M / C05 156M. `new_urban` 2,800,000 → **4,400,000** changes it by −83.2M, motivated by urban C04 3045M / C09 2731M / C14 3206M. `suburban` 1,050,000 → **350,000** changes it by +36.4M, motivated by suburban C01 −50M / C11 216M / C17 180M. These are fixed-cost arithmetic effects, not full policy-response predictions. Industrial/residential remain 2,100,000/1,750,000. Expansion fees inherit these exact current rents, and sector operating previews inherit rents plus regional wage proxies, as updated in their sections below; wages and populations are not balancing levers in T262d.

### Exact procurement-spread exception scope for regression

Define `r = unitCostVnd / sku.wholesalePriceVnd`; gross reference spread is `1 − r`, **not markup on cost, retail markup, realized margin or net profit**. The regression band is inclusive **5–25%** (`r` in **0.75–0.95**). Research §2 supplies only low-confidence generic estimates and retail-side discount proxies, **not category/SKU acquisition quotations and not evidence supporting the >25% offers below**. Even its lower-volume blog range is not validation of these game choices. Every exception is an explicitly retained or changed **game assumption, to measure**; no blanket category waiver extends beyond the exact SKU/profile scope in this table.

Triples are exact ratios/spreads in **economy / balanced / fast** order for C01–C10 and **cheap / balanced / fast** for C11–C20. A category-only key means exactly its existing -01/-02/-03 SKUs, no other SKU. The last column names **only** profiles outside the band; an in-band component of a displayed triple is not itself an exception. These are all current exceptions across the 180 offers (82 offers); all exceed 25%, and **no below-5% exception remains**, including C10 fast after T262d.

| Exact category / SKU key | Exact cost-ratio triple `r` | Exact spread triple (%) | Out-of-band profiles / reason |
|---|---|---|---|
| `C01` | 0.672 / 0.70 / 0.728 | 32.8 / 30 / 27.2 | economy, balanced, fast; retained T57/V01 water costs, to measure with changed opportunity. |
| `C02` | 0.696 / 0.725 / 0.754 | 30.4 / 27.5 / 24.6 | economy, balanced only; T262d contribution repair, central_market 297M. |
| `C03-01` | 0.48 / 0.50 / 0.52 | 52 / 50 / 48 | economy, balanced, fast; T262d sachet repair, central_market −264M. |
| `C03-02` | 0.72 / 0.75 / 0.78 | 28 / 25 / 22 | economy only; retained V01 pouch cost, not the sachet override. |
| `C03-03` | 0.72 / 0.75 / 0.78 | 28 / 25 / 22 | economy only; retained V01 filter-bag cost, not the sachet override. |
| `C05` | 0.672 / 0.70 / 0.728 | 32.8 / 30 / 27.2 | economy, balanced, fast; T262d contribution repair, central_market 156M. |
| `C06` | 0.672 / 0.70 / 0.728 | 32.8 / 30 / 27.2 | economy, balanced, fast; retained T57/V01 chilled costs, to measure, not evidence of cold-chain net margin. |
| `C07-01` | 0.60 / 0.625 / 0.65 | 40 / 37.5 / 35 | economy, balanced, fast; T262d meal contribution repair, industrial 10M. |
| `C07-02` | 0.576 / 0.60 / 0.624 | 42.4 / 40 / 37.6 | economy, balanced, fast; T262d cup contribution premium, industrial 10M. |
| `C07-03` | 0.60 / 0.625 / 0.65 | 40 / 37.5 / 35 | economy, balanced, fast; T262d meal contribution repair, new_urban 112M. |
| `C08` | 0.72 / 0.75 / 0.78 | 28 / 25 / 22 | economy only; retained V01 rice ratios, to measure. |
| `C11` | 0.72 / 0.76 / 0.80 | 28 / 24 / 20 | cheap only; retained V02 canned-food costs, frequency now to measure. |
| `C12` | 0.735 / 0.775 / 0.815 | 26.5 / 22.5 / 18.5 | cheap only; T262d narrowing, new_urban 2300M, with paired frequency change. |
| `C13` | 0.72 / 0.76 / 0.80 | 28 / 24 / 20 | cheap only; retained V02 snack ratios, to measure. |
| `C15` | 0.72 / 0.76 / 0.80 | 28 / 24 / 20 | cheap only; retained V02 fresh ratios, to measure; R19 spoilage/operation limits still apply. |
| `C17` | 0.72 / 0.76 / 0.80 | 28 / 24 / 20 | cheap only; retained V02 cleaning ratios, frequency now to measure. |
| `C18-01` | 0.345 / 0.385 / 0.425 | 65.5 / 61.5 / 57.5 | cheap, balanced, fast; T262d 600-VND sachet repair, central_market −363M / industrial −90M. |
| `C18-02` | 0.72 / 0.76 / 0.80 | 28 / 24 / 20 | cheap only; retained V02 shampoo-bottle cost, no sachet subtraction. |
| `C18-03` | 0.72 / 0.76 / 0.80 | 28 / 24 / 20 | cheap only; retained V02 body-wash cost, no sachet subtraction. |
| `C19` | 0.55 / 0.59 / 0.63 | 45 / 41 / 37 | cheap, balanced, fast; T262d paired spread/frequency repair, new_urban 60M / residential 2127M. |
| `C20` | 0.72 / 0.76 / 0.80 | 28 / 24 / 20 | cheap only; retained V02 paper ratios, frequency now to measure. |

No other offers are exceptions: C04 has exact ratios 0.792/0.825/0.858, C09 0.7872/0.82/0.8528, C10 0.7536/0.785/0.8164, C14 0.78/0.82/0.86. C16 ratios are 19000/25000, 20000/25000, 21000/25000 for -01; 50000/65000, 52000/65000, 54600/65000 for -02; 29000/38000, 30400/38000, 31920/38000 for -03, all in band. These explicit bounds do not establish research support or accepted profitability even for in-band offers. Coordinator-owned regression should check every offer against the band or the exact table entry, not exempt every offer merely because its category appears here.

## Beta: T297 content-owned DMS/HRMS operation terms

`packages/content/src/beta-operations.ts` joins the existing Beta map, catalogue and roles through `createBetaOperations(content)`. Only `an-phu-beta` opts in. Terms are public, deterministic, version-pinned data, not client quotes. There are no campaign terms, extra outlets, new household demand, preset automation policies or changes to M1. GDD §§3.1/3.3 and `content-beta/tech-catalog.md` supply the permissions, **not** operational prices, delays, staffing caps or HRMS effect coefficients (catalogue DR-T08/DR-T10). `content-beta/research-anchors.md` §6 supplies only wage comparators (FMCG sales 9–12M/month; warehouse keeper 10–12M/month), not hiring/transfer/severance, expert or executive prices. Thus every coefficient below except the shared capacity cap is an explicitly provisional **game assumption**, under decisions.md U07; reusing a rent/wage/price anchors its scale, not its empirical validity. All money is integer VND; fractional wage proxies round upward once per head.

### DMS terms

| Numeric path | Value / inherited rule | Source and reason / to-measure key |
|---|---|---|
| `operations.dms.expansionTerms[*].costVnd` | inherited destination `regions[*].weeklyRentVnd`: industrial 2100000, residential 1750000, central_market 800000, new_urban 4400000, suburban 350000 (current T262d rents, to measure; coverage motivations in regional rows above) | Game assumption: one local warehouse-rent week proxies one-off prospecting/onboarding for a regional route, not a new recurring rent or owned-store capex. Existing `beta-regions.ts` rents and their rationale above; `expansionRentProxyStaffingAndLeadTime` = to measure. |
| `operations.dms.expansionTerms[*].requiredSales` | inherited `ceil(targetOutletCount / roles.sales.dailyCapacity)`; targets industrial 4, residential 2, central_market 6, new_urban 8, suburban 12 give required sales 1/1/1/1/2 with daily capacity 8 | Game assumption: one day's basic sales coverage must reach the selected route. Target counts derive solely from existing storage capabilities, not invented map geometry; M1 sales daily capacity is 8. This is a required headcount, not added capacity or revenue. `expansionRentProxyStaffingAndLeadTime` = to measure. |
| `operations.dms.expansionTerms[*].leadTimeDays` | 7 | Game assumption: one simulated week (GDD §2.1) before the funded route activates; not a sourced real-world acquisition time. `expansionRentProxyStaffingAndLeadTime` = to measure. |
| `operations.dms.exclusiveTerms[*].costVnd` | inherited `sku.wholesalePriceVnd * 7` | Game assumption: the fee is one reference pack per day for one week; all 60 SKU wholesale prices come from the industry fragments/rationale above, not shelf prices or arbitrary flat fees. This values the commitment in the same SKU's economics, without promising volume. `exclusiveWeeklyBasketFeeAndDuration` = to measure. |
| `operations.dms.exclusiveTerms[*].durationDays` | 7 | Game assumption: one-week trial exclusive, short enough to evaluate before renewing; GDD §3.1 requires a fee and duration but gives neither number. `exclusiveWeeklyBasketFeeAndDuration` = to measure. |

Every expansion bundle is the sorted existing outlets that support **every locally available storage class**: ambient/chilled/fresh in industrial, all four in residential/central_market/new_urban, ambient/fresh in suburban. The engine requires every target to support the company's sector; selecting all outlets would incorrectly block chilled/frozen expansion even where that region can handle those sectors. The intersection derives 4/2/6/8/12 targets respectively, rather than inventing new outlets or one term per industry. A company starts partnered with **all** 12 home-region outlets, so the home bundle is intentionally unavailable while each other region offers unpartnered targets; no fictitious thirteenth outlet is added. The one bundle per region is intentionally a single purchase; expansion to remaining less-capable outlets waits for multi-offer-per-region support. Required sales must be assigned to the destination before signing; having spare total headcount is insufficient. Expansion provides route access, not a promise an inherently unsupported region can handle a chilled/frozen sector. Exclusive offers select the first sorted outlet that supports the SKU category's storage in each region; unsupported pairs have **no offer**, not a zero-cost offer. This covers all SKUs somewhere and all five regions, while excluding chilled/frozen offers in unsuitable regions. IDs and transaction IDs are stable region/SKU keys. No campaign contract is seeded, consistent with T240c3's fail-closed market seam.

### Basic staffing and regional limits

Here `w` is inherited `roles[*].baseWeeklyWageVnd`: sales 2000000, warehouse 1600000, admin 1800000 from the existing assembled Beta roles (M1 wages doubled, rationale above). These global role wages anchor recruitment/profile prices only; ordinary regional wages continue to use `regions[*].baseWeeklyWageVndByRole`. `d` is the inherited role daily capacity: sales 8, warehouse 1250, admin 120 (M1, still to measure under `logisticsPerPackAndRoleCapacity`).

| Numeric path | Value / inherited rule | Source and reason / to-measure key |
|---|---|---|
| `operations.hrms.staffingRules[*].hireDelayDays` | 7 | Game assumption: one simulated week to recruit. GDD §3.3 requires hiring time; `staffingRecruitmentTransferAndSeverance` = to measure. |
| `operations.hrms.staffingRules[*].hireCostPerHeadVnd` | inherited `w` | Game assumption: one base wage week for recruitment/onboarding, distinct from payroll. `staffingRecruitmentTransferAndSeverance` = to measure. |
| `operations.hrms.staffingRules[*].transferDelayDays` | 7 | Game assumption: one week of transit/reassignment, with continuing payroll handled by the existing engine. `staffingRecruitmentTransferAndSeverance` = to measure. |
| `operations.hrms.staffingRules[*].transferCostPerHeadVnd` | inherited `ceil(w / 7)` = sales 285715, warehouse 228572, admin 257143 | Game assumption: one average wage-day of relocation/administration; 7 days is the simulation week, not a legal working-day divisor. `staffingRecruitmentTransferAndSeverance` = to measure. |
| `operations.hrms.staffingRules[*].severancePerHeadVnd` | inherited `2 * w` | Game assumption: two wage weeks of firing friction; not a statement of Vietnamese statutory severance. `staffingRecruitmentTransferAndSeverance` = to measure. |
| `operations.hrms.regionLimits[*].maxHeadcount` | inherited `region.outletCount * startingWorkforce[role]` = sales 24, warehouse 24, admin 12 in each region | Game assumption: allow at most one starting-sized team per existing outlet, enough growth room without unconstrained staffing; all 15 region/role scopes are supplied. Existing starting team 2/2/1 and 12 outlets (GDD §15/decisions U03). `regionalHeadcountTeamLimits` = to measure. |

### Advanced HRMS profiles and plans

There is one expert/training/manager/KPI/retention row per role, usable in any operated region; no policy is enabled merely by being in the catalogue. All `requiresExpert` and `requiresManager` flags are false: game assumption that the entry-level programmes remain independent choices at HRMS 2 stars rather than hidden purchases/prerequisites. Profiles and permissions follow GDD §3.3 and the tech-catalog feature list; exact economics remain DR-T10 assumptions.

| Numeric path | Value / inherited rule | Source and reason / to-measure key |
|---|---|---|
| `operations.hrms.advancedContent.expertProfiles[*].hireCostVnd` | inherited `2 * w` | Game assumption: two base wage weeks for a specialist search. `expertWagePremiumAndProductivity` = to measure. |
| `operations.hrms.advancedContent.expertProfiles[*].hireDelayDays` | 7 | Game assumption: one-week search lead, matching ordinary recruitment. `expertWagePremiumAndProductivity` = to measure. |
| `operations.hrms.advancedContent.expertProfiles[*].weeklyWageVnd` | inherited `2 * w` | Game assumption: double the role wage, making the productivity premium costly rather than free. `expertWagePremiumAndProductivity` = to measure. |
| `operations.hrms.advancedContent.expertProfiles[*].capacityBonusBps` | 2000 | Game assumption: +20% personal capacity, not revenue or a team-wide multiplier. `expertWagePremiumAndProductivity` = to measure. |
| `operations.hrms.advancedContent.trainingPrograms[*].costPerHeadVnd` | inherited `ceil(w / 2)` | Game assumption: half a wage week for basic training. `trainingCostDurationAndProductivity` = to measure. |
| `operations.hrms.advancedContent.trainingPrograms[*].durationDays` | 7 | Game assumption: one week off productive duties before the training completes, GDD §3.3 requires cost/time. `trainingCostDurationAndProductivity` = to measure. |
| `operations.hrms.advancedContent.trainingPrograms[*].capacityBonusBps` | 1000 | Game assumption: +10% personal capacity, less than the specialist premium. `trainingCostDurationAndProductivity` = to measure. |
| `operations.hrms.advancedContent.managerRules[*].appointmentCostVnd` | inherited `ceil(w / 2)` | Game assumption: half-week handover cost for an existing employee, not a free new hire. `managerAllowanceAndTeamProductivity` = to measure. |
| `operations.hrms.advancedContent.managerRules[*].weeklyAllowanceVnd` | inherited `ceil(w / 4)` | Game assumption: +25% of base wage as recurring responsibility allowance, separate from their retained wage. `managerAllowanceAndTeamProductivity` = to measure. |
| `operations.hrms.advancedContent.managerRules[*].teamCapacityBonusBps` | 1000 | Game assumption: +10% department capacity, subject to the shared cap. `managerAllowanceAndTeamProductivity` = to measure. |
| `operations.hrms.advancedContent.kpiPlans[*].targetPerHead` | inherited `7 * d` = sales 56, warehouse 8750, admin 840 | Game assumption: a full simulated week of base work per active head; units are authoritative department work units, not VND/revenue. This can be hard to meet when demand/stock is low; the policy must not fabricate work. `kpiFullWeekTargetAndBonus` = to measure. |
| `operations.hrms.advancedContent.kpiPlans[*].bonusPerHeadVnd` | inherited `ceil(w / 10)` | Game assumption: 10% base-wage performance bonus, paid only against the existing engine's observed target check and funding rules. `kpiFullWeekTargetAndBonus` = to measure. |
| `operations.hrms.advancedContent.retentionPlans[*].weeklyCostPerHeadVnd` | inherited `ceil(w / 20)` | Game assumption: 5% base-wage benefit budget per head. `staffChurnAndRetentionCostEffect` = to measure. |
| `operations.hrms.advancedContent.retentionPlans[*].churnReductionBps` | 5000 | Game assumption: halve baseline staff churn (relative reduction), not -50 percentage points and not CRM/customer retention. Unfunded retention protects nobody (decisions R09/R11). `staffChurnAndRetentionCostEffect` = to measure. |
| `operations.hrms.advancedContent.churnBpsByRole.sales` | 100 | Game assumption: 1% weekly staff churn with deterministic fractional-head carry; no public attrition data in research anchors. `staffChurnAndRetentionCostEffect` = to measure. |
| `operations.hrms.advancedContent.churnBpsByRole.warehouse` | 100 | Same game assumption as sales, no unsupported role ranking. `staffChurnAndRetentionCostEffect` = to measure. |
| `operations.hrms.advancedContent.churnBpsByRole.admin` | 100 | Same game assumption as sales. This changes long-run staffing even without a purchased policy. `staffChurnAndRetentionCostEffect` = to measure. |
| `operations.hrms.advancedContent.capacityBonusCapBps` | 6000 | Direct GDD §15 `effects.capacity_bonus_cap_bps`, also tech-catalog Shared source caps: +60% cap, not a new bonus. |
| `operations.hrms.advancedContent.executiveProfiles[*].hireCostVnd` | inherited `4 * w` of the executive's mapped role | Game assumption: four base wage weeks for executive search, higher than expert recruitment. `executiveWagePremiumProductivityAndAuthority` = to measure. |
| `operations.hrms.advancedContent.executiveProfiles[*].hireDelayDays` | 7 | Game assumption: one simulated week, no unsupported multi-stage search model. `executiveWagePremiumProductivityAndAuthority` = to measure. |
| `operations.hrms.advancedContent.executiveProfiles[*].weeklyWageVnd` | inherited `4 * w` | Game assumption: four times base role wage for an optional rule-based executive. Research anchors do not source C-level pay. `executiveWagePremiumProductivityAndAuthority` = to measure. |
| `operations.hrms.advancedContent.executiveProfiles[*].capacityBonusBps` | 2000 | Game assumption: +20% personal capacity, same as an expert; executive utility is scoped automation authority, never free cash. `executiveWagePremiumProductivityAndAuthority` = to measure. |

The four GDD titles map to existing roles: CFO/CTO → admin, COO → warehouse, CCO → sales. CFO/CTO allow `HIRE`; COO/CCO allow `HIRE` and `TRANSFER_STAFF`. These are authored game-assumption profiles (`executiveWagePremiumProductivityAndAuthority`), not claims about real job powers, and do not enable any policy or delegation automatically. Global profile wages are a deliberate schema limit: profiles have no regional salary vector; calibrate regional pricing only through a coordinated contract change if needed.

Validation/regression scope: the existing content trust boundary must parse the assembled terms, reject invalid references and duplicate scopes, and leave content without operations unchanged. Content tests cover stable generation after catalogue reorder, no input/result alias mutation, complete role/region/SKU reach, unpartnered cross-region expansion targets, storage-compatible exclusive joins, numeric provenance rows and the explicit `operationsToMeasure` register. Parent T297 owns command acceptance, exactly-once settlement, legacy rejection/replay and any Beta golden re-pin. These provisional terms are **not balance approval**: nonzero churn and new expansion/exclusive opportunities require the coordinator's balance run; campaign reach remains unavailable.

## Beta: T300 content-owned risk and sector setup

Sources: GDD sections 4.7, 7.3–7.5, 8.4 and 15; `content-beta/risk.md`, `content-beta/decisions.md`; existing `beta-risk.ts`, opening inventory baskets and regional wages/rents. Public `research-anchors.md` contains no measured hazard rates, cyber efficacy, recognition decay or regional fit. These are authored game seeds, not real-world estimates or balance approval. The following named registers are exported and included in `betaToMeasure`.

| Register / content inputs | Value / reason |
|---|---|
| `riskScenarioPlacementOccurrenceAndScopeExpansion` | **to measure**: `riskSetup.settings` has all three enable flags false and `peace=false`; importing content does not enable risk. GDD permits scenario enablement and T300 explicitly keeps the harness default off. Six-week seasons 5–10 and 31–36 reuse GDD length 6 and repetition 26; placement is assumed. Industrial warehouse flood opportunities at rounds 5/31 last 1 day (existing contract convention), regional storms at 9/35 last 2 days (GDD minimum). Each opportunity uses 7000 occurrence bps, an assumption reusing the warning seed, not a sourced hazard frequency. Warehouse expansion across seats changes total opportunity counts; no claim of calibrated 1–1.5/26 or 2–3/52 incidence. Short matches filter later opportunities/windows: the optional 12-week scenario is a simplification and does **not** enforce the GDD's exactly-one-event rule; not a player-facing rainy-scenario guarantee. |
| `riskStaticWarningBandsAndPrecision` | **to measure**: authored industrial high-band warnings at rounds 4/8/30/34 cover 5/9/31/35. Lead time 1 is GDD; `high` and placement are assumptions. Warnings are authored before opportunity rolls, not disclosures of realized future events. A small script and warehouse fan-out do not establish 70% observed warning precision or a calibrated recall rate. |
| `riskFloodAndPowerSeverityAndRecoveryFees` | **to measure**: warehouse actual severity 1500 bps deliberately selects the GDD 15% ceiling, not a specified expected loss. Power uses the same 1500 cold-stock severity and 5000 store-hour cut (half service); neither power severity is specified in the GDD. All additional hazard recovery fees are explicitly 0, not an implicit missing value. Storm/DC inventory and store-hour cuts are 0 because their catalogue route/order/manual-mode effects already apply and these physical buckets do not apply. Existing storm route cut 5000 and DC order cut 4000 remain unchanged. |
| `riskCyberExposureAndBorrowedCardImpacts` | **to measure**: exposure 10000 is neutral within the GDD 5000–20000 bounds. Five impact rows each use 2 days (GDD ordinary incident range 1–2); channel/web/malware throughput cuts 6000/10000/5000 reuse card effects, data/network cuts 4000 reuse DC order capacity. Fees 4M/4M/6M/10M/4M respectively borrow analogous card fees (network borrows jam). They are not GDD random-cyber severities. Separate data loss is explicitly 0 to avoid inventing another loss bucket. `affectedWeeklyVolumePacks=0` is an authored placeholder overwritten by authoritative round capacity, never a zero-capacity assertion. Existing total cyber hazard 15 bps, equal eligible-threat allocation and financial/volume caps stay with the engine. |
| `riskCloudRecoveryCoefficient` | **to measure**: recovery-only 1000 bps, a provisional 10% reduction below Backup/DR first-star 30%; no impact/prevention stage or invented star curve. Not sourced from Cloud infrastructure-cost savings. |
| `riskOpeningLedgerInventoryAverageProxy` | **to measure**: `inventoryAverage=opening_owned_stock` means opening **ledger inventory-cost proxy including transit**, not seven daily physical-stock observations. Claim eligibility still uses actual eligible damaged stock. Insurance remains GDD premium 30 bps, payout 8000 bps, delay 14 days; activation next round. Later finance decision overrides the older unresolved deductible/ceiling rows above: no additional deductible or ceiling in Beta. |
| `sectorInitialRecognitionAndNeutralRegionalFit` | **to measure**: `initialRecognitionBps=10000`, each regional target fit 10000: normalized established-sector baseline and neutral fit, not a sourced fit matrix. Existing storage gates still block unsupported targets; a quote does not grant storage. |
| `sectorPerReturnRecognitionRetention` | **to measure**: every quote uses `returnRetentionBps=9900`: retain 99% of the saved sector recognition **per return**, not per elapsed week/day. This is a simple per-return approximation to GDD's time-decay intent; it never adds transferred recognition to a returning sector. |
| `sectorReusedStorageAndRefitPreview` | **to measure**: extra refit/storage previews are explicitly 0: reuse supported facilities, basic redeployment covered by switch fee; no free cabinet, refit asset or transaction is created. Existing near 12M/7 days/5000 recognition cap, far 24M/14 days/1500 cap and 14-day cooldown are exact GDD seeds. |
| `sectorOpeningBasketAndStaticOperatingPreview` | **to measure**: quote opening stock equals the target category's existing whole-pack `startingInventory` cost (approximately the current T262d 17,280,000 VND equal-cost target, bounded by pack rounding). Two-week operating preview is `2 * (regional weekly rent + sum(starting headcount * regional base weekly wage))`, falling back to role base wages where absent: industrial 22,200,000; residential 21,500,000; central_market 26,800,000; new_urban 33,000,000; suburban 19,500,000 VND at current T262d rents. Rent changes and derived previews are to measure; their coverage motivations are recorded in the regional rent rows above. Two-week horizon is GDD; static regional opening-team proxy excludes subsequent staffing/tech/channel commitments and is not the actual initialized-payroll ledger. Quotes cover all 5 regions × 20 categories, sorted by id, without company/day ids; no purchase, reservation or inventory grant is implied. |
| `sectorUnestimatedPayback` | **to measure**: `paybackWeeks=null` means unknown; do not promote GDD's illustrative 6M/14M contributions into a universal forecast. Late warnings retain the existing engine convention; this is not a measured profitability prediction. |

## Beta: T262c ERP loan offers and supplier credit

Coordinator ruling **2026-12-04** enables content for ERP 1★ borrowing/credit and ERP 3★ refinancing (GDD §3.2; implementation contracts/commands in [T301](prs/T301.md), validation fixes [T308](prs/T308.md), controls [W12](prs/W12.md)). All new numbers below are **game assumptions, to measure**, tracked by the existing `loanOffersAndSupplierCreditTerms` key, not balance approval or Vietnamese bank quotations.

### Sources and missing anchors

[research-anchors.md](content-beta/research-anchors.md) §§5–6 records Vietnamese warehouse rents and wages, but contains **no SME lending-rate range or supplier payment-term source**. Accordingly the 8–12% rates below are explicitly **to measure**, not attributed to an unsourced bank range. Loan terms reuse whole game weeks (§3.2 enables loans without prescribing prices); caps are small fractions of the GDD §15 opening cash. The 15-day supplier window covers the existing 7–14-day outlet receivable cycle (`OutletSchema`) plus one day, not a claim about Vietnamese trade practice. Research anchors §5's industrial-belt warehouse asking rents (8M/month for 100 m², 15M/month for 240 m²; muaban.net, low confidence) and industrial-park 4.5–5.1 USD/m²/month (Cushman & Wakefield, medium confidence) are **rent**, not purchase costs; they cannot establish an asset price or a capacity-unit/m² conversion.

### Loan catalogue (`finance.loanOffers`)

| Offer id | `rateBpsPerPeriod` | `periodDays` | `termDays` | `maxPrincipalVnd` | Game assumption and reason (all to measure) |
|---|---:|---:|---:|---:|---|
| `beta_bridge_28d` | 1200 | 364 | 28 | 50,000,000 | 12% simple interest per 52-week game year; 4-week bridge; 10% of opening cash keeps short funding modest. |
| `beta_working_84d` | 1000 | 364 | 84 | 100,000,000 | 10% simple interest per game year; 12-week working-capital loan; 20% of opening cash. |
| `beta_extended_182d` | 800 | 364 | 182 | 200,000,000 | 8% simple interest per game year; 26-week funding; 40% of opening cash, with a lower rate to provide a refinance alternative. |

Lender ids `an_tin` / `binh_minh` are fictional. A 364-day period is the game's 52×7 calendar, **not** a 365-day banking convention. All offers are accessible at ERP 1★; the schema has no refinance-only offer flag. ERP 3★ may refinance into any offer whose principal cap fits. The engine applies each offer's cap to **all** of the company's outstanding loan principal, not a fresh allowance per lender or offer. It pays accrued interest in cash when refinancing; no interest forgiveness, capitalization or cash grant is introduced.

**No parking arbitrage:** engine inspection (`tech/erp.ts`, finance handling in `round.ts`) finds **no deposit product or positive idle-cash yield**, so the best risk-free cash return is **0**. Every offer's positive rate exceeds it. At the maximum principal, borrow on day 1, hold until day `1 + termDays`, accrue using the engine's carried integer remainder, then repay principal plus interest. Net cash losses are respectively **461,538 / 2,307,692 / 8,000,000 VND** (`floor(principal × rateBpsPerPeriod × termDays / (10000 × periodDays))`). Tests call the authoritative borrow/accrue/repay command path, not a replacement interest implementation. They also exercise refinancing. Whole-VND truncation may make a tiny loan's total interest zero; it never creates a positive parking return. Future positive deposit yields require rechecking this invariant before enabling them.

### Supplier credit (`finance.supplierCreditTerms`)

All **60 simulated suppliers** get exactly one row, with `supplierId` copied from the catalogue and `maxPaymentTermDays=15` (**game assumption, to measure**). The content-owned limit is **time**, measured from receipt, not placement. Credit requires ERP 1★ and explicit company credit limits; pending POs plus outstanding payables consume the payable limit. Tests cover unsupported 16-day terms, missing company limits, and exposure above the configured limit. No supplier price or MOQ is changed.

Credit has **nominal cash-price parity (0 premium, 0 discount)**: the existing contract only carries the maximum payment window; it has no credit-price or supplier-money-cap field. The engine freezes the same authoritative unit cost for cash and credit and keeps the entire unpaid invoice as debt. Tests compare every supplier/SKU at MOQ through planning, receipt and repayment: credit's final cash cost equals cash's, never less. This is financing convenience, not a free goods grant or a claim that deferred payment has no economic value. Company exposure limits are player-set, **not** a content-imposed lending ceiling; a lender-side money cap/premium would need coordinator-approved contracts and engine support.

### Warehouse asset offers — historical T262c block (superseded by T318)

T318 now approves top-level `erpAssetOffers` and command-wired purchases; see the T253 table for every new value. The following records T262c's earlier limit, not the current purchase path. Enabled investment plans and a rent-offset/payback rule remain outside T318; added capacity does not reduce rent.

`ContentSchema.operations` only admits DMS/HRMS; `FinanceContentSchema` only admits loans/supplier terms. `ErpWarehouseAssetSchema` describes an **owned asset**, not an offer. Engine-local `WarehouseOfferSchema` accepts `{ id, purchasePriceVnd, warehouseCapacityUnits }`, but `applyErpCommand` unconditionally rejects `BUY_ERP_ASSET` and enabled investment plans. Per the task, stop this part: **no asset offers, purchase-price assumptions, rent savings or payback test are added**. The 24,000-unit starting warehouse and all regional weekly rents remain unchanged; buying capacity currently grants no automatic rent reduction even in the helper.

**Request to contracts/engine owners:** add `WarehouseAssetOfferSchema = z.strictObject({ id: IdSchema, purchasePriceVnd: MoneyVndSchema.positive(), warehouseCapacityUnits: QtySchema.positive() })` and optional `finance.warehouseAssetOffers: z.array(WarehouseAssetOfferSchema).max(20)` with unique offer ids (absent = unavailable). Wire the validator, locked buys and investment execution to this authoritative field, and the public UI to those offers. Define the comparable rented-capacity charge/rent-offset rule before pricing assets: the existing helper adds capacity without reducing rent, so a cash-rent payback cannot currently be asserted. Then choose and document a minimum payback in weeks against the 24k starting capacity and regional rents, and add the required payback test. Do not change legacy content meaning when the field is absent.

### Replay and verification boundary

No content version bump, legacy M1 data, fixture, package export, golden array, engine or UI is changed. Merely listing offers does not issue debt or change opening finance state. A focused two-week paired hash regression compares Beta with these offers versus the same Beta with empty finance lists under the non-borrowing default policy; full 52-week golden confirmation and balance experiments remain the coordinator's work. No experiments are part of T262c.

## Beta: T262e regional seat repair and sachet contribution

**2026-12-04; game assumptions, to measure, not measured acceptance.** This section supersedes only the following current values; T262d's tables above remain historical. Evidence: [coverage-4536254.md](content-beta/coverage-4536254.md), 97 offered seats, zero losses, 89 inside the measured 414.4M–2,590M band (median 1,036M using rounded rows). Full calibration, all 20 touched-category seat predictions and uncertainty are appended to [t262d-balance.md](content-beta/t262d-balance.md#t262e--regional-seat-repair-2026-12-04). The source summary's 414M–2,589M uses an unrounded source median; do not treat the rounded arithmetic as the acceptance boundary.

| Field | Value | Source and one-line reason |
|---|---|---|
| `betaToMeasure.seatProfitSpreadRegionalDemandEligibilityAndSachetCost` | `to measure` | Game assumption register for every T262e input and derived demand, budget, wallet, local-supply, public-fit, stock/quote change. |
| `V.F01[suburban]` | `9000` | Game assumption, to measure: 7500 → 9000 (+20%); suburban-C01 361M needs modest opportunity rather than a global water subsidy. |
| `envelopes1.C01[suburban]` | `54000` | Game assumption, to measure: 45000 → 54000 VND/household/week; fund the same +20% water opportunity, not unfunded demand. |
| `V.F10[residential]` | `8000` | Game assumption, to measure: 10000 → 8000; residential-C10 2809M is above band; isolate oil from rice/condiments. |
| `V.F10[new_urban]` | `7000` | Game assumption, to measure: 10000 → 7000; new_urban-C10 3350M needs the larger oil-only reduction. |
| `envelopes1.C10[residential]` | `40000` | Game assumption, to measure: 50000 → 40000 VND/household/week, matched to the 0.8 demand multiplier. |
| `envelopes1.C10[new_urban]` | `35000` | Game assumption, to measure: 50000 → 35000 VND/household/week, matched to the 0.7 demand multiplier. |
| `V.babyS[central_market]` | `800` | Game assumption, to measure: 400 → 800 eligible bps; central_market-C19 27M, double the modeled child audience, not total households. |
| `V.babyL[central_market]` | `1200` | Game assumption, to measure: 600 → 1200 eligible bps; same double audience, preserving S:L:any ratios. |
| `V.babyAny[central_market]` | `2000` | Game assumption, to measure: 1000 → 2000 eligible bps; same double audience for wipes. |
| `V.babyS[new_urban]` | `600` | Game assumption, to measure: 800 → 600 eligible bps; new_urban-C19 3094M, multiply baby opportunity by 0.75. |
| `V.babyL[new_urban]` | `900` | Game assumption, to measure: 1200 → 900 eligible bps; retain child-size mix under the 0.75 multiplier. |
| `V.babyAny[new_urban]` | `1500` | Game assumption, to measure: 2000 → 1500 eligible bps; retain wipes relationship under the 0.75 multiplier. |
| `V.babyS[suburban]` | `750` | Game assumption, to measure: 600 → 750 eligible bps; suburban-C19 329M, multiply baby opportunity by 1.25. |
| `V.babyL[suburban]` | `1125` | Game assumption, to measure: 900 → 1125 eligible bps; preserve child-size mix under the 1.25 multiplier. |
| `V.babyAny[suburban]` | `1875` | Game assumption, to measure: 1500 → 1875 eligible bps; preserve wipes relationship under the 1.25 multiplier. |
| `sup_beta_c18_cheap.C18-01.unitCostVnd` | `152` | Game assumption, to measure: 552 → 152 VND/sachet; industrial/new_urban C18 377M/169M on 874355/891919 consumer packs motivates contribution-only relief, not more sachet demand. |
| `sup_beta_c18_balanced.C18-01.unitCostVnd` | `216` | Game assumption, to measure: 616 → 216 VND/sachet; same 400 VND saving regardless of supplier profile. |
| `sup_beta_c18_fast.C18-01.unitCostVnd` | `280` | Game assumption, to measure: 680 → 280 VND/sachet; same saving, unchanged MOQ/lead times and bottle costs. |

There are **18 changed economic scalars** (15 regional fit/envelope/eligibility cells and three sachet costs). No rent, household, wage, outlet/capability, frequency, price, capacity, unit, expiry, schema or export change. `V.F10` is a separate vector, no longer the shared `F08` rice/`F09` condiment alias. Industrial/central/suburban oil inputs and all other water regions are unchanged. C19 regional envelopes regenerate 8000/12000/8000/16000/12000 → **8000/12000/16000/12000/15000** in industrial/residential/central/new_urban/suburban order. Wallet changes per household are respectively **0 / −10000 / +8000 / −19000 / +12000 VND/week**; wallets still equal the sum of envelopes, with no flexible headroom. Child eligibility changes category compatibility rounding and daily local supply as well as precise use-group demand. These are not independently adjustable causal estimates.

**Explicit superseding `C18-01` spread exception:** cost ratios **0.095 / 0.135 / 0.175**, reference procurement spreads **90.5% / 86.5% / 82.5%**, cheap/balanced/fast. These exceed the old 65.5/61.5/57.5% exceptions and are intentionally large gameplay subsidies **to measure**, not research-supported shampoo margins. Research anchors §2 has no SKU-specific supplier quotes. Lower sachet cost is used instead of increasing all C18 demand because both weak seats already sell ~0.9M low-ticket packs, and one shared shampoo group does not prescribe actual sachet:bottle mix. Aggregate consumer packs and distributor revenue still do not identify recognized sachet COGS. A coordinator rejecting this exceptional spread must request a measured mix/throughput intervention; do not silently call the subsidy realistic.

The equal cost-value opening target remains **17,280,000 VND**, set by unchanged C07. C18's new weighted 6000-capacity rational basket floors to **27,088,695 VND**, above the common target; its lots regenerate at current cheap costs. All C19 regional eligibility changes preserve the same 2:3:5 S:L:any proportions, so aggregate opening SKU ratios stay 20:21:50 and its opening lots do not change. All other category opening lots remain unchanged. Existing 97-seat value/quote/whole-pack/capacity regressions remain authoritative. No content version is bumped here; coordinator-owned version/hash handling and the pinned Modal measurement are required before acceptance. Legacy M1 data is untouched.

## Beta: T262f central-market C19 diagnostic hold

**2026-12-04: no economic input changed.** See [T262f supply audit](content-beta/t262d-balance.md#t262f--central-market-c19-supply-audit-2026-12-04) for the permitted one-seat baseline, limits and exact harness-owner request. The permitted seat-58 baseline was killed at its 600,000 ms background time limit before writing a summary or results files; no new profit or invariant result was measured, and it was not restarted. The historical 352 own-stockout days are a union of days any represented own shelf is empty, not a measured warehouse or total-demand constraint. The coverage runner writes annual totals only, despite the task expecting weekly flow rows; do not treat that missing evidence as permission to fit another eligibility or procurement subsidy.

The content audit test pins central-market C19's current nominal weekly S/L/wipe pack opportunities **304/319.2/760**, **16,000 VND** per-household weekly envelope, local supply **21/7 packs per SKU/day** in `ct_market_gate`/`ct_old_street` at **80%** of reference shelf price, and **12 compatible ambient outlets** with **12,000-pack / 320M VND** shelf/credit limits each. Opening inventory **56/59/142 packs** occupies **2,018 of 24,000 units**; the maximum isolated supplier MOQ costs **1,425,600 VND** against **500M VND** opening cash. These are verified content arithmetic, not observed resolved-week receipts, stock, sales or evidence that later cash/space cannot bind. The supplier costs, frequencies, footprints, eligibility, budgets, local supply, public profiles and every other region's C19 values remain unchanged.

**To measure, not a new assumption value:** the first binding step in the actual PO → receipt → warehouse → GT order/delivery → shelf → sell-out path. Harness ownership must first expose weekly/SKU/cluster flow from the same simulation; exact unmet and daily binding constraints need a runner/model diagnostic rather than invention from annual pack totals or stockout-day counts. No export wiring, version bump, dependency, M1/golden edit or whole-matrix acceptance is implied.

## Beta: T319 paid DMS campaigns and explicit audiences

**2026-12-04 — game assumptions, to measure.** GDD §3.1 and `content-beta/tech-catalog.md` define targeting/promotion/marketing at DMS2 and segment pricing at DMS3, but supply no campaign conversion or cost numbers. Research anchors do not establish measured marketing ROI. The following provisional values are identified by `betaToMeasure.dmsCampaignCostsProspectsDurationsAndLiftCap` and `dmsCatchmentSegmentProxy`.

| Content input | Value | One-line reason |
|---|---|---|
| `operations.dms.campaignTerms[*].costVnd` | 1000000 (PROMOTION), 3000000 (MARKETING) | Game assumption: small one-week trial versus longer awareness campaign; positive sunk cost, to measure. |
| `operations.dms.campaignTerms[*].dailyProspects` | 250 (PROMOTION), 500 (MARKETING) | Game assumption: modest region-wide audience, not guaranteed conversions, to measure. |
| `operations.dms.campaignTerms[*].durationDays` | 7 (PROMOTION), 14 (MARKETING) | Game assumption: one/two-week finite trials, not free perpetual demand, to measure. |
| `market.dms.maxCampaignDemandLiftBps` | 2000 (20%) across all firms/campaigns per cohort/category | Saturating awareness avoids uncapped stacking while leaving stock and household wallets binding, to measure. |
| Outlet/cohort segments | BUDGET: industrial catchments, old street, suburban junction/country market; PREMIUM: central residential avenue, urban apartments; BALANCED: remaining catchments | Explicit shared geography proxy keeps GT buyer quotes and household audience consistent, not a measured demographic classification; to measure. |
| Offer catalogue | Each region × SKU × audience (all/three segments) × kind, one purchase per seat/id | Finite signed offers prevent repeated transaction charges and automatic renewal; a new campaign season would require new content. |

Campaign lift = floor(daily prospects × 10000 / eligible household count), summed and capped, then multiplied into existing demand modifiers once. Eligibility requires owner/SKU positive physical stock in the household cluster. Campaign awareness is shared category demand, not guaranteed company conversions: rivals/local supply compete for it; budgets, wallets, inventory and the single choice/retry pass never grow. No stock/demand means no sales; campaign cash is still spent. Effects run committed day inclusive to end day exclusive, survive save/resume and suspend with lost DMS rights. GT targeting filters only new offers; signed invoices/lots retain their original prices. Segment prices are netted/marked up through the ordinary quote pipeline, never client economics. Cost posts to `logistics` because shared contracts have no `marketing` account. See [design note](design/dms2-campaigns.md). No measured profitability or production balance acceptance is claimed.

## Beta: T262g supplier switching — content candidate, not measured acceptance

**2026-12-04.** R20 §§4–6 recommends firm substitution rather than a global consumer-β/no-buy increase. `supplierBetaAllCategories` marks **every value below as a game assumption, to measure**. Research anchors §§2/4/“Not found” contain no measured Vietnamese supplier-switching or category elasticity. There is no empirical basis for category-specific differentiation, so use one rule, including supply-censored C01/C03/C06/C07/C15. No-buy, consumer β, markup, local supply, prices, procurement, inventory and capacity are unchanged.

### Derivation: an outlet's order, not a consumer demand curve

`market/reorder.ts:86–99,116–143` deduplicates by **outlet/SKU/company** and rejects conflicting prices from the same company. Equal-price **different companies remain separate suppliers**; there is no distinct-price-class normalization in this split. Anchored weights from `allocation.ts:55–59,122–133` are, away from clamps/quantization, `w_i = (p_i / reference)^(-b)`, `b = supplierBetaBps / 10000`. Reference cancels in normalized shares of the same SKU. `allocate` uses whole-pack largest remainders; seeded rotation resolves equal remainders. Cheap offers reserve first, then receive unused credit in a second pass; the following assumes credit non-binding and holds the requested outlet/SKU quantity fixed.

For **N eligible suppliers at that same outlet/SKU**, not merely N firms somewhere in the region, competitors at list and own price `a × list`:

```text
s(a) = a^(-b) / (N - 1 + a^(-b)) = 1 / (1 + (N - 1) a^b)
s(1) = 1/N
r_N(a) = s(a)/s(1) = N / (1 + (N - 1) a^b)
share loss = 1 - r_N(a)
local ε_share(a) = d ln(s)/d ln(a) = -b (1 - s(a))
local ε_share(1) = -b (N - 1)/N
finite log ε = ln(r_N(a))/ln(a)
midpoint arc E = ((r_N(a)-1)/(r_N(a)+1)) × ((a+1)/(a-1))
```

The table's elasticity uses **R20's midpoint arc convention**, now over p100→p110, not its older p95→p110 interval. Quantity is requested own GT **sell-in share**, not measured consumer sell-out. Loss is relative to the seller's original share, not percentage points of the entire order. Figures are rounded; the content regression checks the formulas against actual integer v3 reorder requests, all 20 categories, 2/4 sellers, p100/p105/p110, duplicate offers and the monopoly control.

| supplierBetaBps | N | Share loss at +5% | Share loss at +10% | Arc E100→110 |
|---:|---:|---:|---:|---:|
| 10000 (old C07) | 2 | 2.4% | 4.8% | −0.51 |
| 10000 | 4 | 3.6% | 7.0% | −0.76 |
| 25000 (old default) | 2 | 6.1% | 11.9% | −1.32 |
| 25000 | 4 | 8.9% | 16.8% | −1.92 |
| 30000 (old C01) | 2 | 7.3% | 14.2% | −1.60 |
| 30000 | 4 | 10.6% | 19.9% | −2.32 |
| **60000 (candidate)** | **2** | **14.5%** | **27.8%** | **−3.40** |
| **60000 (candidate)** | **4** | **20.3%** | **36.7%** | **−4.71** |

For β6 the finite **log** elasticities are approximately **−3.42 / −4.79**, while the p100 **local** derivatives are **−3 / −4.5**, for N=2/4 respectively. These are different statistics; do not call the local derivative a measured +10% elasticity.

**Exact band limitation:** one category coefficient cannot put the fixed-order +10% arc inside −3.5…−4.5 for both 2 and 4 sellers. N=2 needs `r ≤ 5/7`, hence `b ≥ ln(9/5)/ln(1.1)`; N=4 needs `r ≥ 11/17`, hence `b ≤ ln(19/11)/ln(1.1)`. The former lower bound exceeds the latter upper bound. β6 is a deliberate near-band compromise prioritizing the brief's **27% contribution profit guard**, not an assertion that both elasticity gates pass. The existing schema permits only one β per category, not one per competitor count. A tighter common realized band requires measured order/consumer responses or a separately approved model/content design, not invented category evidence.

### Per-category values

Every row is **game assumption, to measure**. Rule **G** = β6: the smallest whole-number β that makes the fixed-order two-seller +10% contribution fall at `m = .27`; four-seller contribution also falls. No exception for R20's supply-censored categories. Shared sensitivity is intentional, not a claim of identical measured demand.

| Category | Old supplierBetaBps | Candidate supplierBetaBps | Reason/status |
|---|---:|---:|---|
| C01 | 30000 | 60000 | G; supply-censored, to measure |
| C02 | 25000 | 60000 | G; to measure |
| C03 | 25000 | 60000 | G; supply-censored, to measure |
| C04 | 25000 | 60000 | G; to measure |
| C05 | 25000 | 60000 | G; to measure |
| C06 | 25000 | 60000 | G; supply-censored, to measure |
| C07 | 10000 | 60000 | G; supply-censored, to measure |
| C08 | 25000 | 60000 | G; to measure |
| C09 | 25000 | 60000 | G; to measure |
| C10 | 25000 | 60000 | G; R20 over-elastic guard, to measure |
| C11 | 25000 | 60000 | G; motivating contribution assumption, to measure |
| C12 | 25000 | 60000 | G; gift consumer override unchanged, to measure |
| C13 | 25000 | 60000 | G; to measure |
| C14 | 25000 | 60000 | G; to measure |
| C15 | 25000 | 60000 | G; supply-censored, to measure |
| C16 | 25000 | 60000 | G; pantry unchanged, to measure |
| C17 | 25000 | 60000 | G; to measure |
| C18 | 25000 | 60000 | G; pack/price-grid caveat, to measure |
| C19 | 25000 | 60000 | G; weak-seat ruling unchanged, to measure |
| C20 | 25000 | 60000 | G; pack/mix caveat, to measure |

### Consumer response: what can and cannot be combined

If realized firm quantity could be written `Q_F(a) = D(a) s(a)` with a common outlet total `D`, its finite quantity ratio would be `r_Q = r_D × r_N`, and **log** elasticities would add. Midpoint arcs do **not** add. R20 does **not** measure a category elasticity that can be inserted here: the residential-C11 ratio `(4.59/4.72)/1.10 ≈ .8841`, arc ≈ −1.29, is a **fixed-mix firm illustration** using sell-in revenue versus sell-out quantities, not an identified consumer/category response. Adding −1.29 to this supplier elasticity would double-count or assume an unmeasured decomposition.

For smooth all-inside repricing, R20 gives `ε_category = −β_consumer × λ × P_no-buy`, with **no-buy probability**, not the configured weight. Its value is unmeasured. The profit predictions below conservatively use `r_D = 1`; if outlet orders fall without a supply/mix regime change, multiply ratios rather than add arcs. Actual orders are lagged functions of realized recent sales; wallets, stock, retries, expiry, shelf price rounding and pending quote vintages break the simple factorization.

Consumer `choice.ts:204–241,345–374` **does** pool equal place/variant/price offers and normalize by distinct price classes. A tied→distinct price move can change consumer attribution discontinuously (R20 §4). Supplier β does not fix this; a four-seller **request-share** forecast must not be relabeled a four-seller sell-out forecast.

**Monopoly:** N=1 gives `s(a)=r_1(a)=1` and `ε_share=0` at every positive price. Changing β leaves an isolated supplier's reorder quantity and quote unchanged, including binding room/credit when inputs are otherwise identical. Consumer price response, quote lag and supply feedback remain today's behavior; supplier β cannot cure a lone-seller p110 win. Local retailers do not count as another wholesale supplier offer in this equation. A seat with four companies but only one eligible offer at each outlet is still this control.

### Profit predictions (conditional arithmetic, not matches)

Let `R100 = p Q100`, `m = (p-v)/p`, fixed operating cost `F`, and assume fixed SKU mix, unit variable cost and fixed costs with proportional price pass-through. Then:

```text
Π100 = m R100 - F
Π110 = (m + .10) R100 × r_Q - F
ΔΠ = R100 × ((m + .10) r_Q - m)
contribution ratio = r_Q × (m + .10)/m
```

At `m=.27`, contribution falls if `r_Q ≤ 27/37 ≈ .72973` (at least **27.03%** fewer packs), not simply if arc magnitude exceeds 1. β6 gives `r_2=.721615`, `r_4=.633444`; contribution changes are **−1.11% / −13.19%**. The fixed-order two-seller guard requires `b ≥ ln(47/27)/ln(1.1)`; β5 fails and β6 passes. This is a **finite-step** test; R20's local `1/m≈3.70` threshold is not a finite arc cutoff.

| Seat/treatment | Supplier setup | Conditional p100→p110 profit prediction |
|---|---|---|
| residential-C11, historical utility-v3/service2 setup | Actual same-outlet overlap not supplied by the strength summary | **No identifiable new absolute forecast.** If lone supplier, β changes nothing: retain the historical **715M→981M (+266M)** as the unchanged control expectation, not a new measurement. If shared, the controlled predictions below apply only under their stated assumptions. |
| residential-C11, controlled **2 sellers** | All same outlet/SKU offers initially at list, one reprices; `r_D=1`, `m=.27` | **ΔΠ = −0.00300245 × R100** (−0.300M per 100M baseline revenue). For a **synthetic** 4.72B revenue / 715M profit baseline, **715M→700.8M (−14.2M)**. |
| industrial-C11, controlled **4 sellers** | Same overlap and fixed-order assumptions; `m=.27` | **ΔΠ = −0.0356256 × R100** (−3.563M per 100M baseline revenue). No measured industrial-C11 revenue/profit pair is inferred here. If normalized to the **same synthetic** 4.72B / 715M baseline, **715M→546.8M (−168.2M)**. |

The synthetic controls deliberately share a baseline to isolate N; adding competitors does **not** preserve the actual solo firm's revenue/profit. For N=1 and `r_D=1` the same static formula would give 1187M, **not** the historical 981M: that difference is why the historical consumer/supply response cannot be silently removed. Neither synthetic value forecasts the actual strength match without its overlap, SKU/cost and flow traces.

**Limits and handoff:** the profit guard is not universal across categories or supplier profiles. At β6, two sellers need `m ≥ .2592`, four need `m ≥ .1728`; thinner contributions can still make p110 profitable. Supply censoring can mask the requested-share loss entirely; consumer attribution and competitors' delivery capacity can change it. No-buy is not changed to force a claim of universal success. Coordinator must measure stationary own sell-in, sell-out/per-use quantities, COGS and profit with frozen service2/utility-v3 profiles, actual overlap and lone/2/4-supplier controls (including residential-C11, C10, supply-censored categories), before accepting elasticity, interior-optimum or NPC-strength gates. No experiment/match command is part of this patch; the requested package test command retains its pre-existing smoke tests.

**Replay/ownership:** this is an unaccepted Beta content candidate only. No schema, engine, harness, M1, package/content-version, golden or new export edit. Coordinator must preserve the prior Beta snapshot for old saves and approve version/hash routing before deployment; this mutable `an-phu-beta` loader alone cannot guarantee old Beta replay. `betaToMeasure.supplierBetaAllCategories` replaces the narrower C02–C05/C08–C10 assumption key, whose old rationale row is superseded above.
