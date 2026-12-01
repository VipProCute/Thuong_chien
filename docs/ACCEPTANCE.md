# Danh sách nghiệm thu người dùng — Thương Chiến Online

**Trạng thái: checklist để thực hiện, không phải biên bản PASS.** Phần 1–4 giữ luồng M1: PvE 12 tuần và smoke PvP ba tuần. [Phần 5](#5-beta--checklist-chưa-thực-hiện) bổ sung nghiệm thu Beta **52 tuần**, không thay checklist M1.

Trước khi làm, đọc [PROGRESS — “Not wired yet”](PROGRESS.md), [PLAN-BETA §1](PLAN-BETA.md#1-release-boundary-and-present-state), [quyết định Beta](content-beta/decisions.md) và [beta-gates](beta-gates.md). Module engine/UI fixture chưa nối API không được tính là nghiệm thu web. Shop lifecycle đã nối engine (T220), nhưng hiệu ứng/kênh (T240), risk (T241), chuyển ngành (T256), DTO và UI còn trong chuỗi tích hợp; đối chiếu trạng thái mới nhất.

**Chọn đúng fixture:** server mới mặc định 52 tuần và nội dung Beta; không dùng trận mới mặc định rồi mong kết thúc ở tuần 12. Coordinator chuẩn bị fixture/save M1 `an-phu-m1` 12 tuần cho phần 2, qua công cụ tester khi đã hỗ trợ hoặc fixture kiểm thử được duyệt. Nếu chưa có cách tạo fixture đúng, ghi **BLOCKED**, không sửa trực tiếp DB hay báo PASS. Định dạng 12 tuần chỉ dành kiểm thử, không thêm vào setup người chơi. Ghi phiên bản và cấu hình thực tế cho cả hai lượt.

## 1. Chuẩn bị

- [ ] Mở terminal tại thư mục gốc dự án và chạy `npm run dev:server`.
- [ ] Mở terminal thứ hai tại thư mục gốc dự án và chạy `npm run dev:web`.
- [ ] Mở [http://localhost:5173/](http://localhost:5173/) trong trình duyệt. Trang chủ có **Tiếp tục trận** nếu còn trận chưa xong; chọn **Tiếp tục** để mở lại trận đó. Chọn **Chơi với máy** → **Bắt đầu chơi** để tạo trận PvE; dùng URL `http://localhost:5173/?pve=1` nếu cần mở trực tiếp.
- [ ] **Đúng:** trang tải được; nếu có lỗi kết nối, kiểm tra hai máy chủ đã chạy rồi tải lại.

### Đăng nhập (không bắt buộc để chơi)

- [ ] Từ trang chủ, chọn **Đăng nhập** hoặc mở `http://localhost:5173/?signin=1`; nhập email và bấm **Gửi liên kết đăng nhập**.
- [ ] Khi phát triển cục bộ, tìm liên kết trong log của server (dùng địa chỉ thử nghiệm, không dùng tài khoản thật); mở liên kết trong đúng trình duyệt đã yêu cầu đăng nhập.
- [ ] Trên trang xác nhận, kiểm tra email được che một phần rồi bấm **Xác nhận đăng nhập**. Thử mở liên kết trong trình duyệt khác; yêu cầu phải bị từ chối và nhắc quay lại đúng trình duyệt.
- [ ] **Đúng:** chỉ thao tác xác nhận mới đăng nhập; liên kết mở ở trình duyệt khác không đăng nhập được. Có thể chơi thử mà không đăng nhập.
- Ghi chú: __________________________________________________________

## 2. PvE — chơi đủ 12 tuần

### SETUP — Chọn khu và ngành

- [ ] Trên bản đồ An Phú, chọn một khu đang mở; xem tên khu, khách hàng, đặc điểm thị trường và kho xuất phát.
- [ ] Xem **Mùa vụ trong trận**: có lịch 12 tuần và tên/hiệu ứng mùa.
- [ ] Xem thông tin công khai của khu và ngành, rồi chọn ngành.
- [ ] Bấm **Sẵn sàng**.
- [ ] **Đúng:** khu/ngành đã chọn được dùng để bắt đầu trận; bản đồ, mùa vụ và thông tin công khai hiển thị.
- Ghi chú: __________________________________________________________

### DMS — Điều hành kinh doanh

- [ ] Mở tab **DMS**. Xem **Bản tin ngành · … việc cần xem**; nếu có cảnh báo, mở cảnh báo để đến đúng cụm tạp hóa.
- [ ] Trong bảng **Cụm tạp hóa × SKU**, kiểm tra cụm, SKU, **Đơn chờ** và **Giới hạn giao / ngày**. Thử đổi giới hạn giao bằng điều khiển số lượng.
- [ ] Xem **Tin thị trường** khi phần này xuất hiện.
- [ ] **Đúng:** mở cảnh báo đưa tới cụm liên quan; giới hạn giao có thể chỉnh trong tuần chuẩn bị và thay đổi hiện ở bản nháp.
- Ghi chú: __________________________________________________________

### ERP — Tài chính và nguồn lực

- [ ] Mở tab **ERP**. Trong **Soạn PO**, chọn **SKU**, **Nguồn cung**, nhập số lượng hoặc dùng **Số lượng nhanh**.
- [ ] Bấm **Cập nhật nháp**; kiểm tra PO, giá vốn, thành tiền và thời gian hàng về trong **Đơn mua hàng (PO)**.
- [ ] **Đúng:** PO xuất hiện dưới dạng nháp, tiền mặt còn sau các PO nháp được tính lại; không gửi đơn nếu không muốn mua hàng.
- Ghi chú: __________________________________________________________

### HRMS — Nhân sự

- [ ] Mở tab **HRMS**. Trong **Tuyển hoặc giảm theo nhóm**, chọn số lượng và thử **Tuyển …** cho một vai trò; xem thay đổi ở **Bản nháp** và quỹ lương dự kiến.
- [ ] Thử **Giảm …** cho vai trò có nhân sự (có thể dùng **Hoàn tác** để bỏ thay đổi không muốn giữ).
- [ ] **Đúng:** tuyển/giảm được ghi vào bản nháp, số người và quỹ lương dự kiến cập nhật; nhân viên tuyển mới nhận việc từ tuần sau.
- Ghi chú: __________________________________________________________

### Chốt tuần và xem báo cáo

- [ ] Bấm **Sẵn sàng**. Chờ tuần được xử lý; tiếp tục qua tuần bằng **Tuần tiếp**.
- [ ] Trên **Báo cáo tuần**, kiểm tra **Tiền mặt cuối tuần**, **Lợi nhuận tuần**, **Thị phần**, **Giao hàng, bán tại quầy và tồn theo vị trí**, cùng các cảnh báo.
- [ ] Đọc **Tin thị trường tuần tới** nếu có. Quay lại DMS ở tuần chuẩn bị tiếp theo để xem cảnh báo và điều chỉnh kế hoạch.
- [ ] Lặp lại cho đến hết tuần 12.
- [ ] **Đúng:** báo cáo tuần đã chốt không đổi khi tải lại; giao, bán và tồn được hiển thị theo cụm/SKU; tin thị trường tuần tới và cảnh báo xuất hiện khi có dữ liệu.
- Ghi chú: __________________________________________________________

### Tuần 12 — tổng kết

- [ ] Sau khi tuần 12 hoàn tất, mở **Tổng kết trận đấu**.
- [ ] Kiểm tra **Tổng lợi nhuận 12 tuần**, **Tiền mặt cuối trận**, **Thị phần tuần cuối** và **Kết quả từng tuần**.
- [ ] **Đúng:** có kết quả cho 12 tuần; trạng thái đã chốt và giữ nguyên khi tải lại.
- Ghi chú: __________________________________________________________

## 3. PvP — hai trình duyệt, ba tuần

Dùng hai trình duyệt khác nhau hoặc một cửa sổ thường và một cửa sổ riêng tư. Hai người cần cookie riêng; không dùng chung hồ sơ trình duyệt.

- [ ] Cả hai mở `http://localhost:5173/?pvp=1`. Người thứ nhất điền **Tên hiển thị** và bấm **Tạo phòng**.
- [ ] Người thứ nhất chia sẻ **Mã mời**. Người thứ hai nhập tên và mã vào **Vào phòng**, rồi bấm **Vào phòng**.
- [ ] Trong **Phòng chơi**, kiểm tra hai ghế có đúng tên và trạng thái **Đang kết nối**. Chủ phòng bấm **Bắt đầu**.
- [ ] Cả hai xác nhận khu/ngành bằng **Sẵn sàng**. Khi một người đã sẵn sàng, kiểm tra bảng chờ **Đã sẵn sàng — chờ người chơi khác**; khu/ngành chưa được công bố trước khi chốt.
- [ ] Chơi đủ ba tuần. Mỗi tuần, cả hai đặt quyết định và bấm **Sẵn sàng**; sau khi tuần chạy, mỗi người xem báo cáo riêng của doanh nghiệp mình.
- [ ] Trên báo cáo, bấm **Đã xem xong**. Kiểm tra thông báo **Chờ người khác xem báo cáo…**; tuần mới tự tiếp tục sau khi hai người xác nhận hoặc hết thời gian chờ.
- [ ] Khi đang ở một tuần, đóng tab của một người chơi và chờ hơn 10 giây. Ở trình duyệt còn lại, kiểm tra ghế đó hiện **Mất kết nối — NPC tạm chơi** và trận vẫn tiếp tục.
- [ ] Mở lại URL/phòng bằng đúng hồ sơ trình duyệt của người vừa ngắt kết nối. Kiểm tra người chơi trở lại ghế của mình và có thể tiếp tục trận.
- [ ] **Đúng:** hai người ở đúng ghế, trạng thái sẵn sàng/chờ và xác nhận báo cáo hiển thị; báo cáo của mỗi người chỉ thuộc doanh nghiệp của họ; ghế mất kết nối được NPC tạm điều khiển rồi người chơi có thể quay lại.
- Ghi chú: __________________________________________________________

## 4. Báo lỗi

Nếu có điểm không đúng, hãy trả lời trong cuộc trò chuyện với:

- URL đang mở (che mã mời nếu không muốn chia sẻ).
- Tuần và màn hình/tab đang xem.
- Bước vừa thực hiện và điều đã xảy ra so với điều mong đợi.
- Ảnh chụp màn hình nếu có; che tên hoặc thông tin riêng tư không muốn chia sẻ.

## 5. Beta — checklist chưa thực hiện

**Toàn bộ mục dưới đây để chạy sau khi tích hợp; D06 không thực hiện các bước này.** Mỗi mục ghi **PASS / FAIL / BLOCKED**, phiên bản, tuần, bằng chứng và người kiểm tra. `BLOCKED` khi chỉ có module engine hoặc panel fixture; không đánh dấu PASS bằng ảnh mockup. Các lượt nặng, full harness, tune NPC và thí nghiệm do coordinator chạy trên **Modal**, không chạy trên máy người dùng. Hướng dẫn runner/preset ở [README](../README.md#kiểm-thử-và-thí-nghiệm) và [TEACHING](TEACHING.md).

### 5.1. Khóa phiên bản và điều kiện chạy

- [ ] Ghi ref/SHA, phiên bản contracts, `contentVersion`, thời lượng, market/NPC model, cờ sự kiện/risk, loại DB và số công ty. Chọn `an-phu-beta`, 52 tuần; không áp cấu hình mới vào save M1.
- [ ] Kiểm tra đủ **8 công ty**: PvE **1 người + 7 NPC**, PvP người + NPC lấp ghế. Bảy hồ sơ NPC khác nhau, không nhân bản ba hồ sơ cho đủ số lượng. Hiện luồng tạo PvE/`runMatch` còn 1+3: mục này **BLOCKED** cho đến khi nối đủ ghế.
- [ ] Kiểm tra preset tham chiếu: `BETA_PRESET` = 52 tuần, `logit-v3`, `utility-v2`, sự kiện `on`, `stateRules: 'v2'`, `capacityRule: 'neutral'`, `priceMath: 'integer'`; truyền nội dung Beta riêng. Preset không thay kiểm tra số ghế hoặc trạng thái nối module.
- [ ] Chuẩn bị hai hồ sơ trình duyệt, bộ fixture có tiền/hàng/quyền công nghệ phù hợp, bản desktop/mobile và môi trường lưu/khôi phục riêng. Không dùng tài khoản hay dữ liệu production.
- Kết quả / bằng chứng: _______________________________________________

### 5.2. Setup, lịch và đủ 52 tuần

- [ ] Setup hiển thị **5 vùng và 20 ngành**, thông tin công khai, điều kiện bảo quản và lý do khóa tổ hợp không hợp lệ; không đếm vùng đóng/không có cầu như vùng đã chơi được. Không lộ cầu ẩn, seed hay sự kiện tương lai.
- [ ] Kiểm tra lịch 52 tuần, mùa vụ và rollover lịch năm theo tuần bắt đầu; HUD/báo cáo không còn giới hạn 12 tuần. 12 tuần không xuất hiện như lựa chọn trận chuẩn cho người chơi.
- [ ] Chơi qua các mốc 12→13, 26, 51→52 ở PvE. Tuần 12 không kết thúc trận; báo cáo tuần 52 kết thúc đúng một lần, không có tuần 53. DMS/ERP/HRMS cơ bản vẫn hoạt động và giữ bản nháp đúng tuần.
- [ ] Tải lại ở PREPARE/REPORT và sau khi kết thúc; báo cáo đã chốt không đổi, lịch sử/tổng kết không bị cắt còn 12 tuần.
- Kết quả / bằng chứng: _______________________________________________

### 5.3. Công nghệ — shop đến hiệu ứng thật

- [ ] Mở shop từ ERP và nút nhanh HUD; có năm offer, giá/sao/phí tuần/tên nhà cung cấp hư cấu. Kiểm tra trạng thái đầu tiên, hết hàng, thiếu tiền, bench đầy, lỗi tải và thử lại.
- [ ] Mua, reroll, focus, lock shop và mua trực tiếp ACTIVE khi hợp lệ; nháp tiền HUD và số lần reroll khớp server. Reroll tối đa ba lần/tuần; SOLD không tự refill. Gửi lại yêu cầu hoặc tải lại không tạo offer/lượt chi tiêu miễn phí.
- [ ] Kiểm tra bench, equip/unequip, nâng cùng SKU vendor×family, bán và nâng sức chứa. Một family chỉ có một SKU được trang bị; thử sai điều kiện/thiếu chỗ không mất tiền. Ngưỡng 3★ của trận 52 tuần là tuần 10.
- [ ] Chốt mua/trang bị và xác minh **hiệu ứng từ tuần sau**, không ngay lúc mua; DMS/ERP/HRMS mở đúng quyền, phí và bonus được áp thực trong engine, không chỉ hiển thị nhãn.
- [ ] Thiếu phí duy trì tạo một nghĩa vụ và đình chỉ, không xóa sản phẩm; trả nợ khôi phục đúng thời điểm. Bán/unequip không xóa nợ, đơn hàng hay cam kết đã có. Phân biệt tài sản công nghệ với phí; tiền thu bán là 40% khoản mua/nâng cấp thực trả, làm tròn xuống.
- Kết quả / bằng chứng: _______________________________________________

### 5.4. Kênh GT, chuỗi riêng và online

- [ ] Kiểm tra mở địa điểm/kênh với điều kiện công nghệ, chi phí và hợp đồng từ content; thử thiếu quyền/tiền, địa điểm tranh chấp, đóng và mở lại. Hạ công nghệ không xóa site, nợ, đơn hay kênh đã mở.
- [ ] Đặt hàng và theo dõi tồn kho/giao/fulfilment của từng kênh; không bán vượt hàng, năng lực hoặc ví khách. GT sell-in và sell-out không bị ghi nhận doanh thu hai lần; doanh thu/giá vốn/phí của cửa hàng riêng và online đúng loại.
- [ ] Đối chiếu phí marketplace/thanh toán/hoàn hàng, chi phí D2C, tiền về và công nợ theo content; tên marketplace hư cấu. Ngành/hàng không đủ điều kiện online bị khóa với lý do, không cho mua nhờ đổi tab hay gửi lại nháp.
- Kết quả / bằng chứng: _______________________________________________

### 5.5. Rủi ro, phòng vệ và bảo hiểm

- [ ] Tách tin mùa/sự kiện cầu, sự cố cyber ngẫu nhiên, thẻ gián đoạn và thiên tai. Chỉ mô phỏng trừu tượng trong game, không có hành động mạng thật; kiểm tra “Hòa bình” của Tutorial/Casual đúng cấu hình.
- [ ] Thẻ khóa trước tuần 8; từ tuần 8 kiểm tra mục tiêu hợp lệ, chi phí tối đa 10% tiền đầu vòng, nhịp một thẻ mỗi ba vòng, shield/hoàn tiền và giới hạn chống tập trung mục tiêu. UI chỉ liệt kê mục tiêu hợp lệ và số lượng còn lại, không tiết lộ shield từng đối thủ.
- [ ] Trong fixture PvP được phép, hai người thử thẻ lên nhau; phòng vệ/counter và kết quả được xử lý server, báo cáo không lộ draft hay thông tin tình báo không được phép. Trần ảnh hưởng sản lượng tuần là 25%.
- [ ] Dùng fixture seeded để kiểm tra thiên tai, mất hàng và claim; không lặp ngẫu nhiên đến khi có sự kiện rồi coi là kiểm thử đầy đủ. Tổn thất hàng do ngập tối đa 15%; bảo hiểm tính phí 0,3% tồn kho bình quân/tuần, hiệu lực tuần sau mua và bồi thường 80% **giá vốn mất** sau 14 ngày, không bồi thường doanh thu mất. Theo quyết định Beta hiện tại không deductible/ceiling bổ sung.
- Kết quả / bằng chứng: _______________________________________________

### 5.6. Dữ liệu và chuyển ngành

- [ ] DWH 1/2/3★ chỉ mở lịch sử 4/12/52 tuần theo quyền; không DWH vẫn xem được tuần trước. BI dùng dữ liệu thật của chính doanh nghiệp; Forecast cần DWH và bốn tuần lịch sử, horizon ba tuần, không đọc RNG/sự kiện ẩn tương lai.
- [ ] Chuyển ngành có preview chi phí, downtime và cảnh báo chuyển quá muộn; tồn kho cũ, khoản phải trả/phải thu, khoản vay và lịch sử không biến mất. Trường hợp thời gian còn lại ≤ downtime + payback được cảnh báo, không tự khóa chỉ vì muộn.
- Kết quả / bằng chứng: _______________________________________________

### 5.7. Điểm cuối trận và bảng xếp hạng

- [ ] Sau tuần 52, tổng kết đủ 52 tuần, xếp hạng 8 công ty và phần điểm server: **45% vốn chủ + 30% lợi nhuận lũy kế + 15% thị phần + 10% sức chống chịu**, hiển thị thang **0–200**; không thay bằng “tiền mặt nhiều nhất” hoặc chỉ lợi nhuận tuần cuối.
- [ ] Đối chiếu thị phần bình quân bốn tuần cuối với mẫu số toàn bản đồ gồm nguồn cung địa phương; tài sản/nợ và giá trị thanh lý công nghệ khớp ledger. Ghi các mục tiêu chuẩn hóa đang dùng; mục tiêu tạm không được mô tả là đã cân bằng.
- [ ] Dùng fixture có hòa điểm và mất khả năng thanh toán để kiểm tra thứ tự: doanh nghiệp còn khả năng thanh toán đứng trước; hòa dùng vốn chủ, bao phủ tiền rồi ID ổn định. Tất cả người chơi thấy cùng kết quả cuối, không lộ báo cáo chi tiết riêng của người khác.
- [ ] Reload, retry xác nhận và khởi động lại server sau kết thúc: kết quả không đổi, không phát sinh thêm phí, ledger hay tuần.
- Kết quả / bằng chứng: _______________________________________________

### 5.8. PvP dài hạn, lưu/tiếp tục và giao diện

- [ ] Chạy đủ 52 tuần với phối hợp người/NPC, gồm hai và tám người; kiểm tra Ready/report barrier, deadline, báo cáo từng ghế và đồng thời gửi lệnh. Không dùng kết quả smoke ba tuần M1 thay bằng chứng 52 tuần.
- [ ] Ngắt/kết nối lại ở tuần 13 và 51, lúc đã Ready và lúc đang xem báo cáo; NPC tiếp quản hợp lệ, người quay lại đúng ghế, không lộ nháp hoặc lấy báo cáo của ghế khác.
- [ ] Restart mid-match và retry giao dịch trên SQLite/PostgreSQL trong môi trường thử: không nhân đôi mua/reroll/claim/ledger; kết quả tiếp tục khớp lượt không gián đoạn. Coordinator đính kèm bằng chứng hash/replay và rollback; giữ replay save M1 byte-identical.
- [ ] Kiểm tra home **Tiếp tục trận** và khôi phục phiên; managed Postgres/restore phải được kiểm tra ở môi trường triển khai, không chỉ dựa vào suite local/Modal.
- [ ] Shop/kênh/risk/data/switch/tổng kết hoạt động bằng bàn phím, focus nhìn rõ, desktop/mobile; có loading/empty/error/locked và retry không mất nháp. Không có tên vendor/marketplace thật trong nội dung người chơi thấy.
- Kết quả / bằng chứng: _______________________________________________

### 5.9. Bằng chứng headless và cổng phát hành (coordinator)

- [ ] Lưu CSV, manifest, SHA/ref, cấu hình và log Modal cho 52 tuần, replay, bảo toàn tiền/hàng và từng gate trong [beta-gates](beta-gates.md). Chạy lại đối chứng cùng phiên bản/seed, ghi rõ events on/off; không sao chép nhãn PASS từ M1.
- [ ] Chạy `long-run` như **chẩn đoán đối chứng M1 52 tuần** (`logit-v2`/`utility-v1`, sự kiện bật, 10 seed mặc định), đọc các khối bốn tuần để tìm suy giảm; không dùng nó chứng minh full Beta hay chấm điểm chính thức. Thí nghiệm Beta riêng phải chứng minh đủ nội dung, 8 ghế và các hệ thống đã nối.
- [ ] Chỉ kết luận Beta sẵn sàng khi không còn mục release-blocking FAIL/BLOCKED và có bằng chứng cho G1–G4, NPC, shop/kênh/risk/chuyển ngành, lưu/khôi phục và 52 tuần PvE/PvP. Dữ liệu cân bằng vẫn là giả định trò chơi, không chứng nhận thị trường thực.
- Kết luận / mục còn chặn / đường dẫn bằng chứng: ______________________
