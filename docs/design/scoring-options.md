# Cách chấm thắng/thua khi mỗi ngành có quy mô riêng (đề xuất, 2026-12-04)

Trạng thái: **đề xuất chờ PO duyệt**. Luật hiện hành vẫn là GDD §8.3 (45 % vốn chủ / 30 % lợi nhuận cộng dồn / 15 % thị phần toàn bản đồ / 10 % sức chống chịu, so với mục tiêu cố định).

## 1. Vấn đề đo được
Dữ liệu: 56 trận 52 tuần (Modal, commit 1a57d3d, 8 seed × 7 vòng xoay tính cách NPC), 8 công ty chia 4 ghế, mỗi ghế 2 công ty: Đô Thị Mới-C10, Chợ Trung Tâm-C10, Khu Dân Cư-C11, KCN-C11. Log `run-1a57d3d-score-data.log`, dữ liệu `results/score-1a57d3d` trên volume `tc-tune-npc`.

- Luật hiện hành: **56/56 trận người thắng ngồi ở Đô Thị Mới-C10**. Ghế này lãi trung bình 849M/công ty, ghế yếu nhất 651M. Ai ngồi ghế đó gần như chắc thắng; chọn ghế quyết định trận, không phải điều hành.
- Lý do: mục tiêu chấm điểm là một con số chung cho mọi ngành, và thị phần tính trên toàn bản đồ, nên ngành có thị trường lớn luôn được lợi.

## 2. Các cách khác đã nghiên cứu (tóm tắt, nguồn trong báo cáo nghiên cứu)
| Cách | Ai dùng | Ưu | Nhược |
|---|---|---|---|
| Cho mọi đội xuất phát giống nhau | Capsim, BSG, Cesim | Công bằng tuyệt đối | Mất cái hay "mỗi ngành một kiểu" của game mình |
| So với mức tăng của chính mình | Markstrat (Share Price Index) | Bù xuất phát lệch | Ghế yếu tăng % dễ hơn |
| So với giỏi nhất cùng ngành | Capsim "Weighted Relative", BSG "best-in-industry" | Đơn giản | 8 công ty thì nhiều ngành chỉ có 1–2 người |
| **Điểm chuẩn (par) riêng từng ghế** | Handicap golf (USGA), bridge duplicate | Bù đúng độ khó của ghế, tự cập nhật khi đổi content | Phải đo par trước bằng bot, đóng băng trước trận |
| Thị phần trong ngành của mình | Đề xuất của PO | Thể hiện cạnh tranh trực tiếp | Một mình chấm theo thị phần thì khuyến khích phá giá, bỏ lợi nhuận |
| ROI / ROE | BSG (ROE) | Thước đo quen thuộc | Mọi công ty cùng vốn 500M nên ROI ≈ lợi nhuận; dễ "ăn gian" bằng cách đầu tư ít — dùng EVA (lãi trừ chi phí vốn) thì tốt hơn |

## 3. Chấm lại cùng 56 trận theo từng cách
| Cách chấm | Trận thắng thuộc ghế mạnh nhất | Phân bổ thắng theo tính cách | Người chơi (bot service2) thắng |
|---|---|---|---|
| Luật hiện hành (§8.3) | **100 %** | 2–23 % | 0 % |
| Lợi nhuận tuyệt đối | 98 % | 2–23 % | 0 % |
| Thị phần trong ghế | 39 % | SERVICE_CHAMPION 41 %, BRAND_BUILDER 0 % (lệch) | 0 % |
| **Lợi nhuận ÷ par của ghế** | **38 %** | 4–30 % | 7 % |
| **Tổng hợp (đề xuất dưới)** | **36 %** | 5–29 % | 9 % |

Bot người chơi chỉ là chính sách đơn giản, đạt trung bình 0,99 × par; với 8 công ty, người chơi trung bình kỳ vọng ~12 % số trận thắng, nên 7–9 % là hợp lý. Par ở bảng trên lấy từ trung bình của chính các trận này (để so sánh cách chấm); bản thật phải đo trước và đóng băng.

## 4. Đề xuất: tier theo ngành + điểm tổng hợp
**Par của ghế** = lợi nhuận 52 tuần kỳ vọng của một công ty chơi đúng mực ở đúng vùng × ngành đó, **theo số công ty cùng ghế** (1, 2, 3+), đo bằng bot trên nhiều seed, đóng băng theo phiên bản content (không bao giờ cập nhật trong lúc chơi, tránh chơi kém để hạ chuẩn).

**Tier riêng mỗi ngành** (hiển thị cho người chơi, kiểu S/A/B/C):
| Tier | Lợi nhuận so với par của ghế |
|---|---|
| S | ≥ 110 % |
| A | 103–110 % |
| B | 97–103 % (đúng chuẩn) |
| C | 90–97 % |
| D | < 90 % hoặc phá sản |

Trong 56 trận: S 7 %, A 23 %, B 40 %, C 21 %, D 8 % — phân bố hợp lý, không dồn một chỗ.

**Xếp hạng chung** = điểm tổng hợp (100 điểm), phá sản luôn xếp cuối:
1. **50 % — Lợi nhuận so với par của ghế** (lõi của tier).
2. **20 % — Thị phần trong chính ngành × vùng của mình** so với phần "công bằng" 1/n (n = số công ty cùng ghế). Thưởng cạnh tranh trực tiếp mà không thiên vị ngành lớn.
3. **15 % — Hiệu quả vốn (EVA)**: lợi nhuận trừ chi phí vốn 10 %/năm trên vốn đã dùng (tiền, hàng tồn, công nghệ, kho), so với par. Chặn kiểu mua công nghệ tràn lan, chặn cả kiểu ôm tiền không đầu tư.
4. **15 % — Sức chống chịu**: như §8.3 (tiền đủ trả 4 tuần chi phí bắt buộc, khả năng trả nợ), cộng trừ điểm nếu từng nợ lương.

Thêm bảng thành tích riêng (không tính vào xếp hạng, GDD đã có): Lợi nhuận cao nhất tuyệt đối, Thị phần cao nhất, Dịch vụ tốt nhất (tỷ lệ đáp ứng nhu cầu), Chuyển đổi số hiệu quả nhất.

## 5. Rủi ro và cách chặn
- **Par sai** → đo bằng bot nhiều seed cho từng ghế × số người cùng ghế; công bố tier/par của ghế ở màn hình chọn ghế để người chơi biết luật.
- **Phá đối thủ cùng ghế** (vì có điểm thị phần) → trọng số thị phần chỉ 20 %, lợi nhuận vẫn là chính; thẻ đối kháng đã có luật truy vết/phạt.
- **Ít mẫu** (một trận) → tier dùng ngưỡng rộng ±3 %; xếp hạng dùng điểm liên tục.
- **Đổi content** → chạy lại bảng par (một lượt Modal/Kaggle ~1 USD) mỗi lần phát hành content, lưu cùng phiên bản content để trận cũ chấm lại y hệt.

## 6. Việc cần làm nếu PO duyệt
1. Thí nghiệm `seat-par`: mọi ghế × 1/2/3 công ty cùng ghế × nhiều seed → bảng par đóng băng trong content (Modal/Kaggle).
2. Contracts + scorer phiên bản mới (scoring v2), trận cũ giữ v1 để chấm lại y hệt.
3. Màn hình chọn ghế hiện tier/par; báo cáo cuối trận hiện tier theo ngành và 4 thành phần điểm.
4. Đo lại: người thắng không còn bị ghế quyết định (mục tiêu: ghế mạnh nhất ≤ 40 % số trận thắng), từng tính cách NPC 5–40 %, người chơi giỏi 20–40 %.
