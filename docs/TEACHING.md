# Hướng dẫn giảng dạy và nghiên cứu

Thương Chiến Online mô phỏng quyết định phân phối, không phải bản sao thị trường thực. Hướng dẫn này dựa trên trạng thái trong `docs/PROGRESS.md`; trước buổi học hoặc nghiên cứu, kiểm tra lại trạng thái và các thay đổi đang thực hiện.

## Dành cho giảng viên

### Chuẩn bị phòng

- Chuẩn bị ứng dụng và kết nối nội bộ trước giờ học; thử bằng hai hồ sơ trình duyệt riêng, mỗi hồ sơ mở ứng dụng với `?pvp=1`. PvP đã có phần lớn luồng nhưng vẫn cần kiểm thử nghiệm thu hai trình duyệt; chưa coi là dịch vụ sẵn sàng triển khai công khai (`docs/PROGRESS.md`, `docs/PLAN-PVP.md`).
- Chia **4–8 sinh viên/phòng**; mỗi sinh viên dùng thiết bị hoặc hồ sơ trình duyệt riêng. Một người tạo phòng và chia sẻ mã mời để các bạn tham gia; các ghế còn trống được NPC lấp. Không xóa cookie hoặc đổi hồ sơ giữa trận vì đó là nhận dạng ghế hiện tại.
- Cho sinh viên chọn khu vực và ngành, đọc thông tin công khai cùng lịch mùa ở màn hình chuẩn bị. Trong mỗi tuần, đặt quyết định, bấm sẵn sàng và chờ các ghế khác; khi có báo cáo, xem rồi xác nhận để tiếp tục. Báo cáo của mỗi doanh nghiệp là riêng tư: chỉ chia sẻ màn hình khi người chơi đồng ý.
- Dự kiến mỗi lượt chuẩn bị 30 giây; không hứa hệ thống tự chuyển đúng giây nếu không có trình duyệt đang kết nối. Thử trước mạng và nhịp chuyển tuần. Nếu không hoàn thành 12 tuần trong lớp, tiếp tục sau giờ hoặc thảo luận các mốc còn lại bằng báo cáo đã chuẩn bị trước, không trình bày chúng như kết quả của lớp.

### Kế hoạch 90 phút

| Thời gian | Hoạt động |
|---|---|
| 0–10 phút | Giới thiệu mục tiêu, cách vào phòng, chọn khu/ngành và giải thích sự khác nhau giữa bán sỉ cho tạp hóa và hàng bán tại quầy. |
| 10–20 phút | Chơi tuần 1; dừng xem báo cáo và thảo luận mốc tuần 1. |
| 20–35 phút | Chơi đến tuần 4; dừng và thảo luận mốc tuần 4. |
| 35–50 phút | Chơi đến tuần 8; dừng và thảo luận mốc tuần 8. |
| 50–65 phút | Chơi đến tuần 12; xem tổng kết và thảo luận mốc tuần 12. |
| 65–80 phút | Các nhóm so sánh quyết định, bằng chứng và điều có thể làm khác; không yêu cầu công khai thông tin riêng. |
| 80–90 phút | Tổng kết: phân biệt bài học trong mô hình với kết luận về thị trường thật; ghi câu hỏi cần thử lại. |

Các mốc chơi là mục tiêu điều phối, không bảo đảm tốc độ trên mọi máy hoặc mạng. Giảng viên nên giới hạn thời gian thảo luận giữa tuần và chuẩn bị phương án dự phòng.

### Câu hỏi theo mốc

- **Sau tuần 1:** Giá đã chọn liên hệ thế nào với lượng giao và lượng bán tại quầy? Có ngày hết hàng không? Mới một tuần chưa đủ kết luận thay đổi giá gây ra thay đổi lượng bán.
- **Sau tuần 4:** So sánh giá, lượng bán và lợi nhuận giữa các tuần. Nếu quầy hết hàng nhưng kho còn hàng, cần xem lại giới hạn giao; nếu kho cũng thiếu, xem kế hoạch nhập. Tín dụng và khoản phải thu ảnh hưởng tiền mặt thế nào?
- **Sau tuần 8:** Mùa, sự kiện hoặc tin thị trường có gợi ý thay đổi tồn kho hay giao hàng không? Tin cảnh báo không phải chắc chắn; phân biệt dự báo với kết quả đã quan sát. Thảo luận chi phí giữ hàng so với rủi ro hết hàng.
- **Sau tuần 12:** Đối chiếu lợi nhuận, tiền mặt, thị phần và các tuần hết hàng; nhóm nào đã điều chỉnh khi đọc tin? Kết quả có thể chịu ảnh hưởng của đối thủ, tồn kho và sự kiện, không chỉ giá. Nếu muốn kiểm tra tác động của tin, cần thí nghiệm ghép seed thay vì suy luận từ một trận.

