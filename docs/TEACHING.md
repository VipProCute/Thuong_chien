# Hướng dẫn giảng dạy và nghiên cứu

Thương Chiến Online mô phỏng quyết định phân phối, không phải bản sao thị trường thực. Trước buổi học hoặc nghiên cứu, đọc [PROGRESS](PROGRESS.md), đặc biệt **“Not wired yet”**, [PLAN-BETA §1](PLAN-BETA.md#1-release-boundary-and-present-state) và [quyết định Beta](content-beta/decisions.md). UI fixture, module engine và tính năng đã nối server là ba mức khác nhau; không dùng ảnh mockup làm bằng chứng tính năng đã chơi được.

## Phạm vi Beta và điều kiện sử dụng

- Định dạng phát hành: **52 tuần PvE và PvP**, **5 vùng, 20 ngành**, một bản đồ An Phú; PvE **1 người + 7 NPC**, PvP tổng 8 công ty với NPC lấp ghế trống. Nội dung `an-phu-beta` có 60 hàng hóa, không nhầm với danh mục sản phẩm công nghệ.
- Công cụ điều hành vẫn là DMS/ERP/HRMS. Beta bổ sung shop công nghệ, sao/bench/equipment/nhà cung cấp, kênh GT/chuỗi riêng/online, dữ liệu–dự báo, rủi ro–bảo hiểm và chuyển ngành.
- Engine/harness/server đã hỗ trợ thời lượng 52 tuần; market `logit-v3`, pantry, chấm điểm cuối trận và vòng đời shop đã có. **Chưa coi toàn bộ Beta là chơi được trên web:** hiệu ứng/kênh còn chờ T240, rủi ro T241, chuyển ngành T256; DTO và UI cần nối tiếp. Shop/board, setup/lịch/tổng kết và panel dữ liệu/kênh/rủi ro có thể mới là fixture. Kiểm tra trạng thái mới nhất trước khi giao bài dùng chúng.
- Bảy hồ sơ NPC đã có nhưng luồng tạo PvE và harness `runMatch` hiện còn **1+3 công ty**; preset không tự tăng số ghế. Không trình bày một lần chạy như bằng chứng cạnh tranh đủ 8 công ty nếu chưa kiểm tra danh sách công ty.
- **12 tuần là định dạng kiểm thử nhanh**, giữ cho bài M1/hồi quy, không phải trận Beta hoàn chỉnh. Theo quyết định Beta, lựa chọn này chỉ ở tester (`?tester=1`), không ở setup của người chơi. [Checklist nghiệm thu](ACCEPTANCE.md) tách hai phạm vi, chưa chứng nhận Beta PASS.

## Dành cho giảng viên

### Chuẩn bị phòng

- Thử trước ứng dụng bằng hai hồ sơ trình duyệt riêng với `?pvp=1`. PvP đã có luồng phòng, Ready, báo cáo riêng và NPC tạm chơi khi ngắt kết nối, nhưng còn cần nghiệm thu thực tế và đủ 52 tuần; chưa coi là dịch vụ triển khai công khai.
- Chia **4–8 sinh viên/phòng**; mỗi sinh viên dùng thiết bị hoặc hồ sơ riêng. Một người tạo phòng và chia sẻ mã mời, NPC lấp ghế trống. Không xóa cookie hoặc đổi hồ sơ giữa trận. Chỉ chia sẻ báo cáo riêng khi người chơi đồng ý.
- Cho sinh viên đọc khu/ngành và lịch mùa công khai. Khi kiểm tra Beta, cần đủ 5 vùng và 20 ngành; một ngành có thể bị khóa tại vùng thiếu điều kiện bảo quản. Không hứa mọi tổ hợp đều chọn được.
- Dự kiến mỗi lượt chuẩn bị 30 giây; không hứa tự chuyển đúng giây nếu không có trình duyệt kết nối. Thử mạng, nhịp Ready và xác nhận báo cáo trước giờ học.
- Với buổi 90 phút, dùng đoạn tuần 1–12 của trận 52 tuần hoặc fixture M1 đã kiểm tra. Nêu rõ lựa chọn: **tuần 12 của Beta chỉ là giữa trận, không có kết quả cuối trận**. Hoàn thành 52 tuần qua nhiều buổi hoặc dùng báo cáo headless đã chuẩn bị, ghi rõ đó không phải kết quả của lớp.

### Kế hoạch 90 phút — nhập môn, không nghiệm thu toàn bộ Beta

| Thời gian | Hoạt động |
|---|---|
| 0–10 phút | Vào phòng, chọn khu/ngành; phân biệt bán sỉ cho tạp hóa với bán tại kệ. |
| 10–20 phút | Chơi tuần 1, đọc báo cáo, xác định tiền mặt và hàng đang ở đâu. |
| 20–35 phút | Đến tuần 4: xem giá, tồn kho, giao hàng, công nợ; chỉ thử shop nếu đã nối thật. |
| 35–50 phút | Đến tuần 8: đọc tin, so sánh quyết định dự trữ; chỉ thử thẻ nếu risk đã nối và chế độ cho phép. |
| 50–65 phút | Đến tuần 12: tổng kết đoạn học; chỉ mở tổng kết cuối trận nếu đây là fixture M1 12 tuần. |
| 65–80 phút | So sánh bằng chứng và phương án khác; không ép công khai thông tin riêng. |
| 80–90 phút | Phân biệt bài học trong mô hình với thị trường thật; ghi câu hỏi cho các tuần 13–52. |

Các mốc là mục tiêu điều phối, không bảo đảm tốc độ trên mọi máy/mạng. Chuẩn bị phương án dự phòng; không chạy sweep hoặc tuner trên máy lớp học.

### Câu hỏi theo mốc

- **Tuần 1:** Giá liên hệ thế nào với lượng giao, bán tại kệ và tiền thu? Một tuần chưa đủ kết luận quan hệ nhân quả.
- **Tuần 4:** Nếu quầy hết hàng nhưng kho còn hàng, cần xem năng lực giao; nếu cả kho thiếu, xem nhập hàng. Công nợ ảnh hưởng tiền mặt thế nào? Với shop đã nối, so chi phí mua và phí duy trì với tiết kiệm thực đo; hiệu ứng bắt đầu tuần sau khi chốt, không phải ngay lúc chọn mua.
- **Tuần 8:** Tin mùa/sự kiện gợi ý thay đổi dự trữ ra sao? Phân biệt tin công khai, dự báo và kết quả. Thẻ gián đoạn chỉ mở từ tuần 8 khi đã tích hợp; giữ riêng thẻ, sự cố cyber ngẫu nhiên và thiên tai. Cyber chỉ là luật chơi trừu tượng, không phải thao tác mạng thật.
- **Tuần 12:** So sánh lợi nhuận, tiền, thị phần và hết hàng. Trong Beta đây là mốc rà soát kế hoạch, không tuyên bố người thắng. Muốn đo giá trị tin phải ghép seed, không suy từ một trận.
- **Tuần 26–39 (sau khi các module đã nối):** GT so với chuỗi riêng/online có khác chi phí, năng lực, thanh toán và tồn kho ra sao? Có ghi nhận doanh thu hai lần không? Công nghệ, bảo hiểm và chuyển ngành có hoàn vốn trước khi hết trận không? DWH/BI chỉ dùng lịch sử được phép; Forecast không biết RNG tương lai.
- **Tuần 52:** Đối chiếu điểm chính thức với trực giác “nhiều tiền nhất là thắng”; giải thích công nợ, hàng tồn, giá trị thanh lý công nghệ và khả năng trả chi phí bắt buộc.

### Đọc báo cáo và điểm cuối trận

Với sự đồng ý của chủ doanh nghiệp, dùng báo cáo tuần để chỉ ra tiền mặt, lợi nhuận, thị phần, cảnh báo, lượng giao/bán tại kệ, tồn kho doanh nghiệp/tồn quầy và ngày hết hàng theo cụm/SKU. **Doanh thu không đồng nghĩa đã thu tiền**; giá trị bán tại kệ không phải doanh thu bán sỉ được ghi lần hai. Tin tuần tới không phải lời hứa sự kiện chắc chắn xảy ra.

Chấm điểm Beta (khi nội dung có `scoringTargets`) được nối trong engine ở tuần kết thúc, không do client tính:

| Thành phần | Trọng số | Cách diễn giải |
|---|---|---|
| Vốn chủ sở hữu | **45%** | Tài sản trừ nghĩa vụ; công nghệ tính giá trị thanh lý 40% khoản mua/nâng cấp, không coi là tiền mặt nguyên giá. |
| Lợi nhuận lũy kế | **30%** | Lợi nhuận cả trận, không chỉ tuần cuối. |
| Thị phần | **15%** | Trung bình thị phần bốn tuần cuối; mẫu số bán ra toàn bản đồ gồm nguồn cung địa phương. |
| Sức chống chịu | **10%** | Khả năng bao phủ chi phí bắt buộc bằng tiền và trả nợ bằng dòng tiền hoạt động. |

Mỗi phần được chuẩn hóa/chặn trong 0–200, tổng có trọng số cũng hiển thị thang **0–200**. Doanh nghiệp mất khả năng thanh toán xếp sau doanh nghiệp còn khả năng thanh toán; khi hòa dùng vốn chủ, mức bao phủ tiền rồi ID ổn định. Các mục tiêu hiện tại (vốn chủ 1 tỷ VND, lợi nhuận 500 triệu VND, thị phần 12,5%) là **giả định chờ cân bằng**, không chuẩn doanh nghiệp thật. Xem [ENGINE-INTEGRATION — scoring](ENGINE-INTEGRATION.md#final-scoring-t271); UI tổng kết còn cần nghiệm thu với dữ liệu thật.

## Dành cho nhà nghiên cứu

### Preset Beta không thay đối chứng lịch sử

Harness xuất `BETA_PRESET`, `betaContent` và `runMatch` qua `@tc/test-harness`. Ví dụ API dùng trong mã nghiên cứu của workspace (không phải lệnh CLI):

```ts
import { loadContent } from '@tc/content'
import { BETA_PRESET, betaContent, runMatch } from '@tc/test-harness'

const result = runMatch({ seed: 1, content: betaContent(loadContent('an-phu-beta')), ...BETA_PRESET })
```

Preset gồm `weeks: 52`, `model: 'logit-v3'`, `npc: 'utility-v2'`, `events: 'on'`, `stateRules: 'v2'`, `capacityRule: 'neutral'`, `priceMath: 'integer'`. `betaContent` giữ mục tiêu chấm điểm có sẵn hoặc thêm mục tiêu tạm; nó **không chuyển M1 thành 5 vùng/20 ngành**, không thêm ghế, không tự nối hiệu ứng/kênh/rủi ro. Kiểm tra nội dung và số công ty trong kết quả. Save thiếu cờ tùy chọn vẫn giữ nghĩa legacy; không đổi preset ngầm để làm đẹp kết quả hồi quy.

### Thí nghiệm ghép seed — chạy nặng trên Modal

Các lượt thí nghiệm, sweep, tune NPC, slow suite hoặc full harness do **coordinator chạy trên Modal**, không chạy trên máy người dùng. Sau khi coordinator đã có tài khoản Modal, ref được duyệt và ngân sách, từ gốc repo dùng runner [scripts/modal/tune_npc.py](../scripts/modal/tune_npc.py):

```sh
TC_REF=REVIEWED_REF python -m modal run --detach scripts/modal/tune_npc.py --label long-run-baseline --cmd "npm run experiment -w packages/test-harness -- long-run --seeds 10" --cores 4 --budget-usd 1
```

Thay `REVIEWED_REF` bằng ref đã được coordinator xác nhận. Đây là lệnh gửi mã và tạo lượt chạy có tính phí, **không phải bước đã được thực hiện trong tài liệu**. Runner gửi `git archive $TC_REF` (mặc định `HEAD`), không chứa chỉnh sửa chưa commit; ghi SHA để tránh đo nhầm mã. `--budget-usd` đổi thành timeout theo CPU/bộ nhớ, tối đa **25 USD/lượt**; kiểm tra phần còn lại của credit **30 USD/tháng**, không coi 25 USD là ngân sách mới cho mọi lượt. Dùng nhãn riêng cho mỗi lượt. Để tune NPC, bỏ `--cmd` và dùng `--iterations N --seeds N` (thêm `--resume` khi tiếp tục); không khởi động lại tuner đang chạy chỉ để minh họa.

`--seeds N` của **experiment CLI** chỉ lấy tối đa N seed đầu trong định nghĩa, không sinh thêm seed. Các nhánh dùng cùng seed; giữ điều kiện khác, ghi sự kiện bật/tắt và chạy lại đối chứng cùng phiên bản. Thí nghiệm headless không phải PvP với người thật.

| Tên | Mục đích / giới hạn |
|---|---|
| `price-response` | Lượng bán/lợi nhuận theo giá, độ co giãn và biến thể cung/mô hình. |
| `g2-balance` | Năng lực kênh, đáp ứng, lợi nhuận, biên lợi nhuận và giá tối ưu; tắt sự kiện. |
| `g3-events` | Lịch/sự kiện theo seed, replay, tin công khai và hướng biến động sell-out. |
| `g4-information` | Chiến lược đọc tin so với bỏ qua và độ nhạy cầu/giá ±20%; không bao phủ toàn bộ B-5. |
| `npc-strength` | Thắng/phá sản của `utility-v1` so với kế hoạch hợp lý và lưới giá/dự trữ; không mặc nhiên đo `utility-v2`. |
| **`long-run`** | Chẩn đoán 52 tuần, mặc định 10 seed, sự kiện bật; hiện dùng **`an-phu-m1`, `logit-v2`, `utility-v1`, 1+3 công ty**, không áp `BETA_PRESET`. |

`long-run` thêm cột tiền, lợi nhuận/doanh thu, tồn kho kho hàng, PO mở, phải trả/phải thu, cảnh báo và dấu hiệu phá sản theo công ty/tuần. Tóm tắt dùng trung vị qua seed của trung bình từng khối bốn tuần, so đầu–cuối và đỉnh để gợi ý suy giảm do tồn kho/tiền/cầu. Nhãn nguyên nhân là **heuristic**, cờ phá sản (tiền âm hoặc lương chưa trả) không thay phán quyết mất khả năng thanh toán của scorer. Danh sách tài khoản lợi nhuận chẩn đoán vẫn là M1, chưa bao gồm mọi phí Beta; không dùng nó làm P&L Beta chính thức. Lượt này không chứng minh đủ 8 ghế, 20 ngành hay mọi module Beta đã hoạt động.

Nguồn: `packages/test-harness/src/experiment-cli.ts`, `src/experiments/long-run.ts` và các định nghĩa thí nghiệm bên cạnh. G1/G2/G3/G4 trong [PLAN-MARKET](PLAN-MARKET.md) lần lượt xét giá/cân bằng/sự kiện/giá trị thông tin; Beta còn có [beta-gates](beta-gates.md). Đạt một cổng hay chạy xong 52 tuần không chứng minh tất cả các cổng hoặc tính thực tế của mô hình.

### Lưu và diễn giải kết quả

- Kết quả ở `packages/test-harness/results/<tên>/rows.csv` và `manifest.json`; trên Modal là volume **`tc-tune-npc`**, dưới `results/<tên>/`. Cùng tên thí nghiệm có thể ghi đè kết quả dù nhãn log khác; tải và lưu riêng trước lần kế tiếp.
- Tải log và kết quả (thay `SHA`, `LABEL`, `LOCAL_RESULTS_DIR` bằng giá trị của lượt; chọn thư mục local mới cho mỗi lượt):

```sh
python -m modal volume get tc-tune-npc run-SHA-LABEL.log LOCAL_RESULTS_DIR/
python -m modal volume get tc-tune-npc results/long-run/rows.csv LOCAL_RESULTS_DIR/
python -m modal volume get tc-tune-npc results/long-run/manifest.json LOCAL_RESULTS_DIR/
```

- Manifest ghi commit, phiên bản contracts/content, seed, nhánh, mô hình và thời gian nhưng không đủ mọi cấu hình. Git metadata có thể là `unknown` trong archive Modal: giữ **SHA/ref từ runner và log**, mã nguồn, cấu hình, trạng thái nối module và số công ty cùng kết quả. Không trích số từ working tree khác ref đã gửi.
- CSV có dòng theo doanh nghiệp/seed/tuần. Một số cột chỉ có cho người chơi; ô trống NPC không phải số 0. Cổng in `FAIL` không nhất thiết làm lệnh thoát lỗi; đọc log, summary và bất biến, không chỉ exit code.
- Với `g4-information`, bằng chứng bật sự kiện là `events-on.csv`/`events-on-manifest.json`; tệp chuẩn là đối chứng tắt sự kiện. Với `g3-events`, CSV chuẩn cũng tắt sự kiện; so sánh bật sự kiện nằm ở summary. Đọc định nghĩa trước khi trích dẫn.

### Đổi mô hình và hiệu chỉnh

Đọc [ENGINE-INTEGRATION](ENGINE-INTEGRATION.md), `packages/sim-core/src/market/types.ts` và tài liệu mô hình trước khi thay buyer choice/outlet ordering. Mô hình mới triển khai hai hook, đăng ký và so sánh với đối chứng trên cùng seed; phải thuần, xác định, bảo toàn tồn kho/ngân sách và dùng RNG được cấp. Mùa/sự kiện là dữ liệu; không mã hóa tên ngành/sự kiện vào engine. Thay mặc định cần coordinator duyệt; suite đầy đủ và gates chạy trên Modal. NPC chỉ được dùng thông tin công khai; xem [npc-utility-v1](model/npc-utility-v1.md) và registry tương ứng.

**Không khẳng định về thị trường thực khi chưa hiệu chỉnh.** Theo GDD §4.10, ghi nguồn, năm, đơn vị và phạm vi tham số. Dùng sell-out/POS được phép sử dụng, không thay bằng sell-in; đánh dấu khuyến mãi/hết hàng, giữ dữ liệu kiểm tra riêng và so với dự báo nền. Khi thiếu dữ liệu, thử độ nhạy và báo khoảng kết quả. Nội dung Beta có số liệu **giả định trò chơi với lý do**, cần cân bằng trên Modal, không biến chúng thành dữ liệu quan sát thực tế.

## Giới hạn hiện tại

- G4 và mục tiêu sức mạnh NPC chưa được xác nhận đạt cho Beta; không mang nhãn PASS hay tỷ lệ cũ từ M1 sang 52 tuần/`utility-v2`. Xem kết quả có phiên bản ở PROGRESS và beta-gates; các lần đo M1 trước đây cũng chưa chốt mọi cổng.
- Shop lifecycle đã nối engine nhưng hiệu ứng/kênh/risk/chuyển ngành và UI/persistence còn phải tích hợp theo “Not wired yet”; nội dung đã có không chứng minh khả dụng trên web.
- SQLite và adapter PostgreSQL đã có; Postgres đã được kiểm thử trên Modal theo PROGRESS, còn phải kiểm tra managed Postgres/restore khi triển khai. Email cần dịch vụ và cấu hình production; không coi tải cục bộ là cam kết sức chứa triển khai.
- PvP 52 tuần, bảo mật báo cáo, reconnect muộn, lưu/tiếp tục và các trạng thái mobile/keyboard vẫn cần nghiệm thu thực tế. Không gọi checklist chưa đánh dấu là đã qua kiểm thử.
