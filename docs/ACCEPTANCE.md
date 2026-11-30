# Danh sách nghiệm thu người dùng — Thương Chiến Online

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