### Những gì có thể trình chiếu từ báo cáo

Với sự đồng ý của chủ doanh nghiệp, mở báo cáo tuần để chỉ ra tiền mặt, lợi nhuận tuần, thị phần; cảnh báo; lượng giao, lượng bán tại quầy, tồn kho doanh nghiệp, tồn quầy và số ngày hết hàng theo cụm/SKU. Phần doanh thu và tiền đã thu cho thấy doanh thu giá sỉ, giá trị bán tại kệ, tiền thu và khoản phải thu còn mở. Doanh thu không đồng nghĩa tiền đã thu; thị phần dựa trên bán tại quầy. Có thể đọc tin thị trường tuần tới và tín hiệu công khai của đối thủ; sau tuần 12 xem tổng kết trận. Xem `apps/web/src/screens/report/index.tsx` và `apps/web/src/screens/report/summary.tsx`.

## Dành cho nhà nghiên cứu

### Chạy thí nghiệm ghép seed

Từ thư mục gốc của dự án, sau khi chuẩn bị Node và các workspace theo `docs/ENGINE-INTEGRATION.md`, ví dụ chạy thử hai seed:

```sh
npm run experiment -w packages/test-harness -- price-response --seeds 2
```

Thay `price-response` bằng tên trong bảng. `--seeds N` lấy tối đa N seed đầu tiên của thí nghiệm, không sinh thêm seed; một lần chạy ít seed chỉ phù hợp kiểm tra nhanh. Các nhánh dùng cùng tập seed để so sánh ghép cặp. Giữ nguyên các điều kiện khác, ghi rõ sự kiện bật hay tắt và chạy lại đối chứng cùng phiên bản. Đây là mô phỏng không giao diện với một người chơi theo kịch bản và ba NPC, không phải thử nghiệm PvP với người thật.

| Tên | Đo lường |
|---|---|
| `price-response` | So sánh lượng bán và lợi nhuận ở các mức giá; báo độ co giãn và khảo sát các biến thể giới hạn cung/mô hình. |
| `g2-balance` | Kiểm tra cân bằng trên các khu/ngành và phương án giá, số ngày dự trữ: năng lực kênh, tỷ lệ đáp ứng, lợi nhuận, biên lợi nhuận, giá tối ưu và thắng của NPC; tắt sự kiện. |
| `g3-events` | Kiểm tra lịch/sự kiện xác định theo seed, phát lại, tin công khai và hướng thay đổi bán ra khi có sự kiện. |
| `g4-information` | So sánh chiến lược đọc tin công khai để điều chỉnh dự trữ với chiến lược bỏ qua; thử thêm độ nhạy cầu và độ nhạy giá ±20%. |
| `npc-strength` | Đo tỷ lệ thắng, phá sản và các chỉ số NPC `utility-v1` so với kế hoạch hợp lý và kế hoạch tốt nhất trong lưới giá/dự trữ; tắt sự kiện. |

Nguồn và chi tiết từng phép thử: `packages/test-harness/src/experiment-cli.ts` và `packages/test-harness/src/experiments/`. Bốn cổng trong `docs/PLAN-MARKET.md` trả lời những câu hỏi khác nhau: **G1** phản ứng giá; **G2** cân bằng; **G3** tác động mùa/sự kiện và tính xác định; **G4** giá trị thông tin và độ nhạy. Đạt một cổng không chứng minh các cổng khác hoặc tính thực tế của mô hình. G4.2 hiện chưa bao phủ mọi biến của phép thử B-5 trong GDD.

### Lưu và diễn giải kết quả

