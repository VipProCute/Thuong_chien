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
