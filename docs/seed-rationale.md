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