Kết quả thông thường nằm ở `packages/test-harness/results/<tên>/rows.csv` và `manifest.json`; mỗi lần chạy ghi đè, nên lưu bản sao trước khi chạy lại. Manifest ghi commit, phiên bản contracts/content, seed, nhánh, mô hình và thông tin chạy, nhưng không tự ghi đầy đủ thay đổi chưa commit hoặc mọi định nghĩa cấu hình: lưu thêm mã và cấu hình đã dùng. CSV có dòng theo doanh nghiệp, seed và tuần; một số chỉ số chỉ có cho người chơi, ô trống của NPC không phải số 0. Kiểm tra tóm tắt in ra: cổng `FAIL` không nhất thiết làm lệnh thoát với mã lỗi.

Với `g4-information`, dùng `events-on.csv` và `events-on-manifest.json` trong cùng thư mục làm bằng chứng G4; các tệp chuẩn là đối chứng tắt sự kiện. Với `g3-events`, CSV chuẩn cũng là đối chứng tắt sự kiện; so sánh bật sự kiện nằm trong phần tóm tắt in ra, không nằm trong CSV bật sự kiện riêng. Xem `docs/PLAN-MARKET.md` và mã phép thử trước khi trích dẫn.

### Đổi mô hình và hiệu chỉnh

Mô hình thị trường là một điểm thay thế: đọc `docs/ENGINE-INTEGRATION.md`, `packages/sim-core/src/market/types.ts` và `docs/model/logit-v2.md`. Với mô hình mới, triển khai `sellOutDay` và `outletReorderDay`, đăng ký mô hình theo hướng dẫn, chạy bộ kiểm tra tuân thủ và so sánh với mô hình nền trên cùng seed. Mô hình phải thuần, xác định, dùng RNG được cấp, bảo toàn tồn kho và ngân sách; thay đổi mặc định cần quyết định của điều phối viên. Mùa và sự kiện là dữ liệu/điều chỉnh do bộ chạy cung cấp, không mã hóa tên sự kiện vào mô hình. Đặc điểm NPC và giới hạn thông tin của chúng được mô tả tại `docs/model/npc-utility-v1.md`.

**Không đưa ra khẳng định về thị trường thực khi chưa hiệu chỉnh.** Theo `docs/Thuong_Chien_Online_GDD_TDD_v1.3_Final.md` §4.10, ghi nguồn, năm, đơn vị và phạm vi từng tham số; nếu có dữ liệu sell-out/POS được phép sử dụng, đối chiếu theo tuần, vùng, ngành và kênh, đánh dấu khuyến mãi/hết hàng, giữ dữ liệu riêng để kiểm tra và so với dự báo nền. Không dùng sell-in thay sell-out. Khi thiếu dữ liệu, thử độ nhạy và báo khoảng kết quả. Có thể kết luận “trong mô hình này, với các giả định này”, không suy rộng thành kết luận thực nghiệm về thị trường.

## Giới hạn hiện tại

- G4.1 **chưa đạt**: chiến lược đọc tin thắng 12/50 cặp seed (24%), dưới mục tiêu 55–70%; kết quả đang tạm thời và cần đo lại sau các thay đổi đang thực hiện. G4.2 đạt trong phạm vi kiểm tra đã nêu (`docs/PLAN-MARKET.md`).
- Mục tiêu sức mạnh NPC **chưa đạt**; kết quả cần đo lại sau thay đổi phân bố ghế (`docs/PROGRESS.md`, `docs/model/npc-utility-v1.md`).
- Các con số nội dung An Phú là giả định minh họa cho trò chơi, chưa được hiệu chỉnh bằng dữ liệu thị trường thực (`docs/seed-rationale.md`).
- Lưu trữ hiện tại là SQLite trên một máy chủ; PostgreSQL là công việc cần hoàn tất trước triển khai. Đăng nhập chưa hoạt động trên môi trường thực. Không coi các kết quả tải cục bộ trong `docs/LOAD-TEST.md` là cam kết sức chứa triển khai.
- PvP còn cần nghiệm thu thực tế, kiểm thử và hoàn thiện trước khi sử dụng rộng rãi (`docs/PROGRESS.md`, `docs/PLAN-PVP.md`).
