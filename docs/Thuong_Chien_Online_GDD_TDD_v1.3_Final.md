# Thương Chiến Online — Thiết kế trò chơi và đặc tả kỹ thuật
**Bản bàn giao v1.3 Final · 26/11/2026 · PO đã duyệt toàn bộ thay đổi v1.3**  
**Nền tảng** Web trên máy tính và điện thoại. **Chế độ đầu tiên** Một người chơi cạnh tranh với doanh nghiệp do máy điều khiển (PvE).

Bạn điều hành một doanh nghiệp phân phối hàng tiêu dùng ở An Phú. Trước trận, bạn đọc bản đồ, chọn khu và ngành. Mỗi tuần, bạn có 30 giây để quyết định rồi quan sát bảy ngày bán hàng diễn ra. Khi một đối thủ cùng bán mì gần cổng nhà máy, bạn có thể giành kệ, đổi tuyến giao, chuyển ngành hoặc đầu tư cửa hàng của mình. Kết quả thể hiện qua tiền thực thu, lợi nhuận và lượng hàng đến tay khách.

| Nội dung bàn giao | Phạm vi |
|---|---|
| Bản chơi thử | 1 thành phố, 2 khu có thể chọn, 4 ngành, 1 người và 3 NPC, 12 tuần. Luồng tích hợp đầu tiên chạy trọn 1 tuần |
| Beta dự kiến | Trên bản đồ chung mở 3–5 khu, 20 ngành, 1 người và 7 NPC. Thử hai độ dài 26 và 52 tuần |
| Giao diện lấy làm cơ sở | Xem bản đồ lớn trước trận. Trong tuần, DMS là màn hình điều hành bán hàng với minimap. Có thể mở lại bản đồ lớn. ERP quản lý tài chính, HRMS quản lý nhân sự |
| Đội hình triển khai đề xuất | Một lead người cùng 10 agent trưởng nhóm, mỗi agent điều phối nhiều subagent. Phân công ở mục 12.2, lịch 5 ngày ở mục 12.4, bài nghiệm thu đầu tiên ở mục 12.3 |
| Mức kiểm chứng | Có nghiên cứu nền và phép thử thành phần ở mục 4.10–4.11, gồm mô phỏng lại shop theo luật nâng sao v1.3. Kinh tế đối kháng, kênh online và thiên tai mới có phép tính tay ở mục 7.6, 4.12, 8.4. Bản chơi được, benchmark toàn trận và playtest với người thật là các mốc tiếp theo |

Mục 0 phân biệt yêu cầu của chủ dự án (PO) với phương án thiết kế. Các luật D08, D10, D18, D19, D20 đã được PO duyệt ngày 26/11/2026; con số đi kèm là giá trị mặc định cho lần triển khai đầu và vẫn được chỉnh qua thí nghiệm ở mục 12.5. Giá, hệ số hành vi, tỷ lệ shop, chi phí chuyển ngành và điều kiện mở chuỗi là tham số dùng để kiểm chứng. Danh mục phần mềm dùng tên vendor theo yêu cầu của PO. Giá và hiệu ứng trong game là hư cấu. Việc sử dụng thương hiệu khi phát hành vẫn cần rà soát. Trong tài liệu, MUST chỉ phần bắt buộc của từng mốc, LATER chỉ phần để sau beta.

**Thay đổi so với v1.2**

| Hạng mục | v1.2 | v1.3 | Mục |
|---|---|---|---|
| Nâng sao | Gom 1/3/9 bản cùng SKU | SKU đã sở hữu xuất hiện lại trong shop là offer nâng cấp: lần mua thứ hai lên 2★, lần thứ ba lên 3★ | 5.5, 4.11 |
| ATTT | Sự cố ngẫu nhiên 0,15%/tuần; đối kháng để dành cho PvP | Từ tuần 8, người chơi và NPC mua được thẻ đối kháng nhắm vào nhau. Mức phòng thủ hiển thị theo dải, SOC truy vết bên tấn công | 7.5, 7.6 |
| Kênh bán | Tạp hóa (GT) và chuỗi riêng | Thêm kênh online: gian hàng trên sàn và web D2C riêng. Gói mở rộng C21 Thời trang cơ bản | 4.12 |
| Thiên tai | Chưa có | Bão/ngập theo mùa có cảnh báo trước, sự cố trung tâm dữ liệu; Backup/DR, Cloud, bảo hiểm và kho dự phòng là các cách đối phó | 8.4 |
| Triển khai | Lead + 3 agent, roadmap S0–S6 | Lead + 10 agent trưởng nhóm có subagent, lịch 5 ngày | 12.2, 12.4 |
| Seed từ nghiên cứu | — | Phản ứng hết hàng bốn nhánh, độ nhạy giá theo ngành, tồn nhà phân phối, biên tạp hóa, cách tính công nghệ vào vốn chủ | 4.13, 8.3 |


## 0. Luật thiết kế và các lựa chọn cho bản chơi thử

| ID | Luật | Trạng thái |
|---|---|---|
| D01 | Một người chơi cạnh tranh NPC trong một thị trường chung; multiplayer sau | PO |
| D02 | 30 giây quyết định, sau đó mô phỏng 7 ngày; không can thiệp lúc resolve | PO |
| D03 | Chỉ ba app điều hành DMS, ERP, HRMS; Marketplace nằm trong ERP | PO / cách bố trí đề xuất |
| D04 | DMS khởi đầu miễn phí; ERP/HRMS có công cụ thủ công miễn phí; không thuộc vendor, không chiếm slot | DMS miễn phí: PO; hai app thủ công: đề xuất |
| D05 | Cả 3 active app chọn vendor; nâng sao mở thêm quyền thao tác, giữ các tính năng sao thấp; không cần buff hiệu suất riêng | PO |
| D06 | WMS/TMS/Camera AI và các công nghệ khác chạy nền; nâng sao tăng hiệu quả, đổi vendor để thay build | PO |
| D07 | Tên vendor thật, ngưỡng stack khác nhau; Bkav 2/3/4/5; sao không tăng stack | PO / ngưỡng chi tiết đề xuất |
| D08 | Mua lại đúng SKU đã sở hữu (family × vendor) là nâng cấp. Lần xuất hiện kế tiếp trong shop là offer lên 2★, sau đó lên 3★; mỗi SKU tối đa ba lần mua | PO duyệt 26/11/2026; giá nâng cấp 2×/3× và vòng mở 3★ là mặc định, chỉnh theo B-3 |
| D09 | Shop xoay vòng, reroll, lock, kho công nghệ; 1 active SKU/family | đề xuất từ TFT |
| D10 | ATTT passive. Sự cố ngẫu nhiên vẫn hiếm. Từ tuần 8, mọi doanh nghiệp trong trận (người và NPC) chi tiền ảo mua được thẻ đối kháng nhắm vào đối thủ. Tất cả chỉ là event mô phỏng trên doanh nghiệp ảo | PO duyệt 26/11/2026; giá thẻ, tác động, giới hạn là mặc định, chỉnh theo B-8 |
| D11 | Vòng chơi lưu chính sách cũ, tính năng nâng cao không bắt buộc bấm; không ép mua mọi giải pháp | đề xuất |
| D12 | Bản chơi thử 12 vòng, 1+3 NPC và 4 ngành; beta 26/52 vòng, 1+7 NPC, 20 ngành chung một thị trường; 500M tiền ảo | đề xuất chia milestone |
| D13 | Người chơi/NPC tự chọn ngành, được chọn trùng và chuyển giữa trận; cạnh tranh theo cụm khách và ngành | PO |
| D14 | GT có từ đầu; đầu tư chuỗi riêng là tùy chọn, có thể phối hợp các kênh. Đề xuất gate mở mới là DMS, ERP và TMS cùng đạt ≥2★ | chọn kênh: PO; mốc sao: seed để test |
| D15 | Thị phần dựa trên hàng khách cuối mua. Đại lý mua sỉ, điều hàng nội bộ và bán lẻ là ba nghiệp vụ riêng | thiết kế engine |
| D16 | Một bản đồ An Phú cho bản đầu. Trước tuần 1 các bên xem điều kiện khu, chọn kín khu và ngành, được chọn trùng, rồi công bố đồng thời | cơ sở triển khai đề xuất |
| D17 | Bản đồ lớn dùng để chọn địa bàn. DMS kèm minimap là bố cục thử đầu tiên trong tuần | theo hai ảnh phác thảo, cần playtest |
| D18 | Kênh online là kênh bán thứ ba: gian hàng trên sàn mở được từ đầu, web D2C riêng cần DMS ≥1★ và CRM ≥1★. Web D2C tạo exposure cho sự cố kênh số | PO duyệt 26/11/2026; gate và phí là mặc định, chỉnh theo B-10 |
| D19 | Thiên tai và sự cố hạ tầng theo mùa, có cảnh báo trước và có cách đối phó không cần công nghệ. Không dùng để ép mua | PO duyệt 26/11/2026; tần suất và trần là mặc định, chỉnh theo B-9 |
| D20 | Tiền mua và nâng cấp công nghệ ghi thành tài sản, tính vào vốn chủ theo giá thanh lý 40%. Mức phòng thủ ATTT hiển thị công khai theo ba dải | PO duyệt 26/11/2026; trọng số điểm chốt sau B-7 |

**Không đổi:** game phải vui trước khi sát ERP ngoài đời. Nền kinh tế và quyết định quản trị mới là lõi; công nghệ là công cụ. Active app tăng tập quyết định hợp lệ; passive tech thay đổi biến nghiệp vụ; vendor tạo synergy. Không xây 20 app quản lý độc lập, không thêm micromanagement, không tiến triển MMO 24/7 trong v1.

### 0.1 Mục lục triển khai

1. Trải nghiệm và vòng đấu; 2. Luật thời gian; 3. Active apps và feature gating; 4. Thị trường, 20 ngành, chuyển ngành, kênh bán và nghiên cứu; 5. Passive catalog; 6. Vendor; 7. ATTT; 8. Tiến trình và điểm; 9. UX; 10. Kiến trúc; 11. QA; 12. Roadmap; 13. Agent workflow; 14. Decision log; 15. Seed config; 16. Checklist bàn giao. Cơ chế shop/nâng sao nằm ở mục 5.5–5.8 và là luật chung cho cả hai nhóm.


## 1. Tầm nhìn và trải nghiệm

### 1.1 Game fantasy

Bạn là CEO một doanh nghiệp thương mại. Mỗi tuần chỉ có một khoảng ngắn để thay đổi kế hoạch. Sau đó nhân viên, kho, vận tải, đối tác và hệ thống tự vận hành. Thị trường phân bổ nhu cầu giữa các công ty theo giá, độ phủ, dịch vụ, thương hiệu, hàng sẵn có. Nhiều doanh nghiệp có thể cùng chọn ngành; người chơi có thể đổi vùng, chuyển ngành hoặc mở chuỗi khi đủ điều kiện. Cuối tuần bạn thấy bảng kết quả, điểm nghẽn, đối thủ và cơ hội đầu tư. Qua nhiều vòng, doanh nghiệp nhỏ trở thành công ty có năng lực cạnh tranh lớn.

Tương tự TFT: tiền mặt là tài nguyên; sản phẩm/nhân sự/điểm bán là năng lực; phần mềm là trang bị; vendor là tộc; nhóm năng lực công nghệ có thể là hệ; mỗi tuần là một vòng giao tranh kinh tế. Không sao chép IP, art, giao diện, tên gọi đặc thù của game tham chiếu.

### 1.2 Trụ cột

- **Dễ thao tác:** hiểu quyết định trong một màn hình; không yêu cầu biết thuật ngữ ERP/DMS từ đầu.
- **Khó làm chủ:** lựa chọn giá, hàng, nhân lực, công nghệ, an toàn và tích lũy vốn có đánh đổi.
- **Kinh tế có nhân quả:** doanh số bị giới hạn bởi nhu cầu, hàng và năng lực; lợi nhuận không đồng nghĩa tiền mặt.
- **Trang bị hữu dụng:** buff có phạm vi, có chi phí, thấy giá trị bằng số liệu; không cần UI riêng cho WMS/TMS.
- **Nhiều build:** doanh nghiệp tối ưu chi phí, mở rộng nhanh, giữ khách, dữ liệu hoặc chống chịu đều có đường thắng.
- **Công bằng:** timer tính theo luật, không theo tốc độ tải UI; NPC không đọc lệnh chưa công bố, không có tài nguyên bí mật vô hạn.

### 1.3 Chế độ

| Chế độ | Chuẩn bị | Vận hành + tổng kết | Lưu/thoát | Phạm vi |
|---|---|---|---|---|
| Tutorial | Không giới hạn | Bấm tiếp | Có | MVP |
| Standard PvE | 30s | 10s + 5s (có thể skip animation) | Cuối vòng; pause/unranked | MVP |
| Casual PvE | 60s hoặc không giới hạn | Có thể skip | Có | Beta |
| Hardcore PvE | 30s | 10s + 5s | Không pause trong vòng; checkpoint | Sau beta nếu cần |
| PvP | 30s server-authoritative | Cùng snapshot, reveal đồng thời | Reconnect, không pause cá nhân | LATER |

Không có tiến triển khi offline. Standard pause là chế độ luyện tập/cá nhân, không so kỷ lục với hardcore. 52 × 45s = 39 phút danh nghĩa chưa tính pause/tutorial. Vertical slice chỉ 12 vòng ~9 phút; beta 26 hoặc 52 vòng sau thử nghiệm nhịp chơi. Mỗi trận mới reset tiền, công nghệ, vendor stack; meta progression chỉ cosmetic/tutorial/unlock kịch bản không tạo lợi thế ranked.

## 2. Vòng đấu, trạng thái và giới hạn thao tác

```mermaid
stateDiagram-v2
  [*] --> SETUP
  SETUP --> PREPARE: chốt khu và ngành, công bố đồng thời
  PREPARE --> LOCKED: ready hoặc hết giờ
  LOCKED --> RESOLVING: chốt lệnh hợp lệ
  RESOLVING --> REPORT: 7 ngày hoàn tất, commit
  REPORT --> PREPARE: vòng mới
  REPORT --> FINISHED: đạt điều kiện kết thúc
  FINISHED --> [*]
```

| Pha | Luật |
|---|---|
| SETUP | Hiện bản đồ chung, cho chọn khu và ngành, công bố cặp lựa chọn khi mọi bên đã chốt. Đồng hồ tuần 1 bắt đầu ở PREPARE. |
| PREPARE | Hiển thị snapshot đầu tuần, lệnh dự thảo, ngân sách khả dụng. Người chơi thay đổi giá, nhập hàng, mở điểm bán, tuyển, mua phần mềm. NPC chuẩn bị trên cùng snapshot. |
| LOCKED | Đóng nhận lệnh; validate quyền, tiền, giới hạn, idempotency; không thực hiện nửa giao dịch. |
| RESOLVING | Áp lệnh đồng thời theo thứ tự pha xác định; chạy 7 substep ngày. Người chơi không sửa lệnh. Animation chỉ phát lại kết quả, không quyết định kết quả. |
| REPORT | Hiển thị 3 KPI, biến động thị phần, lợi nhuận, tiền, top 3 vấn đề, 1–2 cơ hội. Mở chi tiết nếu cần, vẫn chỉ dùng 3 app. |

### 2.1 Quy tắc UX 30 giây

- Mục tiêu 3–5 **quyết định có ý nghĩa** mỗi vòng; không giới hạn cứng số click. Tối đa 3 cảnh báo ưu tiên, các cảnh báo khác thu gọn.
- Giá bán, mức tồn mục tiêu, lương, cấu hình tự động được giữ từ vòng trước. Không bắt nhập lại hàng nếu quy tắc bổ sung đã bật.
- Có sẵn preset giá (tiết kiệm/cân bằng/cao cấp), preset lượng nhập (0 / đủ 1 tuần / đủ 2 tuần), tuyển theo nhóm, phím tắt `1/2/3`, undo draft và nút Ready.
- Mọi app có một thanh KPI chung (cash, profit tuần trước, market share, tồn, cảnh báo) và thời gian. Không có modal blocking khi gần hết giờ.
- Nếu không thao tác: giữ chính sách cũ, không tự mua phần mềm/tuyển mới/vay mới. NPC nhân viên chạy theo chính sách; nếu tồn thiếu thì báo, không tạo hàng miễn phí.
- Hết giờ tự chốt những draft hợp lệ đã xác nhận; những lệnh thiếu tiền hoặc xung đột bị từ chối rõ ràng. Ngân sách dự thảo được reserve để tránh chi hai lần. Undo chỉ trước lock.
- Tutorial cho xem đầy đủ kiến thức; tooltip ngắn trong trận. Mọi menu mua công nghệ truy cập từ ERP, không phải app điều hành thứ tư.
- Không cố tình làm chậm giao diện basic để buộc mua phần mềm; lợi ích của công nghệ là thông tin, tự động hóa, hiệu quả nghiệp vụ thật trong mô hình.

### 2.2 Kịch bản một vòng

Đầu tuần: tiền 220M, giá vốn 7.000đ, bán 10.000đ, hàng đủ 4 ngày, chi phí giao hàng tăng. Người chơi dùng DMS đặt giá 10.500đ cho nhóm sản phẩm, ERP nhập thêm 80M tiền hàng và cân nhắc TMS 20M, HRM giữ nguyên nhân sự. Chốt vòng. Trong 7 ngày, đơn mua về sau lead time, người mua phân bổ nhu cầu, bán hàng, xuất kho, giao hàng, thu tiền và trả chi phí. TMS chỉ giảm chi phí biến đổi thuộc vận tải nếu có phát sinh. Cuối vòng hệ thống báo số tiền tiết kiệm và các điểm bán thiếu hàng; tiền chưa thu không được tính là cash.


## 3. Ba ứng dụng chủ động — Active Systems

Ba tab luôn hiện hữu ngay vòng 1. DMS Generic (0 sao) được cấp miễn phí; ERP Manual và HRMS Manual là sổ quản trị tối thiểu. Chúng không phải license, không chiếm slot, không tạo stack. Khi trang bị DMS/ERP/HRMS có vendor, giao diện hiện tên vendor/sao và mở feature theo bảng. **Sao cao mở thêm lựa chọn, không tự tăng doanh thu, giảm lương hoặc chi phí nếu người chơi không thiết lập chính sách.** Buff vendor vẫn áp dụng độc lập. Không bán module độc lập trong v1; module là feature mở bởi sao. Nâng sao không mất feature cũ. Dữ liệu và lịch sử không gắn với vendor.

### 3.1 DMS — Kinh doanh

Vendor: Viettel, VNPT, FPT, MISA, Vin, VNG. Các vendor có cùng bộ chức năng theo sao ở beta; khác synergy và xác suất xuất hiện theo tier chung, không có sáu UI khác nhau.

| Sao | Feature ID (cộng dồn) | Thao tác và ảnh hưởng thực tế |
|---|---|---|
| 0 | `dms.basic` | Xem doanh thu, tồn, thị phần; bật/tắt SKU; đặt một hệ số giá chung trên giá tham chiếu SKU; mở cụm tạp hóa tại vùng khởi đầu; điều chỉnh số gói giao cho cụm đối tác hiện có trong lượng họ đề nghị mua; xem ngành và dự toán chuyển ngành |
| 1 | `dms.sku_price`, `dms.region_expand`, `dms.sales_assignment`, `dms.discount` | Giá riêng từng SKU; chọn vùng mở rộng; phân bổ sales; chiết khấu đại lý giảm giá thuần, có thể tăng sức hút |
| 2 | `dms.region_price`, `dms.promotion`, `dms.segment`, `dms.marketing`, `dms.credit_policy` | Giá SKU × vùng; chạy khuyến mãi có ngân sách; nhắm phân khúc giá rẻ/cân bằng/cao cấp; marketing; hạn mức công nợ B2B; quản trị điểm riêng và thử bán khi đủ điều kiện mục 4.8–4.9 |
| 3 | `dms.segment_price`, `dms.competitor_rule`, `dms.exclusive`, `dms.auto_price`, `dms.auto_expand` | Giá theo phân khúc; chính sách giá dựa trên báo cáo công khai vòng trước; hợp đồng độc quyền có phí/thời hạn; tự điều chỉnh giá trong biên độ; mở rộng tự động với hạn mức |

Tại GT, các giá DMS đặt là giá chào sỉ; tại cửa hàng riêng là giá bán cuối trong phạm vi quyền hiện có. Giá hiệu lực: segment-specific > region-specific > SKU > generic; chỉ đọc override được cấp quyền. Không đọc giá dự thảo của NPC. Khi giảm sao, override vượt quyền bị suspend, fallback về mức thấp hơn (không xóa cấu hình); tự động hóa OFF, người chơi chủ động re-enable khi mở lại. Hợp đồng đã ký vẫn thực hiện theo điều khoản; không được tạo mới nếu thiếu quyền. Mở rộng không được miễn phí và phải đủ nhân lực/vốn/thời gian. Discount/promo giảm giá thuần hoặc chi marketing, không cộng doanh thu vô điều kiện.

### 3.2 ERP — Tài chính, nguồn lực, Marketplace

Vendor: Viettel, FPT, MISA, Vin.

| Sao | Feature ID (cộng dồn) | Thao tác và ảnh hưởng thực tế |
|---|---|---|
| 0 | `erp.manual` | Xem cash, lãi/lỗ, tồn/ETA; chọn một nguồn cho từng PO; nhập hàng; thuê kho/vận tải; mua/bán/trang bị phần mềm, nâng sao, đổi vendor; báo cáo rủi ro cơ bản |
| 1 | `erp.multi_supplier`, `erp.credit`, `erp.loan`, `erp.cost_view` | Chia đơn cho nhiều nguồn trong một kế hoạch; kiểm soát hạn mức phải thu/trả; vay/trả nợ; chi phí theo nghiệp vụ |
| 2 | `erp.long_contract`, `erp.budget`, `erp.asset_buy`, `erp.source_mix`, `erp.margin_view` | Hợp đồng nguồn cung dài hạn; ngân sách bộ phận; mua tài sản thay vì thuê; cấu hình tỷ lệ nguồn cung; phân tích lãi theo SKU/vùng; duyệt vốn mở cửa hàng khi đủ điều kiện mục 4.8 |
| 3 | `erp.auto_po`, `erp.investment_plan`, `erp.refinance`, `erp.cash_floor`, `erp.auto_budget` | Tự nhập theo min/target; lịch đầu tư có hạn mức; tái cơ cấu nợ; giữ dự trữ tiền tối thiểu; tự phân bổ ngân sách theo tỷ trọng do CEO đặt |

Mua/ghép/đổi vendor, báo cáo cash và tồn tối thiểu không bao giờ bị khóa. Engine ledger và tính công nợ chạy dù chưa có ERP. Nợ và hợp đồng đang tồn tại không bị hủy khi giảm sao; vẫn cho thanh toán nghĩa vụ cũ. SCM passive tăng độ chính xác/năng lực đáp ứng theo chính sách đã đặt, không cấp feature `erp.auto_po` miễn phí. Chuyển ngành là nghiệp vụ cơ bản. Ngưỡng ba hệ thống áp dụng khi cam kết mở cửa hàng mới. Sản xuất/nhà máy/MRP thuộc bản mở rộng; ERP 3 sao beta không mở nhà máy.

### 3.3 HRMS — Nhân sự

Vendor: Viettel, VNPT, FPT, MISA. UI gọi HRMS thống nhất; HRM là tên viết tắt tương đương.

| Sao | Feature ID (cộng dồn) | Thao tác và ảnh hưởng thực tế |
|---|---|---|
| 0 | `hrms.manual` | Xem headcount/lương; tuyển/giảm nhóm sales, kho, admin tối thiểu; chính sách lương mặc định theo vai trò |
| 1 | `hrms.role_hire`, `hrms.wage`, `hrms.transfer`, `hrms.productivity` | Tuyển theo vai trò/vùng; thay lương; điều chuyển nhân sự; xem công suất từng bộ phận |
| 2 | `hrms.expert`, `hrms.kpi`, `hrms.training`, `hrms.manager`, `hrms.retention` | Tuyển chuyên gia; KPI/thưởng; đào tạo tốn tiền và thời gian; trưởng phòng; chính sách giữ chân |
| 3 | `hrms.executive`, `hrms.auto_hire`, `hrms.budget`, `hrms.auto_allocate`, `hrms.delegate` | CFO/COO/CCO/CTO (profile rule-based); tự tuyển trong hạn mức; ngân sách nhân sự; điều phối nhân lực; ủy quyền có phạm vi |

Vai trò: sales tiếp cận outlet, kho xử lý nhập/xuất, admin xử lý giao dịch, điều phối vận tải thuê ngoài. Nhân viên không tạo doanh thu nếu không có nhu cầu/hàng. Lương, thời gian tuyển, đào tạo, churn và phí sa thải được mô phỏng ở cấp nhóm. Chuyên gia/C-level có skill và quyền quyết định trong rule engine, không cần LLM, không có bonus tiền miễn phí. C-level/ủy quyền phức tạp triển khai sau khi các feature 0–2 được nghiệm thu; nếu chưa có engine tương ứng không hiển thị nút giả.

### 3.4 Quy tắc quyền, chính sách, khả dụng

- Server kiểm `feature_id` trong tập miễn phí + active SKU đúng family và sao >= yêu cầu. UI chỉ phản ánh; không dùng client để cấp quyền. Quyền được tính từ trạng thái dự thảo hợp lệ, bao gồm nâng cấp/trang bị trong tuần; khi tháo phần mềm phải kiểm lại các lệnh chưa chốt. Lệnh mất quyền báo lỗi trước Ready; timeout chỉ thực thi tập hợp hợp lệ.
- Mọi tính năng sao cao là tùy chọn. Giá, nguồn nhập và lương được giữ qua tuần, chính sách tự động chạy nếu còn quyền, tiền, capacity. Tối đa 3 cảnh báo ưu tiên; quick actions, undo và preset.
- Thay vendor cùng sao giữ quyền; đổi xuống sao thấp suspend chính sách cao, giữ lịch sử và giao dịch đã cam kết; không làm mất hàng, nợ hoặc nhân viên. Re-equip sao cao không tự bật lại policy đã suspend.
- Các dữ liệu cơ bản để sống còn luôn miễn phí. DWH/BI/Forecast passive tự bổ sung thông tin vào DMS/ERP/HRMS; không thay thế quyền chỉnh giá, ký hợp đồng hoặc tự đặt hàng. Không mở app thứ tư.
- Phạm vi: slice S2 có free features; S3 thêm sao 1–2; S4 beta hoàn thiện sao 3 trong phạm vi thương mại. Có thể giữ 3 sao ở slice kỹ thuật nhưng chỉ enable khi toàn bộ feature theo sao đã hoạt động. Mỗi feature phải có command, validator, domain effect, report và test; không chỉ mở tab rỗng.


## 4. Thị trường bán lẻ Việt Nam và mô phỏng kinh tế

### 4.1 Luật trận và khởi tạo

Người chơi là doanh nghiệp thương mại mua hàng từ nhà cung cấp, xây thương hiệu phân phối và chọn nơi bán. **Ngành hàng** xác định nhu cầu, quy cách và điều kiện phục vụ. **Kênh bán** xác định ai sở hữu hàng tại quầy, ai quyết định giá và khi nào doanh nghiệp thu được tiền. Một công ty bán mì qua tạp hóa vẫn cạnh tranh với mì trong cửa hàng của đối thủ nếu hai bên phục vụ cùng khu dân cư.

| Tham số | Bản chơi thử 12 tuần | Beta 26/52 tuần |
|---|---|---|
| Doanh nghiệp có bảng cân đối và được xếp hạng | 1 người + 3 NPC | 1 người + 7 NPC |
| Chọn ngành trước tuần 1 | 4 ngành trên cùng bản đồ: nước đóng chai, mì ăn liền, sữa chua, giặt xả | Đủ 20 ngành ở mục 4.6 trên cùng bản đồ. Người chơi chọn tự do, NPC được chọn trùng |
| Thị trường | 2 vùng, có cụm dân cư và tạp hóa; nguồn cung địa phương hiện diện ở cả 4 ngành | 3–5 vùng, có cụm đô thị/khu dân cư ven đô/nông thôn; nguồn cung địa phương có cả ở ngành vắng NPC |
| Vốn / hàng / điểm bán | 500 triệu đồng tiền mặt, kho 12.000 đơn vị sức chứa chuẩn; 12 tạp hóa đối tác trong vùng xuất phát, 2 sales, 2 kho, 1 admin | Cùng nguyên tắc. Quy đổi tài sản đầu trận về cùng giá vốn; danh mục lạnh có quyền thuê lạnh với giá và giới hạn công khai |
| Số SKU hàng hóa | 3 quy cách/ngành, ví dụ nước chai nhỏ, chai lớn, lốc | 3–5 SKU/ngành; xem được thông tin thiết yếu của cả 20 trước khi khóa lựa chọn |
| Các quyết định lớn | Chọn ngành, giao tạp hóa, thử chuyển ngành; có màn hướng dẫn thử cửa hàng bằng bộ công nghệ có sẵn ở milestone S3 | Có thể đi tạp hóa suốt trận, mở chuỗi chuyên doanh hoặc kết hợp hai kênh |

**Mở trận tại An Phú.** Bản đầu dùng một bản đồ thành phố 2D nhìn từ trên cao. Đường, cầu, ranh giới khu và vị trí có thể đặt điểm bán được lưu theo phiên bản bản đồ. Mỗi ván dùng một mã khởi tạo (seed) để chọn điều kiện thị trường như sức mua, các tạp hóa đang hoạt động, tiền thuê và cơ hội theo mùa, trong khoảng của kịch bản. Phần địa hình quen thuộc giúp người chơi học tuyến giao, còn các con số của ván quyết định tuyến đó có đáng đầu tư. Trước đồng hồ tuần 1, bản đồ hiển thị các khu có thể chọn và thông tin công khai. Hai khu chơi thử là Khu Công Nghiệp và Khu Dân Cư. Chợ Trung Tâm có thể xuất hiện trên tranh toàn cảnh và được mở khi thử kịch bản có thêm khu. Số thành phố ở các bản sau để ngỏ. Mọi doanh nghiệp cùng xem các khu đang mở và tự chọn một khu xuất phát. Chạm khu để xem nhóm khách, sức mua ước tính, mật độ tạp hóa, tiền thuê và điều kiện giao hàng, sau đó chọn ngành. Được đổi cả hai lựa chọn trước khi bấm Sẵn sàng. Các bên chốt kín cặp khu/ngành và công bố đồng thời. Tất cả có thể chọn trùng khu lẫn ngành.

Vùng xuất phát xác định nơi đặt kho đầu trận và mạng tạp hóa ban đầu. Các doanh nghiệp có sổ hàng và tiền riêng. Một tạp hóa có thể làm đối tác của nhiều bên và phân kệ theo mục 4.8. Khi nhiều bên vào cùng khu, engine tái sử dụng mã tạp hóa và tập hộ dân có sẵn, chỉ tạo thêm quan hệ với doanh nghiệp. DMS 1★ cho phép mở tuyến sang vùng khác.

 Thẻ ngành cho biết nhịp mua, biên đóng góp tham chiếu, chi phí phục vụ, độ rộng tệp khách và một rủi ro. Doanh nghiệp mới chọn một ngành chính. Danh mục tồn dư trong lúc chuyển vẫn được bán theo mục 4.7. Kho, nhân công, hợp đồng cũ và vốn lưu động cũng xuất hiện trong dự toán. Vốn 500 triệu là tiền mặt sau khi cấp tài sản đầu trận, vốn chủ mở sổ = tiền + tài sản khác − nợ.

Nguồn cung địa phương là các thương hiệu/điểm bán nhỏ ngoài bảng xếp hạng, được gộp theo ngành × cụm. Có giá, tồn, năng lực phục vụ và lịch tiếp hàng hữu hạn được đóng băng theo seed. Họ mua từ nguồn ngoài bản đồ trong hạn mức và có sổ luồng hàng riêng. Nhu cầu chưa mua là một trạng thái riêng. Nhờ vậy ngành vắng NPC vẫn có người mua quen và đối thủ, còn hộ thiếu tiền vẫn có thể bỏ mua.

### 4.2 Từ nhu cầu hộ gia đình đến đơn mua cuối cùng

**Một lượt mua** là một nhu cầu đối với một quy cách chuẩn của một ngành trong ngày. Một hộ có thể cần cả gạo lẫn dầu ăn. Cùng một lượt mua mì có thể rơi vào nhiều nhãn hoặc cửa hàng nhưng chỉ hoàn tất một lần. Gom hộ thành các nhóm theo cụm dân cư và mức chi tiêu để chạy theo lô. Đơn vị nhu cầu chuẩn (lít, kg, suất ăn, lần giặt, miếng…) và hệ số quy đổi được khai báo theo ngành. Giá người mua so sánh là giá kệ quy đổi; giá của một lốc và một chai không so trực tiếp. Tiền và lượng tồn thực tế vẫn theo gói nguyên. Gom nhiều suất cùng nhóm để mua gói lớn khi đủ nhu cầu, ví và tồn; phần dư giữ ở nhóm hoặc bỏ theo quy tắc cuối ngày.

1. **Phát sinh nhu cầu và ngân sách.** Mỗi tuần cấp một ngân sách FMCG mô phỏng cho từng nhóm hộ. Phân bổ phong bì theo ngành, thêm một phần linh hoạt; tổng phong bì ≤ ví. Sức mua ngoài phạm vi FMCG được loại từ đầu. Ngày thường, số suất dựa trên số hộ phù hợp × tần suất tiêu dùng × lượng chuẩn × hệ số mùa/sự kiện tại vùng. Trừ tiêu dùng đã có hàng dự trữ, cộng nhu cầu hoãn còn hạn. Tết có cửa sổ tăng, cao điểm và hồi phục cho từng ngành. Quy mô thị trường độc lập với số doanh nghiệp đăng ký. Giả định đầu: cuối tuần trả phần chưa chi về chi tiêu ngoài thị trường mô phỏng. Mỗi giao dịch còn phải vừa với hạn mức một lần mua của nhóm hộ để ví gộp của cả cụm không biến gói lớn thành lựa chọn phù hợp với mọi hộ.
2. **Xác định khách tiếp cận được.** Bản đồ gắn mỗi cụm hộ với các điểm bán trong phạm vi phục vụ. Tuyến tạp hóa cần quan hệ phân phối và vị trí kệ; chuỗi riêng cần cửa hàng đã khai trương và phù hợp bảo quản. Trọng số địa điểm theo khoảng cách, thói quen kênh, giờ mở và độ tin cậy đã quan sát. Hai điểm cạnh nhau chia sẻ cùng tập khách. Giao hàng đến kho của doanh nghiệp chưa đưa sản phẩm lên kệ.
3. **Chọn nơi mua, rồi chọn hàng trong quầy.** Với mỗi lượt, phân bổ giữa các điểm/nhóm điểm có hàng chào bán, nguồn địa phương và phương án bỏ/hoãn. Bên trong quầy, chia giữa các đề nghị thực sự có mặt. Giá kệ, chất lượng, thương hiệu và lịch sử phục vụ tác động đến lựa chọn. Quyền quyết định giá kệ tạp hóa và chuỗi khác nhau (mục 4.8). Phân khúc tiết kiệm có thể nhạy với giá hơn; ngành dùng quen có thể nhạy với đổi nhãn hơn. Hệ số là giả thuyết theo ngành, không suy ra nhu cầu địa phương từ một hệ số toàn quốc.
4. **Chốt bán và thay thế.** Bán trong giới hạn tồn quầy, công suất phục vụ, lượng chuẩn và số tiền còn lại. Khi món định mua hết, khách có thể đổi quy cách/nhãn, đổi cửa hàng, hoãn hoặc bỏ. Một lượt tái phân bổ tối đa sau lựa chọn đầu; chỉ đi đến lựa chọn thay thế hợp lệ và còn hàng. Ví dụ cùng dịp giải khát, khách có thể đổi từ trà đóng chai (C02) sang nước lọc (C01) nếu ma trận công dụng cho phép; dầu ăn không thay nước giặt. Chuyển sang ngành gần phải chuyển cả lượt mua và tiền được phép dùng, chỉ tăng doanh số ngành đích sau giao dịch. Nhu cầu hoãn mang ID, ngày hết hạn, và chỉ trở lại một lần. Nhu cầu bỏ kết thúc tại ngày đó.
5. **Ghi nhận ký ức mua hàng.** Cập nhật tồn quầy, ví, độ trung thành và hàng dự trữ của hộ. Với hàng để lâu, khuyến mãi có thể khiến hộ mua sớm. Engine mượn tối đa số lượt tiêu dùng tương lai đã dự kiến trong cửa sổ dự trữ, trừ đúng lượng đã mượn vào những ngày kế. Với hàng tươi, cửa sổ hẹp và bị chặn bởi hạn dùng. Billboard giúp thêm người biết tới nhãn, giảm giá giúp tăng sức hút theo giá kệ; cùng một chương trình không được nhân hiệu ứng giảm giá hai lần.

**Hợp đồng tính toán cho S1.** Đặt `V = −β_g × ln(p_kệ_1_đơn_vị_chuẩn / p_tham_chiếu) + b_nhãn + b_chất_lượng + b_dịch_vụ`, với β_g > 0. Cộng từng thành phần vào đúng một bước. Trong mỗi quầy, `w_j = mix_j × exp(V_j)`; gộp SKU đồng nhất và chuẩn hóa tổng trọng số quy cách trong từng nhãn để nhân bản SKU không tăng sức hút. Sức hút quầy `A_o = reach_o × exp(b_kênh − k × khoảng_cách) × (Σw_j)^λ` với 0 < λ ≤ 1. `P(quầy o) = A_o / (w_hoãn_bỏ + ΣA)`; `P(j|o) = w_j / Σw_j`. Ở cụm tạp hóa gộp, trọng số tiếp cận đại diện cho số hộ riêng biệt và độ tiện đường; lưu phần giao nhau giữa các cụm để tránh cộng độ phủ hai lần. Nguồn địa phương tham gia như một lựa chọn mua có giá và tồn. Khi hết toàn bộ đề nghị, lượt đi vào hoãn/bỏ. Đây là mô hình lựa chọn rời rạc hai tầng kiểu logit. Mỗi nhóm hộ được phân lần lượt theo xác suất chọn điểm bán rồi chọn sản phẩm trong quầy, tham khảo nghiên cứu tại mục 4.10; các hệ số cần ước lượng hoặc hiệu chỉnh.

Ứng dụng engine dùng bảng trọng số fixed-point có version, làm tròn theo phần dư lớn nhất với thứ tự hòa xoay theo seed. Khóa cùng snapshot mọi bên trước phân bổ. Khi hai ngành tranh ngân sách linh hoạt, chia theo trọng số ưu tiên các dịp mua trước khi chạy vòng thay thế; hoàn ngân sách giữ chỗ chưa dùng. Cầu tiền tệ kiểm ở giá thu ngân thực trả. Chuỗi đóng gói kiểm số gói nguyên tại bước xuất, không làm tròn riêng từng công ty để tạo thêm một gói. Lịch mua nhiều ngày không dùng một dự báo tương lai được tiết lộ cho người chơi.

**Thị phần.** DMS hiển thị thị phần bán tới người dùng cuối (*sell-out*) theo ngành/vùng, gồm cả nguồn địa phương ở mẫu số. Tính theo giá trị tại quầy hoặc lượng chuẩn **trong cùng ngành**. Điểm 15% ở mục 8.3 dùng riêng thị phần giá trị cuối cùng trên toàn bản đồ. Gán một giao dịch cho chủ hàng/nhãn đã chọn đúng một lần ở cả hai kênh, giữ mẫu số gồm toàn bộ bán lẻ đã mô phỏng qua các ngành; hiển thị N/A khi mẫu số bằng 0. Quy mô ngành lớn có giá trị chiến lược, trong khi biên lợi nhuận và vốn chủ vẫn quyết định phần lớn điểm. Tổng đơn vị gạo, nước và tã không dùng để xếp hạng.

### 4.3 Thứ tự xử lý một tuần

| Thời điểm | Việc engine thực hiện |
|---|---|
| Khóa tuần | Validate lệnh, giữ chỗ vốn/điểm, áp chính sách và ký cam kết đúng một lần. Đặt ETA cho nhà cung cấp, chuyển ngành, mở cửa hàng và tuyển người. |
| Đầu ngày, lặp 7 ngày | Kích hoạt ETA, nhận hàng đã tới, kiểm hạn dùng, chuỗi lạnh và năng lực vận hành. Tính tác động sự kiện theo vùng/ngành. Đáo hạn khoản phải thu/phải trả theo hợp đồng. |
| Lập tuyến và giao kệ | Tạp hóa tự đặt theo tốc độ bán những ngày trước, tồn/đơn đang đi, sức chứa, tiền và hạn mức nợ. ERP áp chính sách mua nguồn nếu được cấp quyền. Chia nguồn hàng chung cho cả hai kênh theo preset, giữ chỗ hàng và sức chở. Chỉ lô đến đúng ETA mới lên kệ. |
| Giờ mua sắm | Tạo nhu cầu rồi chọn và thanh toán theo mục 4.2. Phản ánh tồn thực tại điểm bán; ghi nhận sell-in của hàng giao tạp hóa và sell-out vào hai dòng sự kiện riêng. |
| Cuối ngày | Ghi COGS, phí, vốn đầu tư, hao hụt đúng chủ hàng; cập nhật quan hệ và tái đặt cho ngày sau. Chỉ trả lương, phí tuần hoặc khấu hao theo lịch của mỗi khoản. |
| Cuối ngày thứ bảy | Đóng sổ, tính điểm, cập nhật cảnh báo khả năng trả nợ; commit report, state hash, hàng hoãn, ví và tồn. Replay ghi đủ version, seed và lệnh. |

### 4.4 Tài chính và quyền sở hữu

- Tiền VND ảo nguyên; định giá lượng theo lot, quy tắc phân bổ giá vốn làm tròn bảo toàn tổng. Xuất hàng dễ hỏng theo **FEFO** (lô hết hạn sớm trước), ghi giá vốn thực của lô đã lấy. Hàng thường dùng **FIFO** (nhập trước xuất trước). Tồn hết hạn ghi mất mát cho chủ đang giữ hàng.
- `Lãi gộp = doanh thu đã ghi nhận − giá vốn`. Trừ lương, thuê, giao vận, marketing, hao hụt, khấu hao và phí hệ thống theo đúng nơi phát sinh; trừ lãi vay và thuế game nếu có. Tách tiền bán, tiền thực thu, đặt cọc hoàn lại, đầu tư tài sản và thu hồi nợ. Chuyển hàng giữa kho và cửa hàng cùng công ty giữ nguyên tổng tài sản hàng hóa.
- Bán buôn qua tạp hóa: giao và được nhận → ghi doanh thu **giá sỉ thuần**, giá vốn và phải thu hoặc tiền mặt; thu nợ sau 7–14 ngày theo hợp đồng seed beta. Tạp hóa sở hữu lô này và hưởng/trả phần chênh giá bán cuối. Bán ra tại quầy tạo sell-out theo giá kệ cho DMS; công ty phân phối không ghi doanh thu lần hai. Nếu hợp đồng cho trả hàng, bút toán đảo theo hóa đơn/lô gốc, hoàn phần còn đủ điều kiện.
- Chuỗi riêng: điều hàng lên kệ là chuyển kho nội bộ. Khi khách trả tiền, doanh nghiệp mới ghi doanh thu giá bán lẻ và giá vốn. Có thể thu ngay ở cả hai kênh theo kịch bản hướng dẫn; mặc định beta tách công nợ GT và tiền thu tại quầy.
- Tiền cuối kỳ = tiền đầu kỳ + thu khách/thu nợ/vay/bán tài sản − tiền trả hàng, chi phí thực trả, capex, trả gốc, thuế; loại các khoản nội bộ. Sổ kép cân từng giao dịch. Phí license và xử lý arrears theo mục 5.5. Mở thêm cửa hàng tốn vốn đầu tư ban đầu (capex), ghi khấu hao theo đời tài sản; tiền thuê và nhân lực đi vào từng kỳ.
- Phá sản khi hai vòng không trả được nghĩa vụ và hết phương án tài trợ hợp lệ theo luật hiện hành. DMS cho thấy bán được bao nhiêu, ERP cho thấy còn sống được bao nhiêu tuần với dòng tiền hiện tại.

### 4.5 NPC và tín hiệu cạnh tranh

NPC chọn từ cùng danh mục và cùng thông tin với người chơi. Giữ các profile `cost_leader`, `coverage_builder`, `service_champion`, `digital_optimizer`, `brand_builder`, `lean_operator`, `balanced`. Không đặt giới hạn số công ty/ngành. Trọng số chọn ban đầu dùng sức mua công khai, độ hợp profile và nhiễu riêng từng NPC. Sau khi khóa mới hiện lựa chọn. QA có seed tất cả cùng chọn một ngành và seed các bên phân tán.

Trước khi khóa, bản đồ công khai 2–3 cơ hội theo lịch mùa vụ, tệp khách và chi phí giao từng vùng. Ví dụ khu công nghiệp sắp vào mùa nóng khiến C01 và C02 cùng đáng cân nhắc. Cả 20 ngành beta vẫn chọn được. Vị trí các cơ hội thay theo seed để nhiều bên có lý do tự dồn vào một ngành.

Khi chọn địa bàn ở SETUP, NPC có cùng danh sách khu như người chơi, đánh giá từng cặp khu/ngành theo profile và các số đã công bố.

Mỗi tuần NPC so lãi đóng góp dự kiến của bốn phương án: giữ ngành, đổi vùng/kênh, đổi phân khúc, chuyển ngành. Dùng lịch sử đã công bố, trừ đầu tư, lãi bỏ lỡ trong lúc chuyển, phí thanh lý và nhu cầu vốn. Chỉ khởi động dự án đã đủ tiền; mỗi profile có biên an toàn và thời gian đánh giá khác nhau. Một NPC có thể cùng người chơi phát hiện cơ hội và cùng chuyển vào tuần sau. Thông tin đến trễ và phí chuyển khiến cuộc đua có hậu quả.

**Báo cáo bão hòa** theo ngành × vùng có ba số: lượng cung **có thể đến và bày bán** / nhu cầu chuẩn ước tính trong tuần tới, tỷ lệ lượt mua thực sự bị bỏ vì hết hàng và xu hướng lãi đóng góp/đơn vị. Tổng lượng cung gồm cả nguồn địa phương, bỏ tồn sắp hỏng trước khi giao, chỉ đếm một lần hàng trên tuyến. Ví dụ 140% cung/cầu hai tuần, kệ còn đầy và lãi/đơn vị đi xuống → cảnh báo dư cung. Khi nhu cầu ước tính bằng 0, báo “chưa thấy tệp khách phù hợp” và bỏ phép chia. Nếu vùng vẫn thiếu hàng do nghẽn giao vận, hiện “thiếu hàng tại quầy” và gợi ý phục vụ cụm đó. Ngưỡng thử 120% hai tuần; chỉ là cảnh báo trên báo cáo, không trực tiếp giảm cầu hay cưỡng chế chuyển ngành. Mỗi số kèm tuần quan sát và khoảng ước tính khi dữ liệu ít.

### 4.6 Hai mươi ngành có thể chọn

Mỗi dòng là một ngành chọn được. Ba ví dụ trong cột hai là SKU hàng hóa hoặc quy cách để dựng bộ khởi đầu. Cột cuối là giả thuyết thiết kế cho bản đồ Việt Nam. Sản phẩm, tỷ lệ mua và lợi nhuận sẽ được hiệu chỉnh theo dữ liệu từng ngành và playtest. “GT” là mạng tạp hóa đối tác (*general trade*).

| Mã | Ngành và 3 SKU minh họa | Khách mua thế nào trong game | Quyết định tạo khác biệt |
|---|---|---|---|
| C01 | **Nước uống đóng chai** · chai 500 ml, chai 1,5 lít, lốc chai nhỏ | Mua lẻ khi di chuyển, mua lốc để dùng ở nhà; đợt nóng tăng nhu cầu cục bộ | Chai lẻ cần nhiều điểm thuận đường. Lốc nặng, tuyến GT dày giúp bù biên mỗi lít thấp |
| C02 | **Nước giải khát pha sẵn** · trà đóng chai, nước có ga, nước trái cây hộp | Dịp giải khát có nhiều nhãn thay thế; khách uống ngay coi trọng hàng mát | Chọn tài trợ tủ mát ở tạp hóa đông khách hay bán thùng dự trữ trước lễ |
| C03 | **Cà phê pha tại nhà** · gói hòa tan, cà phê phin rang xay, túi lọc | Hộ dùng quen có xu hướng mua lại; gói thử dễ đổi nhãn | Phủ gói nhỏ qua GT, hoặc xây điểm chuyên doanh để thử dòng rang xay biên cao |
| C04 | **Trà khô và trà túi lọc** · trà lá, trà túi lọc, hộp quà trà | Nhu cầu uống thường ngày và dịp biếu có nhịp khác nhau | Bán hàng phổ thông đều qua GT hoặc đặt hộp quà sớm và chịu rủi ro sau Tết |
| C05 | **Sữa tiệt trùng và đồ uống dinh dưỡng hộp** · hộp nhỏ không đường, hộp lớn, lốc sữa hạt | Gia đình mua lặp lại theo quy cách; gói dự trữ cạnh tranh về giá một lít | Chọn lốc bán nhanh hay bán từng hộp; dễ giữ hàng hơn sữa chua nhưng có hạn dùng |
| C06 | **Sữa chua và sữa lên men bảo quản mát** · hũ đơn, lốc hũ, chai men sống giữ mát | Lượt mua lặp khá nhanh; chỉ quầy đủ lạnh phục vụ được | Phủ ít điểm bán nhanh hay nhiều điểm có nguy cơ phải hủy lô; lịch giao quan trọng hơn diện tích kho |
| C07 | **Mì, phở và bún ăn liền** · mì gói, mì ly, phở gói | Gói thường dùng dự trữ, ly phục vụ bữa ăn nhanh; người mua có thể đổi nhãn khi hết | Chiết khấu để lấy vị trí kệ hoặc giữ biên ở cụm công nhân; nhập quá nhiều sau đợt mua trữ sẽ chậm vòng vốn |
| C08 | **Gạo đóng gói** · gạo phổ thông 5 kg, gạo thơm 2 kg, gạo lứt 1 kg | Hộ so giá mỗi kg, mua theo bữa gia đình; quy mô nhu cầu phụ thuộc vùng | Tập trung tuyến giao ngắn cho bao nặng hoặc tìm tệp nhỏ chấp nhận giá cao cho gạo đặc sản |
| C09 | **Nước chấm và gia vị** · nước mắm, nước tương, hạt nêm | Mua để nấu, có thói quen hương vị; một chai dùng nhiều ngày | Gói dùng thử giúp vào hộ mới, chai lớn giữ doanh thu trên lượt mua. Đưa sai khẩu vị vào vùng đông dân vẫn có thể bán chậm |
| C10 | **Dầu ăn** · chai 400 ml, chai 1 lít, can 2 lít | Khách so giá theo lít nhưng bị giới hạn bởi số tiền trả ngay | Khi giá nhập biến động, chọn hợp đồng giá vốn ổn định hay giữ tiền; can lớn có thể kén người mua |
| C11 | **Thực phẩm đóng hộp và bảo quản thường** · cá hộp, thịt hộp, đậu hộp | Mua dự trữ hoặc làm bữa nhanh; vòng tồn dài hơn thực phẩm mát | Gom đơn lớn để tiết kiệm vận chuyển, đánh đổi bằng vốn bị giam và cầu hạ sau mua trữ |
| C12 | **Bánh quy, bánh kẹo và quà biếu** · bánh quy gói, kẹo túi, hộp bánh quà | Cùng là bánh nhưng gói ăn thường và hộp biếu có mùa bán khác nhau | Đặt trước bao bì quà và giành kệ Tết; dự báo sai phải hạ giá khi mùa biếu kết thúc |
| C13 | **Đồ ăn vặt đóng gói** · snack khoai, bánh gạo mặn, hạt gói nhỏ | Mua ngẫu hứng, dễ đổi vị/nhãn ngay tại điểm bán | Vị trí kệ gần quầy tính tiền có giá trị; chọn ít vị bán nhanh hay nhiều vị chiếm chỗ |
| C14 | **Thực phẩm đông lạnh** · há cảo, chả giò, cá viên | Số hộ phù hợp phụ thuộc khả năng trữ đông, mua thường theo bữa | Tủ đông và giao hàng đạt chuẩn mở thêm kệ; tỷ lệ sử dụng tủ thấp khiến chi phí cố định lấn biên |
| C15 | **Rau củ quả tươi đóng gói** · rau lá theo túi, cà chua theo khay, trái cây theo túi | Mua thường xuyên; độ tươi giảm dần dù hàng còn trong hạn | Nhập lô nhỏ, giao gần và xả sớm; giá bán cao ở khu đông dân phải bù lượng hỏng và chi phí xử lý |
| C16 | **Giặt xả quần áo** · bột giặt gói, nước giặt túi, nước xả chai | Bao lớn cho phép tích trữ qua nhiều tuần; khách dùng quen mùi | Khuyến mãi túi lớn có thể kéo cả doanh thu tuần sau về tuần này. Theo dõi lãi theo lần giặt |
| C17 | **Rửa chén và vệ sinh nhà cửa** · nước rửa chén, nước lau sàn, tẩy rửa bếp | Có nhu cầu lặp theo công việc; chai hết mới mua lại | Chọn chai nhỏ để phủ GT hoặc túi châm lại để giữ hộ mua đều. Mỗi công dụng có tập thay thế riêng |
| C18 | **Chăm sóc tóc và cơ thể** · dầu gội gói, dầu gội chai, sữa tắm | Chi phí thử nhãn thấp với dạng gói, mua chai phụ thuộc trải nghiệm | Dùng gói ở GT để tạo khách quen hoặc bán dòng chăm sóc chuyên biệt qua quầy có tư vấn |
| C19 | **Tã và khăn ướt trẻ nhỏ** · tã dán cỡ nhỏ, tã quần cỡ lớn, khăn ướt | Chỉ hộ có trẻ phù hợp tạo cầu. Cần đúng cỡ, có lượt mua gấp, khả năng đổi nhãn tùy hộ | Chuỗi mẹ và bé có lợi khi gom đủ hộ, tạp hóa thắng ở mua gấp; thừa tã sai cỡ vẫn mất đơn |
| C20 | **Giấy tiêu dùng gia đình** · giấy vệ sinh lốc, khăn giấy hộp, giấy bếp cuộn | Dự trữ được, kén không gian cất giữ; khách cân nhắc giá theo cuộn/tờ | Lốc lớn tối ưu đơn giá nhưng tốn thể tích xe và kệ; tuyến ngắn có thể sinh lời hơn giảm giá |

**Cách đưa bảng vào engine.** Một ngành có nhiều *dịp mua* có trọng số (ví dụ C12 có ăn thường và biếu Tết). Mỗi SKU có đơn vị chuẩn, số suất/gói, giá kệ/giá vốn tham chiếu, thể tích, hạn dùng, điều kiện bảo quản, nhóm công dụng và loại điểm phù hợp. Chỉ quy đổi giữa sản phẩm so sánh được trong cùng nhóm công dụng. C17 nước lau sàn không thay nước rửa chén; ở C19 khăn ướt không thay tã. Lượng chuẩn dùng ở cấp nhóm công dụng; khi ngành chứa nhiều đơn vị, giao diện chỉ cộng thị phần **giá trị** cấp ngành. Kích cỡ và tồn đầu ngành được chuẩn hóa theo giá trị tài sản; vận tải/kho trừ thể tích hoặc khối lượng quy đổi. Mỗi ngành có ba cấu hình nhà cung cấp hữu hạn: tiết kiệm/chậm, cân bằng, nhanh/đắt; điểm tín nhiệm, sức cung, lead time và nhiệt độ phù hợp được lưu theo nhà cung cấp × SKU. Nhiều công ty đặt ở cùng nhà cung cấp thì tranh cùng năng lực xuất trong ngày. Ưu tiên phần hợp đồng đã giữ trước, chia phần còn lại theo tỷ lệ đơn hợp lệ, xoay thứ tự hòa theo seed và đưa phần chờ sang ETA sau. Nguồn hàng sớm đã đầy có thể khiến doanh nghiệp chịu giá nhập cao hơn ở nguồn dự phòng.

### 4.7 Chuyển ngành ngay trong trận

Trong DMS cơ bản, người chơi xem hai phương án cạnh nhau: **ở lại** (đổi giá/vùng/kênh theo quyền hiện tại) và **chuyển ngành**. ERP hiển thị tiền cần trong hai tuần và số tuần còn để thu hồi. Chuyển được ngay cả khi chỉ có ba app miễn phí. Ví dụ cùng bán nước nhưng cụm ven đô còn thiếu hàng thì chuyển tuyến có thể rẻ hơn chuyển sang sữa chua.

| Giai đoạn | Quy tắc |
|---|---|
| Chọn ngành đích ở PREPARE | Hiện công khai nhóm khách, chi phí thiết lập, hàng cần thanh lý, tài sản dùng lại, ngày có thể bán đầu tiên; có thể hủy draft trước khi khóa |
| Sau khi khóa | Tính phí khảo sát, đào tạo và tái bố trí một lần. Cho thanh toán và thực hiện đơn đã ký; ngừng đặt mới hàng ngành cũ, kể cả auto-PO. Doanh nghiệp có thể bán nốt, thanh lý theo người mua có ngân sách hoặc nhận hao hụt khi quá hạn |
| Trong thời gian chuyển | Có thể đặt trước hàng mới theo ETA và vốn. Kệ cũ vẫn bán hàng còn lại. Giữ tiền, nợ, khoản phải thu, nhân sự, công nghệ/sao, tài sản và quan hệ với đại lý; quyền lên kệ hàng mới và uy tín với người mua phụ thuộc mức phù hợp |
| Hoàn tất | Mở bán ngành mới khi có đủ hàng, điểm bán, khả năng bảo quản và đã qua ngày sẵn sàng. Lô cũ vẫn gắn ngành gốc cho đến khi hết. Một doanh nghiệp có một dự án chuyển đang chạy; chốt thêm ngành phải qua thời gian chờ |

**Seed để test.** Phí chuyển gần 12 triệu, chuẩn bị 1 tuần; chuyển xa 24 triệu, chuẩn bị 2 tuần. Cùng nhóm thiết bị bảo quản **và** cùng mạng điểm/tệp mua chính được tính là gần (C01→C02 tại tạp hóa). Đổi mạng điểm chủ lực hoặc cần năng lực bảo quản mới tính là xa (C07→C06). Tiền thuê lạnh, mua tủ, tồn mở bán và lỗ thanh lý cộng theo thực tế. Chờ 2 tuần tính từ ngày hoàn tất mới được khởi động lần tiếp. Mức nhận biết ban đầu ngành mới lấy tối đa 50% uy tín ngành cũ nếu gần, 15% nếu xa, nhân thêm độ phù hợp vùng; không nhân cộng dồn qua nhiều lần chuyển. Lưu lịch sử riêng từng ngành; quay về dùng mức cũ đã suy giảm theo thời gian, không cộng lại một phần uy tín mỗi lần. Nguồn hàng chậm có thể làm ngày bán thực tế muộn hơn ngày sẵn sàng.

**Ví dụ ra quyết định.** Đang lãi đóng góp 6 triệu/tuần. Ngành mới dự kiến 14 triệu/tuần từ lúc mở bán, phí chuyển 24 triệu, hai tuần đầu giả sử phần lãi từ bán nốt là 0. Nếu còn 8 tuần: lợi ích tăng thêm so với ở lại = 6 × (14 − 6) − 2 × 6 − 24 = **12 triệu**. Nếu còn 3 tuần: 1 × (14 − 6) − 2 × 6 − 24 = **âm 28 triệu**. Nhập hàng, tiền còn kẹt, hỏng và lãi thực tế có thể đảo kết quả. Nếu hai NPC cũng chuyển khi thấy cơ hội, dự báo tuần trước không đảm bảo biên 14 triệu còn tồn tại.

### 4.8 Tạp hóa, chuỗi riêng và chiến lược kết hợp

| Quyết định | Qua tạp hóa (GT) | Chuỗi bán lẻ riêng | Kết hợp |
|---|---|---|---|
| Vào kênh | Có từ đầu. Sales mở quan hệ, đàm phán chiết khấu, lịch giao và hạn mức nhận hàng | Đề xuất mở điểm mới khi DMS ≥2★, ERP ≥2★, TMS ≥2★ đều đang trang bị/hoạt động, bất kỳ vendor hợp lệ; đủ vốn, mặt bằng, nhân lực và điều kiện bảo quản | Dùng cùng kho và tuyến; đặt tỷ lệ hàng dành cho mỗi kênh và chính sách xử lý hàng dư |
| Giá và tiền | DN định giá sỉ, chiết khấu; đại lý quyết giá kệ, có tiền ngay hoặc công nợ | DN chọn giá tại quầy theo quyền DMS, nhận tiền khi bán, tự chịu tồn quầy, thuê chỗ, lương, hư hỏng | Cần so lãi tăng thêm toàn công ty, gồm doanh số hưởng giá sỉ bị chuyển sang cửa hàng mình |
| Điểm bán và độ phủ | Nhiều điểm nhỏ, kệ có hạn, đại lý ưu tiên hàng bán nhanh và giao đúng | Quyền trưng bày, dữ liệu bán cuối chi tiết và khả năng thử mặt hàng; tăng độ phủ khi tiếp cận được hộ mới | Giữ GT ở khu thưa dân, mở điểm riêng ở cụm có mật độ và quy mô tệp khách đủ lớn |
| Khi bán chậm | Đại lý giảm lượng đặt tiếp, thu nợ có thể trễ theo luật hợp đồng | Chi phí thuê, lương, tồn và khấu hao tiếp tục phát sinh | Chuyển **hàng do DN còn sở hữu** giữa kho và cửa hàng; mua lại hàng GT cần giao dịch hợp lệ |

**Cách đại lý tự mua hàng.** Dùng tốc độ sell-out trung bình các ngày vừa qua, cộng phần nhu cầu mất vì hết hàng đã ước tính (có trần); SKU mới chỉ có đơn thử nhỏ. Mức đặt = phần thiếu so với số ngày tồn mục tiêu sau khi trừ tồn bán được và lượng đang trên đường. Chặn theo dung lượng kệ, tiền/hạn mức nợ, hạn dùng và chuyến giao. Khi nhiều nhãn xin một vị trí kệ, đại lý ưu tiên **lãi gộp kỳ vọng trên mỗi vị trí kệ mỗi tuần**, độ tin cậy giao và mức phù hợp. Chốt các đề nghị cùng lúc, kiểm lại sau từng chu kỳ đã định; trả chiết khấu chỉ làm tăng khả năng được chọn. Giá kệ mặc định lấy giá mua thuần cộng phần đại lý cần để bù phục vụ; điều chỉnh về giá cạnh tranh quan sát với độ trễ và mức chuyển chiết khấu ra kệ có giới hạn. Không cho lệnh đặt giá từ DMS điều khiển trực tiếp giá bán của tạp hóa.

**Vòng đời cửa hàng.** Trong DMS chọn cụm và xem phạm vi khách trùng với các điểm đang bán; ERP giữ chỗ capex/tiền cọc, báo tiền thuê, lương và số đơn hòa vốn. Nhiều doanh nghiệp chọn cùng mặt bằng khan hiếm → xét theo giá thuê đã cam kết trong khung chào công khai; hòa dùng seed xoay, bên thua được giải phóng toàn bộ tiền giữ chỗ. Chốt hợp đồng → thi công → khai trương sau ETA → vận hành → tùy chọn đóng hoặc mở thêm điểm. Mỗi điểm mới kiểm lại ba điều kiện sao. TMS là năng lực hậu cần kiểm ở gate, vẫn là passive và chỉ giảm phần cước thuộc phạm vi. Đổi vendor cùng sao giữ điều kiện. Khi tháo/hạ sao, cửa hàng đã mở hoặc công trình đã ký vẫn chạy và chịu phí; chỉ dự án mở mới bị khóa. Muốn đóng phải quyết toán thuê/nhân sự, điều chuyển hoặc xả tồn, ghi giá trị thu hồi theo tài sản, không hoàn lại toàn bộ capex.

Bản đầu mô phỏng cửa hàng/quầy chuyên doanh của ngành người chơi chọn. Một tiệm mẹ và bé ưu tiên tệp hộ có con; cửa hàng chỉ bán dầu ăn ở khu thưa khách có thể không đạt hòa vốn. Nhà bán lẻ đa ngành có giỏ hàng lớn được đại diện trong nguồn địa phương. Chưa cộng doanh thu hàng bổ trợ cho cửa hàng riêng. Khi pivot, mặt bằng còn hợp đồng; sửa quầy, bổ sung lạnh và đổi tệp khách có chi phí, sản phẩm cũ còn được xả theo quyền sở hữu.

**Ví dụ hòa vốn một điểm.** Ba license 2★ theo bảng 5.2 cần sáu lần mua: mỗi hệ thống một bản đầu (1 × giá gốc) và một lần nâng cấp (2 × giá gốc). Giá niêm yết = (1 + 2) × (15 + 25 + 20) = **180 triệu** và phí duy trì **3 triệu/tuần** cho cả ba. So với 500 triệu tiền khởi đầu, còn 320 triệu trước reroll, chênh mua trực tiếp, nhập hàng và capex. Giả sử đã dùng cả ba cho GT, capex cửa hàng 60 triệu, mất 1 tuần thi công, chi phí cố định bằng tiền tăng thêm 6 triệu/tuần. Giá bán lẻ 10.000đ, giá vốn 6.000đ, biến phí cửa hàng 1.000đ → lãi đóng góp 3.000đ/gói. Bán sỉ 8.000đ, biến phí giao sỉ 500đ → 1.500đ/gói. Nếu 40% lượng cửa hàng bán ra lấy từ khách trước đây mua hàng của chính DN qua GT, đóng góp tăng thêm bình quân = 3.000 − 40% × 1.500 = **2.400đ/gói**.

| Lượng bán tại cửa hàng mỗi tuần | Dòng tiền hoạt động tăng thêm trước capex, thuế và vốn lưu động | Ý nghĩa |
|---:|---:|---|
| 2.300 gói | −480.000đ | Cửa hàng đông khách vẫn có thể làm cả công ty kém đi |
| 2.500 gói | 0đ | Hòa vốn vận hành, chưa thu hồi 60 triệu đầu tư |
| 4.500 gói | +4,8 triệu | Hoàn capex khoảng 12,5 tuần bán ở mức này, cộng thời gian thi công |

Nếu mua bộ công nghệ chỉ để mở chuỗi, tính thêm tiền mua, phí và số tuần đợi offer nâng cấp. Với toàn bộ phí 3 triệu/tuần tăng thêm và giả định khác như trên, riêng ngưỡng hòa vốn vận hành tăng lên **3.750 gói/tuần**. Điểm mở mới được so với lựa chọn tốt nhất còn lại như đầu tư thêm tuyến GT. Chỉ số trong bảng là tiền game minh họa, không phải dự toán mở tạp hóa ngoài đời.

**Phân bổ hàng cho hai kênh.** Preset DMS “ưu tiên tạp hóa / cân bằng / ưu tiên chuỗi” tương ứng 70/30, 50/50, 30/70 theo số gói từng SKU có thể giao sau hợp đồng đã cam kết. Khi một bên không nhận hết, cho phép một lượt phân lại trên cùng sức chở và hàng chưa cam kết. Nếu số lượng quá ít, xoay thứ tự hòa theo seed. Bán phá giá sâu ở chuỗi chỉ làm mất khách GT khi có chồng lấn địa bàn và khách thật sự đổi nơi mua. Đại lý hạ đơn tiếp vì tốc độ bán giảm; không trừ thêm một lần bằng “phí xung đột kênh”.

### 4.9 Những gì người chơi thấy trong 30 giây

- **Bản tin ngành trong DMS.** Đầu tuần hiện tối đa ba tín hiệu kèm một lựa chọn hành động. Ví dụ “Mì ly ở cụm nhà máy hết trên kệ 2 ngày dù kho còn 400 ly → chuyển lịch giao”. Người chơi mới xem miễn phí cầu ước tính, số đối thủ đã hoạt động và giá quan sát kỳ trước. DWH/BI mở lịch sử sâu hoặc phân tích nguyên nhân theo quyền; NPC chỉ dùng cùng mức dữ liệu được phép.
- **Thử bán trước khi nhân rộng.** Với DMS 2★ và một điểm riêng đang mở, chọn một quy cách thuộc ngành hiện tại, bày thử tại một điểm trong một tuần, giữ một cụm tương đồng theo chính sách cũ. Trả chi phí mẫu và vị trí kệ. Báo lãi tăng thêm, số gói bán/còn, số lần hết hàng, tỷ lệ khách quay lại nếu đã có đủ thời gian quan sát. Khi các cụm chịu sự kiện khác nhau hoặc số lượt mua quá nhỏ, ghi độ tin cậy thấp. Người chơi có thể tự làm phép thử tương tự qua một đối tác GT chấp nhận đơn thử. Cơ chế này tạo lý do mở một cửa hàng dù chưa muốn nhân thành chuỗi.
- **Báo lãi theo địa bàn.** ERP hiển thị “lợi nhuận điểm bán” và “thay đổi lãi toàn công ty”. Phần doanh số chuyển từ quầy khác được **ước tính** bằng khu vực đối chứng/mức nền, kèm khoảng sai số. Bản debug có thể chạy đối chứng cùng seed để tách giữ khách cũ, lấy khách đối thủ và phục vụ lượt trước đây bỏ mua. Người chơi chỉ thấy những gì doanh nghiệp có thể quan sát.
- **Một màn hình chọn hướng đi.** Cuối tuần hiển thị tối đa ba phương án phù hợp với vấn đề vừa gặp. Ví dụ khi thị trường nước quá chật: xem vùng còn thiếu hàng, tính số tuần hoàn vốn cho cửa hàng, hoặc dự toán chuyển ngành. Chính sách đã đặt tiếp tục chạy nếu người chơi bỏ qua.

### 4.10 Căn cứ nghiên cứu và cách hiệu chỉnh

| Nguồn và phạm vi | Quan sát có thể dùng | Quyết định trong game |
|---|---|---|
| [Cục Thống kê – Khảo sát mức sống dân cư 2024](https://www.nso.gov.vn/tin-tuc-thong-ke/2025/05/thong-cao-bao-chi-ket-qua-khao-sat-muc-song-dan-cu-nam-2024/) | Năm 2024, mức tiêu dùng gạo bình quân là 7,1 kg/người/tháng ở nông thôn và 5,5 kg ở thành thị; chi đời sống giữa nhóm thu nhập cao nhất và thấp nhất chênh khoảng 3,1 lần | Tạo nhóm hộ theo địa bàn và mức chi. Lượng gạo thống kê có phạm vi rộng hơn gạo đóng gói; cần tỷ lệ mua qua kênh mô phỏng trước khi quy đổi sang cầu C08 |
| [USDA FAS – Vietnam Retail Foods Annual, 2025, biểu đồ 2](https://apps.fas.usda.gov/newgainapi/api/Report/DownloadReportByFileName?fileName=Retail+Foods+Annual_Ho+Chi+Minh+City_Vietnam_VM2025-0034.pdf) | Ước tính năm 2024 cho bán lẻ thực phẩm Việt Nam: tạp hóa địa phương chiếm khoảng 83% giá trị, siêu thị khoảng 9%. Đây là tỷ trọng giá trị theo kênh, trên phạm vi toàn quốc | Tạo GT có độ phủ và sức cạnh tranh thực. Chỉ dùng 83% làm mốc đối chiếu cho tổng thực phẩm khi phạm vi tương thích; chuỗi của một người chơi là một phần nhỏ của thị trường |
| [Kantar Worldpanel – Typhoon Yagi impacts FMCG purchase decisions in northern Vietnam](https://www.kantar.com/inspiration/fmcg/typhoon-yagi-impacts-fmcg-purchase-decisions-in-northern-vietnam) | Dữ liệu hộ cho thấy sau bão Yagi, Hà Nội có biểu hiện mua dự trữ, trong khi nhiều hộ nông thôn chịu giảm sức mua. Mức ưu tiên cũng khác giữa thực phẩm đóng gói và chăm sóc cá nhân/nhà cửa | Sự kiện tác động riêng tới ngân sách, dịp tiêu dùng và việc giao hàng từng vùng. Dùng Tết làm mùa dễ dự báo, có ngành/vùng hưởng lợi khác nhau |
| [Masan Consumer – Báo cáo thường niên 2025, phần Modern Trade](https://masanconsumer.com/wp-content/uploads/2026/03/Preview260326_MCH_AR25_Final-Full-Book_ENG-Final.pdf) | Doanh nghiệp mô tả thử sản phẩm mới trong mạng WinCommerce trước khi mở rộng qua kênh truyền thống; Homey là ví dụ trong báo cáo | Thử SKU tại điểm riêng, đọc tốc độ bán rồi quyết định có mở rộng qua GT. Đây là trường hợp một hệ sinh thái, không đại diện cho biên lợi nhuận toàn ngành |
| [Masan Group – Kết quả kinh doanh 2025](https://www.masangroup.com/news/press-releases/msn-recorded-16x-yoy-earnings-for-fy2025-achieving-all-time-high-profit/) | Công ty theo dõi số ngày tồn tại nhà phân phối, số điểm bán hoạt động và lượng SKU mỗi đơn; tồn tại nhà phân phối được báo cáo ở khoảng 10 ngày vào cuối kỳ. Các thông cáo quý trong năm 2025 ghi 19 ngày (cuối quý 1) và 15 ngày (cuối quý 3) | DMS theo dõi tồn kênh và tốc độ bán lại. Seed tồn mục tiêu của đại lý đặt 14 ngày, trong khoảng 10–19 ngày của một doanh nghiệp; không ấn định cho cả 20 ngành |
| [Kenneth Train – Discrete Choice Methods with Simulation, chương 3–4](https://emlab.berkeley.edu/books/choice2.html) | Mô hình lựa chọn rời rạc và nhóm phương án cho phép mô tả người mua lựa chọn giữa các đề nghị có thuộc tính khác nhau | Phân theo địa điểm rồi tới mặt hàng. Giá chỉ là một thuộc tính bên cạnh khoảng cách, sự quen thuộc và khả năng có hàng |
| [Wharton – Corsten và cộng sự về hành vi khi hết hàng](https://knowledge.wharton.upenn.edu/article/delving-into-the-mystery-of-customer-satisfaction-a-toyota-for-the-retail-market/) | Nghiên cứu nhiều nước ghi nhận năm cách phản ứng: đổi điểm mua, đổi nhãn, đổi quy cách cùng nhãn, hoãn mua, bỏ mua; mức độ thay đổi theo loại hàng | Cho phép đủ nhánh kết quả, giới hạn một lần chọn lại để giữ tốc độ. Xác suất phải hiệu chỉnh cho từng ngành/kịch bản |
| [Hendel & Nevo – Sales and Consumer Inventory, NBER](https://www.nber.org/papers/w9048) | Dữ liệu mua hàng theo thời gian ủng hộ hiện tượng tích trữ khi giá tạm giảm; doanh số tăng trong đợt giảm giá có thể gồm phần tiêu dùng được mua sớm | Mở cửa sổ mua trước cho hàng trữ được, ghi vào tồn hộ và khấu trừ nhu cầu tương lai, đo luôn tuần sau khuyến mãi |
| [VCCI – Phí sàn thương mại điện tử tăng, 07/2026](https://vcci.com.vn/tin-tuc/phi-san-thuong-mai-dien-tu-tang-shop-nho-con-song-duoc-nho-gia-re) và [VnBusiness, 2026](https://vnbusiness.vn/hai-ong-lon-shopee-va-tiktok-shop-cung-day-phi-san-cham-nguong-ky-luc-25-doanh-thu.html) | Năm 2026 hai sàn lớn cùng thu phí giao dịch khoảng 6%; phí cố định tùy ngành, có nhóm trên 16%; tổng phí được báo chí ghi nhận chạm khoảng 25% doanh thu ở một số nhà bán | Phí sàn trong game là một khoản lớn và thay đổi được theo sự kiện. Seed 18% là mức giữa đã đơn giản hóa, không phải biểu phí của sàn nào |
| [Tiền Phong – hành trình Coolmate, 2026](https://tienphong.vn/hanh-trinh-tu-nha-kho-20m2-den-thuong-hieu-nghin-ti-post1827729.html) | Một thương hiệu đồ mặc cơ bản bán trực tiếp qua web riêng để giữ dữ liệu khách, doanh thu năm 2025 gần 1.000 tỉ đồng theo bài báo | Web D2C là kênh có thật cho hàng lặp lại, giá trị đơn đủ lớn. Đây là một doanh nghiệp, không đại diện cho biên lợi nhuận ngành |
| [Arcidiacono và cộng sự – The Competitive Effects of Entry, 2020](https://doi.org/10.1257/app.20180047) | Nghiên cứu siêu thị tại Mỹ ghi nhận tác động doanh thu của đối thủ mới mạnh hơn ở khoảng cách gần và suy giảm khi ở xa | Dùng vùng khách chồng lấn để mô phỏng cạnh tranh. Không nhập bán kính hay mức giảm doanh thu của Mỹ vào bản đồ Việt Nam |

**Quy trình hiệu chỉnh.** Mỗi tham số lưu nguồn/năm, đơn vị và phạm vi (hộ mua về nhà, bán lẻ thực phẩm, dữ liệu một chuỗi hay giả thuyết game). Khi có dữ liệu sell-out hoặc dữ liệu POS được phép sử dụng, gom doanh số và lượng theo tuần × vùng × ngành × kênh, quy đổi gói về đơn vị chuẩn. Đối chiếu giá mua thực với giá niêm yết, đánh dấu khuyến mãi, ngày hết hàng và ngày lễ; doanh số 0 vì hết hàng không thể coi là cầu 0. Với file chỉ có sell-in, dùng để ước lượng lịch giao/đặt lại, không dùng thay sell-out. Dữ liệu phi thực phẩm như tã và giặt xả cần nguồn riêng; giai đoạn đầu hiển thị mức tin cậy thấp.

Hiệu chỉnh lần lượt (1) quy mô hộ, ngân sách và cơ cấu ngành, (2) tần suất, quy cách và mùa, (3) trọng số kênh/độ phủ, (4) phản ứng giá, đổi nhãn và giữ khách, (5) vòng tồn, lead time, chi phí vận hành. Để riêng các tuần cuối hoặc một vùng chưa dùng để hiệu chỉnh. Đo sai số tuyệt đối có trọng số theo lượng bán (WAPE = tổng sai số tuyệt đối / tổng thực tế), sai số thị phần theo điểm %, vòng tồn và hướng phản ứng trước/sau khuyến mãi. Khi tổng thực tế bằng 0 báo số tuyệt đối. So với dự báo đơn giản “như tuần trước” hoặc “cùng kỳ” ở tuần lễ; điều tra riêng ngành nào sai lớn. Nếu thiếu dữ liệu, quét độ nhạy β giá, sức mua và tiền thuê ±20% như một phép thử thiết kế, báo khoảng kết quả. Chỉ đổi một nhóm tham số mỗi lần và giữ bộ kiểm tra cố định.

Mục tiêu thực tế và mục tiêu gameplay được ghi riêng: đối chiếu cơ cấu kênh/quy mô cầu với dữ liệu đúng phạm vi; đo việc người chơi có đọc được cơ hội, có nhiều chiến lược khả thi và có kịp hành động trong 30 giây bằng playtest. Giá phần mềm, mốc sao, chi phí pivot, mẫu ví, độ dài mùa, tỷ lệ chuyển khách và mọi số trong ví dụ là tham số trò chơi.

### 4.11 Các phép thử cơ chế đã thực hiện

Phép thử số học độc lập, một cụm dân cư, một quy cách và tồn tại quầy; toàn bộ số liệu là giả định. Trong 1.200 lượt mua, trọng số của mỗi nhãn là 2, phương án bỏ mua là 1. Chia số nguyên theo phần dư lớn nhất; khi nhãn hết hàng sau lượt đầu, phân lại phần thiếu đúng một lần. Thứ tự hòa cho ví dụ là A, B, nguồn địa phương, bỏ mua.

| Trường hợp | A bán | B bán | Nguồn địa phương bán | Bỏ mua |
|---|---:|---:|---:|---:|
| A và nguồn địa phương có đủ hàng | 480 | — | 480 | 240 |
| B vào cùng ngành, cùng cụm, đủ hàng | 343 | 343 | 343 | 171 |
| B vẫn có mặt, A chỉ còn 60 gói | 60 | 456 | 456 | 228 |

B vào ngành làm A mất 137 gói. Tổng mua tăng từ 960 lên 1.029 vì một phần khách trước đó bỏ mua tìm thấy lựa chọn phù hợp; tổng lượt mua vẫn là 1.200. Khi A hết hàng, B và thương hiệu địa phương lấy được một phần khách, phần khác bỏ đi. Ở thử nghiệm này mọi hộ đều đủ tiền; chưa kiểm tra ví đa ngành.

Đã chạy thêm 1.000 seed (0–999) cho phép chia trên, với 0–2.000 lượt/ngày, trọng số nguyên 1–20 và tồn mỗi nhãn 0–800. Cả 1.000 trường hợp bảo toàn lượt mua, bán trong giới hạn tồn và cho kết quả giống nhau khi đảo thứ tự đầu vào với thứ tự hòa cố định. Đã kiểm tra riêng phép tính hoàn vốn ở mục 4.8 và ở lại/chuyển ngành ở mục 4.7. **Mất bao lâu mới đủ điều kiện mở chuỗi? (luật 1/3/9 của v1.2, giữ để đối chiếu)** Đã thử riêng shop beta trên 2.000 seed (0–1.999) cho mỗi chính sách. Dùng bảng tier theo vòng ở mục 15, rút đều family hợp lệ trong tier rồi rút đều vendor. Giả định toàn bộ catalog beta đủ điều kiện vào pool, có tiền mua mọi bản mục tiêu; mua trực tiếp bản đầu DMS và ERP Viettel giá 125%, nhận vendor TMS đầu tiên xuất hiện, chỉ mua trùng đúng SKU. Focus theo thứ tự TMS, ERP, DMS sau khi có bản đầu, dừng focus khi SKU đạt 2★. Lượt mở shop đầu chưa có focus, các lượt mới dùng slot 5 xác suất 25% và bảo đảm sau ba lượt liên tiếp trượt. Không lock. Tổng tiền chỉ gồm chín bản đã mua và phí làm mới (reroll).

| Chính sách shop | Đủ cả ba hệ thống vào cuối tuần 12 | Tuần đạt mốc trung vị / phân vị 90 | Trung vị tiền mua + reroll trong số đã đạt mốc trước khi hết tuần 52 |
|---|---:|---:|---:|
| Chờ shop tự đổi mỗi tuần | 716/2.000 (35,8%) | 14 / 22 | 190 triệu |
| Tối đa một lần reroll mỗi tuần nếu còn thiếu | 1.856/2.000 (92,8%) | 7 / 12 | 225 triệu |

Tới hết tuần 26, các con số lần lượt là 1.915/2.000 và 1.998/2.000; tới hết tuần 52 là 1.996 và 2.000. Với luật cũ, kết quả này là lý do giữ mốc ba hệ thống 2★ cho beta dài và cho người chơi 12 tuần thử cửa hàng bằng một màn hướng dẫn riêng có sẵn bộ công nghệ; luật v1.3 bên dưới nới điều đó, màn hướng dẫn vẫn giữ để dạy thao tác. Không dùng màn hướng dẫn để tính rank. Mô hình shop chưa trừ phí duy trì, chưa áp hạn mức tiền mặt, chưa xét mặt bằng/nhân sự/capex và chưa mô phỏng cạnh tranh với các phương án đầu tư khác. Thời điểm mở cửa thật có thể muộn hơn ngày có đủ bản.

**Chạy lại với luật nâng sao v1.3.** Mô phỏng được viết lại theo đúng mô tả trên (2.000 seed mỗi chính sách), chỉ đổi điều kiện 2★ từ ba bản thành hai lần mua và tính giá nâng cấp 2 × giá gốc. Bản viết lại cho luật cũ ra 781/2.000 và 1.834/2.000 ở tuần 12, trung vị 14 và 7, tức gần nhưng không trùng khít bảng trên (716 và 1.856); hai bảng vì vậy chỉ nên so trong cùng một bản cài đặt.

| Chính sách shop (luật v1.3) | Đủ ba hệ thống 2★ cuối tuần 8 | Cuối tuần 12 | Tuần đạt mốc trung vị / phân vị 90 | Trung vị tiền mua + reroll |
|---|---:|---:|---:|---:|
| Chờ shop tự đổi mỗi tuần | 806/2.000 (40,3%) | 1.395/2.000 (69,8%) | 9 / 19 | 190 triệu |
| Tối đa một lần reroll mỗi tuần nếu còn thiếu | 1.636/2.000 (81,8%) | 1.892/2.000 (94,6%) | 5 / 10 | 215 triệu |

Gate chuỗi riêng đến sớm hơn khoảng hai tới năm tuần, nên trận 12 tuần đã có chỗ cho một cửa hàng thật nếu người chơi chủ động reroll. Mặt trái: một SKU được focus (mua trực tiếp bản đầu ở tuần 1) đạt 3★ ở trung vị tuần 5 khi không reroll và tuần 3 khi reroll một lần mỗi tuần; cả 2.000 seed đều đạt trước tuần 12. Luật cũ cho trung vị tuần 17 và tuần 9. Vì thế mục 5.5 áp giá nâng cấp tăng theo sao và vòng mở 3★; cả hai được kiểm bằng thí nghiệm B-3 ở mục 12.5.

Các phép thử trên kiểm tra từng cơ chế. Kiểm thử trận 12/52 tuần dưới ràng buộc thanh khoản, ngân sách liên ngành, độ cân bằng của 20 ngành và độ khớp với dữ liệu bán hàng tại quầy (POS) còn ở các mốc S1–S5.


### 4.12 Kênh online: gian hàng trên sàn và web D2C

v1.2 chưa có kênh online; POS, OMS và bán đa kênh nằm trong nhóm LATER. v1.3 thêm kênh thứ ba, chạy trên cùng mô hình lựa chọn ở mục 4.2: kênh online là một **quầy ảo** mà hộ gia đình chọn cạnh tạp hóa và cửa hàng riêng. Cùng một lượt mua chỉ hoàn tất một lần, nên bán online có thể lấy khách của chính tuyến GT của mình.

| Quyết định | Gian hàng trên sàn | Web D2C riêng |
|---|---|---|
| Vào kênh | Mở được từ tuần 1 bằng ERP thủ công; phí mở 0, cần hàng trong kho và nhân sự kho đóng gói | Cần DMS ≥1★ và CRM ≥1★ đang trang bị; phí dựng 20 triệu, 1 tuần; phí cố định 2 triệu/tuần |
| Khách đến từ đâu | Lưu lượng của sàn chia cho mọi nhà bán cùng ngành; người mua so giá gắt hơn (β cao hơn GT) | Do marketing và khách quay lại tạo ra; CRM và mốc VNG tác dụng trực tiếp |
| Phí biến đổi | Phí sàn 18% giá bán (seed), cộng đóng gói và phần cước người bán chịu | Phí thanh toán 2%, đóng gói và toàn bộ cước giao, chi marketing cho mỗi đơn mới |
| Tiền về | Sàn đối soát sau 7 ngày | Trả trước về sau 2 ngày; thu hộ (COD) về sau khi giao, có tỷ lệ từ chối nhận |
| Dữ liệu khách | Chỉ thấy số đơn và đánh giá | Thấy lịch sử mua, đo được tỷ lệ quay lại |
| Rủi ro kênh số | Sàn chịu; sự kiện "sàn tăng phí" có thể xảy ra | Tạo exposure cho thẻ Gây nghẽn kênh số, Phá cổng web và sự cố trung tâm dữ liệu |

**Cách đưa vào engine.**

- **Độ phủ.** Mỗi nhóm hộ có tỷ lệ mua online theo ngành. Seed giả định: Khu Dân Cư 12%, Khu Công Nghiệp 6% cho hàng tiêu dùng; cần hiệu chỉnh. Không có số hạng khoảng cách; thay bằng điểm trừ chờ giao 1–3 ngày. Dịp mua cần dùng ngay, ví dụ chai nước uống tại chỗ hay mì ly giữa ca, có độ phủ online bằng 0.
- **Đơn hàng.** Hộ gộp nhiều suất thành một đơn. Cước cố định trên mỗi đơn khiến đơn nhỏ lỗ, nên quy cách lớn (lốc, thùng, túi lớn) mới hợp kênh này. Hàng mát, đông lạnh và tươi (C06, C14, C15) tắt ở kênh online trong v1.
- **Hoàn thành đơn.** Đơn đi từ kho của doanh nghiệp, tranh công suất nhặt hàng với GT và cửa hàng riêng. WMS tăng công suất nhặt, TMS giảm phần cước biến đổi, nhân sự kho đóng gói. Hàng hoàn quay về kho sau khi trừ phí xử lý.
- **Giá.** Doanh nghiệp tự đặt giá online trong quyền DMS hiện có. Giá online thấp hơn giá kệ tạp hóa thì khách chồng lấn chuyển kênh, đại lý bán chậm và tự giảm đơn; không có khoản phạt xung đột kênh riêng.
- **Ghi sổ.** Doanh thu ghi theo giá bán lẻ khi giao thành công; phí sàn, cước và hoàn hàng là chi phí của kỳ phát sinh. Sell-out online tính vào thị phần đúng một lần.

**Ví dụ một đơn (tiền game minh họa).** Đơn gộp 120.000đ, giá vốn 72.000đ. Trên sàn: phí sàn 21.600đ, đóng gói và cước người bán chịu 12.000đ, lãi đóng góp **14.400đ/đơn**. Trên web riêng: phí thanh toán 2.400đ, đóng gói và cước 16.000đ, marketing 12.000đ, lãi đóng góp **17.600đ/đơn**. Web riêng hơn sàn 3.200đ/đơn, nên cần khoảng **625 đơn/tuần** mới bù được 2 triệu phí cố định so với việc chỉ bán trên sàn, chưa tính 20 triệu dựng ban đầu. Người chơi nhỏ nên ở lại sàn; web riêng dành cho ngành mua lặp và doanh nghiệp đã có lượng đơn.

| Mức hợp kênh online | Ngành |
|---|---|
| Hợp | C16 giặt xả, C19 tã và khăn ướt, C20 giấy, C18 chăm sóc cá nhân, C17 vệ sinh nhà cửa, C03 cà phê, C05 sữa hộp theo thùng |
| Chỉ hợp quy cách lớn | C01 lốc/thùng nước, C02, C07 thùng mì, C08 gạo túi, C09–C13 |
| Tắt ở v1 | C06, C14, C15 |

**Gói mở rộng C21 — Thời trang cơ bản (LATER sau beta 20 ngành).** Ba SKU minh họa: áo thun lốc ba chiếc, đồ lót hộp, tất/đồ mặc nhà. Ngành này bán chủ yếu qua web D2C và sàn, không qua tạp hóa. Khác hàng tiêu dùng ở ba điểm: chu kỳ mua lại dài (8–12 tuần, nên chỉ có nghĩa ở trận 26/52 tuần), tồn kho lệch size khiến hết hàng dù tổng tồn còn nhiều, và tỷ lệ hoàn hàng cao hơn. Engine cần thêm thuộc tính `size_curve` cho SKU và chính sách đổi trả; phần còn lại dùng lại cohort, ví và quầy ảo. C21 không tính vào con số 20 ngành của beta và không vào bản chơi thử 12 tuần.

### 4.13 Seed hiệu chỉnh từ đợt nghiên cứu 11/2026

Các số dưới đây lấy từ tài liệu học thuật nước ngoài và nguồn thứ cấp trong nước, dùng làm điểm khởi đầu. Mỗi dòng phải có bản ghi nguồn hoặc nhãn "giả định" trong `docs/seed-rationale.md`.

| Ngành thử | β giá ở tầng sản phẩm | Dự trữ tại nhà | Khi hết hàng: đổi trong quầy / sang quầy khác / hoãn / bỏ (%) |
|---|---:|---|---|
| C01 nước đóng chai | 3,0 | Trung bình | 55 / 30 / 5 / 10 |
| C07 mì ăn liền | 2,5 | Cao | 45 / 31 / 15 / 9 |
| C06 sữa chua | 1,5 | Tắt | 40 / 30 / 10 / 20 |
| C16 giặt xả | 2,0 | Rất cao | 40 / 35 / 20 / 5 |

- Lượt tái phân bổ duy nhất sau lựa chọn đầu (mục 4.2) chia theo bốn nhánh ở cột cuối. Dòng C07 lấy theo khảo sát hết hàng toàn cầu của Gruen, Corsten và Bharadwaj (2002); ba dòng còn lại là điều chỉnh thiết kế.
- β xuất phát từ độ co giãn giá trung bình cấp nhãn khoảng −2,6 trong tổng hợp của Bijmolt và cộng sự (2005). Trong logit, độ co giãn riêng xấp xỉ −β × (1 − thị phần).
- λ đề xuất 0,6 ở Khu Dân Cư và 0,8 ở Khu Công Nghiệp; quét 0,4–1,0 trong thí nghiệm độ nhạy.
- Biên của tạp hóa đặt theo ngành: mì 8–10%, nước 15%, sữa chua 15%, giặt xả 18%. Biên của doanh nghiệp người chơi giữ 15–25%, cao hơn thực tế phân phối, để quyết định giá có hậu quả nhìn thấy được trong 12 tuần.
- Cầu mì ăn liền: khoảng 81 gói/người/năm theo số liệu WINA năm 2024, tức khoảng 1,6 gói/người/tuần. Hệ số 1,4 cho Khu Công Nghiệp và 0,9 cho Khu Dân Cư là giả định thiết kế.


## 5. Hệ thống công nghệ, cấp sao và Marketplace

### 5.1 Hai nhóm và schema chung

| Nhóm | Family | Nâng sao | UI |
|---|---|---|---|
| `ACTIVE` | DMS, ERP, HRMS | Mở feature tích lũy, không buff tự động mặc định | 3 tab |
| `PASSIVE` | 17 family còn lại | Hiệu quả chạy nền tăng hoặc chất lượng thông tin cao hơn; không thêm thao tác bắt buộc | Card trong ERP; kết quả ở 3 app |

`product_id` = vendor × family; cùng family có thể có nhiều vendor. `tier` (độ hiếm/giá) độc lập với `stars` (mức nâng cấp 1–3). Không có product variant/module độc lập trong beta. Các family ATTT là PASSIVE/DEFENSE; data/infra cũng passive. Mỗi effect có metric, scope, operation, cap, prerequisite và nguồn. Vendor base effect giống nhau theo family/sao trong beta; synergy tạo khác biệt. Không tạo logic riêng theo tên hãng.

### 5.2 Catalog seed — 20 family, giá gốc M = triệu VND ảo cho bản 1★

| Family | Loại | Tier | Giá gốc (bản 1★) | Phí tuần 1/2/3 sao (M) | Hiệu ứng 1 / 2 / 3 sao |
|---|---|---:|---:|---|---|
| DMS | Active | 1 | 15 | 0.4/0.8/1.6 | feature mục 3.1 |
| ERP | Active | 2 | 25 | 0.6/1.2/2.4 | feature mục 3.2 |
| HRMS | Active | 1 | 15 | 0.4/0.8/1.6 | feature mục 3.3 |
| WMS | Passive | 2 | 20 | 0.5/1/2 | giảm process loss 15/35/65%; tăng pick capacity 5/12/25% |
| TMS | Passive | 2 | 20 | 0.5/1/2 | giảm cước biến đổi 8/20/35% |
| CRM | Passive | 1 | 15 | 0.3/0.6/1.2 | giữ khách +2/5/10 điểm % |
| Camera AI | Passive | 2 | 20 | 0.3/0.6/1.2 | giảm theft loss 20/45/80% |
| SCM | Passive | 3 | 35 | 0.7/1.4/2.8 | giảm tỷ lệ giao trễ nguồn cung (tương đối) 10/25/50%, ETA sớm nhất vẫn >= lead time |
| DWH | Passive | 3 | 40 | 0.7/1.4/2.8 | lịch sử liên app 4/12/52 tuần, cấp dữ liệu cho phân tích |
| BI | Passive | 2 | 25 | 0.5/1/2 | dashboard tổng hợp; tự cảnh báo điểm nghẽn; tự phân tích nguyên nhân sâu hơn (scope dữ liệu hiện có) |
| AI Forecast | Passive | 4 | 60 | 1/2/4 | giảm sai số dự báo 10/30/60%; cần DWH active và 4 tuần dữ liệu |
| RPA | Passive | 3 | 35 | 0.6/1.2/2.4 | giảm khối lượng admin 10/25/50%; không giảm lương trực tiếp |
| Cloud | Passive | 2 | 25 | 0.5/1/2 | giảm chi phí hạ tầng đủ điều kiện 5/12/25%; không tăng slot ngay khi trang bị |
| iPaaS | Passive | 3 | 35 | 0.6/1.2/2.4 | giảm độ trễ đồng bộ dữ liệu 10/30/60%, tối thiểu 0; yêu cầu >=2 app có vendor active |
| Anti-DDoS | Passive | 1 | 10 | 0.15/0.3/0.6 | giảm impact DDoS 40/70/95% |
| WAF | Passive | 1 | 10 | 0.15/0.3/0.6 | giảm risk sự cố web 35/60/90% |
| EDR | Passive | 2 | 20 | 0.2/0.4/0.8 | giảm risk mã độc 30/55/85% |
| Backup/DR | Passive | 2 | 20 | 0.2/0.4/0.8 | giảm thiệt hại dữ liệu 30/60/90% (kể cả sự cố dữ liệu thông thường) |
| NGFW | Passive | 2 | 20 | 0.2/0.4/0.8 | giảm risk sự cố mạng 20/45/75% |
| SOC/SIEM | Passive | 3 | 35 | 0.4/0.8/1.6 | giảm thời gian phát hiện/xử lý 20/40/70% |

Tier 5 được dành cho công nghệ chiến lược sau beta, không tạo offer tier trống. EAM/CMMS, IoT, MES, POS, OMS, CDP và AI Agent độc lập là LATER. BI sao cao không thêm màn hình; mọi thông tin nâng cao tự hiện trong app liên quan. DWH không xóa ledger khi tháo; chỉ giảm cửa sổ truy vấn nâng cao. Forecast chỉ dự báo từ thông tin quan sát và sai số mô phỏng, không đọc RNG tương lai. SCM không tạo hàng từ hư không hay tự mở quyền ERP.

### 5.3 Cộng effect, trần, phạm vi

- Sao cao thay hiệu ứng sao thấp, không cộng 15+35+65. Giảm cùng scope nhân phần còn lại: `1-product(1-r_i)`; tăng capacity cộng bps rồi clamp; xác suất cộng điểm % khác giảm tương đối. Registry áp một lần mỗi ngày. Không giảm chi phí ngoài scope, không sinh tiền/hàng, không vượt capacity bottleneck.
- Cap đề xuất: giảm chi phí biến đổi 45%; process loss 75%; theft loss 85%; capacity +60%; retention tối đa 95%; giảm risk ATTT tối đa 95%; giảm impact ATTT tối đa 97%; giảm thời gian recovery tối đa 85%. Cap riêng theo metric, không dùng cap 75% chung cho Camera AI 80% hoặc 85% chung cho Anti-DDoS 95%.
- Chi phí IT fee, hạ tầng vận hành và admin biến đổi là các bucket riêng; lương cố định không được tự trừ vì RPA. WMS giảm process loss, Camera giảm theft, hết hạn là bucket riêng. TMS chỉ giảm phần cước có thể tối ưu. Data/BI không trực tiếp tạo doanh thu.
- Chỉ SKU equipped, đủ prerequisite, phí và điều kiện nghiệp vụ/exposure mới tạo effect/stack. Sản phẩm không phù hợp hiện N/A trước khi mua; được giữ trong kho nhưng không tính stack. Phòng thủ đủ exposure tính stack ngay cả tuần không có sự cố.

### 5.4 ROI và ví dụ

`direct_saving = eligible_base_cost - eligible_paid_cost`; `net_saving = direct_saving - recurring_fee`; `estimated_payback = total_acquisition_cost / rolling_positive_net_saving`. Không tính payback khi ròng <=0. Ví dụ TMS 2 sao tốn 20M bản đầu + 40M nâng cấp = 60M, phí 1M/tuần. Cước biến đổi 30M/tuần, tiết kiệm 6M, ròng 5M, hoàn vốn tĩnh 12 tuần; nếu chỉ còn 5 tuần, có thể không đáng mua. Chi phí reroll, thời gian chờ và chuyển vendor phải tính khi đánh giá toàn trận. Không quy mọi lợi ích thông tin/ATTT thành ROI chắc chắn.

### 5.5 Nâng sao theo lần mua, kho công nghệ và đổi vendor

| Lần mua cùng product_id | Kết quả | Giá lần mua (P = giá gốc bảng 5.2) | Tổng đã trả |
|---:|---|---:|---:|
| 1 | Sở hữu bản 1★ | 1 × P | 1P |
| 2 | Nâng lên 2★ | 2 × P | 3P |
| 3 | Nâng lên 3★ | 3 × P | 6P |

**Luật PO.** Khi một SKU đã sở hữu, đang trang bị hay nằm trong kho, được rút ra ở shop thì offer hiện là thẻ **Nâng cấp lên N★**. Mua thẻ đó nâng thẳng một bậc; không còn gom bản. SKU đã 3★ bị loại khỏi tập rút của công ty đó. Không ghép khác vendor hoặc khác family. Nếu một shop có hai offer cùng SKU, mua offer thứ nhất xong thì offer thứ hai được định giá lại theo bậc kế tiếp và preview cập nhật ngay.

**Giá nâng cấp (PO đã duyệt, mặc định).** Giá = sao đích × giá gốc. Cách này giữ tổng tiền lên 2★ bằng 3P như v1.2, nên các ví dụ hoàn vốn ở mục 4.8 và 5.4 không đổi; tổng tiền lên 3★ giảm từ 9P xuống 6P. Thứ thay đổi là số lần phải gặp SKU trong shop: 2 lần thay vì 3 để lên 2★, 3 lần thay vì 9 để lên 3★.

**Vòng mở 3★ (PO đã duyệt, mặc định).** Mô phỏng ở mục 4.11 cho thấy SKU được focus lên 3★ rất sớm. Vì vậy offer nâng lên 3★ chỉ xuất hiện từ vòng 6 ở trận 12 tuần và từ vòng 10 ở trận 26/52 tuần (`star3_min_round`). Trước vòng đó, SKU đang 2★ không được rút vào shop và bộ rút chọn lại trên tập hợp lệ. Phương án dự phòng nếu B-3 cho thấy ràng buộc này gây khó chịu: bỏ nó và hạ tỷ lệ focus ở slot 5 từ 25% xuống 15%.

Nâng sao áp ngay trên preview trong pha chuẩn bị, hiệu lực từ đầu tuần sau lock. Phí duy trì chỉ theo sao của SKU đang trang bị. Tổng chi cho một SKU = tiền các lần mua + reroll phát sinh.

- 1 family chỉ 1 SKU được trang bị. Đổi WMS Viettel 2 sao sang WMS VNPT 1 sao: mất 1 stack Viettel, thêm 1 VNPT, dùng hiệu ứng 1 sao; bản Viettel giữ nguyên 2 sao ở kho. Không chuyển sao sang vendor khác. Hệ thống active cũng đổi theo luật này; mục 3.4 điều chỉnh quyền.
- Kho dự trữ chứa 8 SKU chưa trang bị (đề xuất); nâng cấp một SKU đang nằm trong kho không tốn thêm chỗ. Tháo/đổi vendor là thao tác nguyên tử, cần chỗ kho hoặc xác nhận bán. Nếu đầy thì từ chối, không mất tiền. Có thể mua và trang bị ngay nếu có slot.
- Bán một SKU nhận 40% tổng tiền đã trả cho các lần mua của SKU đó, làm tròn xuống; không hoàn phí, không trả reroll; chỉ bán trong pha chuẩn bị; không bán riêng từng bậc sao. Sau khi bán, SKU quay lại tập rút như chưa sở hữu. Undo trước lock trả trạng thái draft đúng, không tạo thêm offer hoặc đổi RNG. Phí duy trì chỉ tính cho danh mục cuối giai đoạn chuẩn bị, đã chốt ở lock; không né phí bằng tháo rồi gắn trong cùng tuần.
- v1 không mô phỏng migration nhiều tuần cho công nghệ (giảm ma sát 30s). Trang bị/mua/nâng sao chốt đầu tuần và effect bắt đầu ngay. Ngừng trang bị thì dừng effect/fee từ đầu tuần. Nếu thiếu tiền duy trì khi resolve, ghi payable đúng kỳ, suspend từ đầu tuần sau, không thu lại khoản đã ghi; feature sinh tồn vẫn free; muốn active lại phải xử lý arrears.

### 5.6 Năng lực CNTT (IT Capacity)

Giới hạn số SKU equipped, mọi sao đều chiếm 1 slot. Free app không chiếm slot. Seed: cấp 1..6 có 4/6/8/10/12/15 slot. Nâng capacity từ ERP là hành động mua hạ tầng riêng không tính stack, không cần sao ERP; chi phí lần lượt 50/90/150/230/350M, mở cấp sau từ vòng 5/10/17/26/36. Chỉ tăng một cấp/vòng, không bán capacity. Cloud không trực tiếp thêm slot (tránh vòng lặp tự kích slot khi equip). Dữ liệu config; điều chỉnh nếu tier 9 không khả thi về kinh tế. Slice cap 8, beta tối đa 15; UI luôn hiện số slot còn lại. Passive không applicable vẫn chiếm slot nếu người chơi cố equip, cảnh báo rõ; không tạo stack.

### 5.7 Shop xoay vòng theo TFT

- Mỗi vòng chuẩn bị có 5 offer, mỗi offer là một lượt mua (bản mới 1★ hoặc thẻ nâng cấp cho SKU đã sở hữu), mua bằng tiền công ty. Shop trong ERP với quick-access từ mọi tab. Mua đánh dấu slot SOLD; không tự refill. Reroll toàn bộ shop phí 5M, tối đa 3 lần/vòng (tuning). Lock shop giữ nguyên offer chưa mua tới vòng kế tiếp, ô đã bán được refill; lock chỉ kéo dài một vòng, cần khóa lại. Reroll chủ động bỏ lock. Không tự nhận vàng hàng tuần: tiền đến từ hoạt động kinh doanh, vay hợp lệ hoặc bán tài sản.
- Shop seed riêng theo match/company/round/refresh_index/slot, không thay do refresh trang; reload, undo và save không sinh danh sách khác. Offer có ID bất biến; command BUY_OFFER xác thực slot còn hàng, giá và tiền; duplicate idempotent. Reroll là phí đã chốt trong draft; có thể undo giao dịch mua thông thường trước ready, không undo reroll để thử RNG miễn phí. Giao dịch draft persist, không reset theo navigation.
- Pool PvE độc lập từng công ty, không dùng pool hữu hạn dùng chung ở beta; có thể sinh trùng trong một shop. Để tránh 76 SKU làm 3 sao bất khả thi, draw theo tier rồi family rồi vendor (đều trong tập enabled/applicable), không đều theo 76 SKU. Slot 1 luôn là ACTIVE family; slot 2–5 theo tier. Mở rộng tier theo vòng: 1–4 [75,25,0,0]; 5–12 [55,35,10,0]; 13–25 [35,40,20,5]; 26–52 [20,35,30,15] (% tier 1..4). Tier trống renormalize. Mọi tier xuất hiện phải có SKU dùng được, family không có thì redraw deterministic trên tập hợp lệ.
- **Định hướng build:** chọn một SKU đã sở hữu làm mục tiêu focus trong ERP; từ lượt refresh tiếp theo, slot 5 có 25% cơ hội là SKU đó nếu đủ điều kiện và chưa 3 sao; sau 3 shop mới liên tiếp không trúng focus, lần thứ 4 đảm bảo slot 5 (nếu slot 5 được refresh; không ghi đè offer đang lock). Chỉ tính lượt tạo mới slot 5 thực sự (không reload/giữ offer lock); đổi focus reset counter, không cho exploit. Mục tiêu là có đường 3 sao mà không biến shop thành catalog tự chọn. Tỷ lệ/counter cần playtest.
- **Mua trực tiếp:** DMS/ERP/HRMS cho phép chọn vendor từ ma trận, giá 125% giá gốc, tối đa 1 lần/family/trận, chỉ nếu chưa từng sở hữu bản trả phí family đó; chỉ mua bản đầu tiên. Không được dùng để farm 2/3 sao. Mọi nâng cấp sau đó qua shop. Free app luôn khả dụng. Các family passive chỉ mua qua shop trong v1.
- NPC cùng luật shop, giá, slot, focus, tiền và feature; khác heuristic. Không được cấp 3 sao theo script. Không có shared pool PvP ở beta; đánh giá sau.

### 5.8 Thứ tự xử lý công nghệ trong draft

Client gửi lệnh tuần tự với idempotency và version; server ghi draft atomic, trả preview cash, offer, sao, equipped, feature, tier. Khóa lệnh: kiểm toàn bộ kế hoạch cuối cùng; các thao tác phụ thuộc quyền sau khi nâng cấp hợp lệ được chấp nhận, lệnh không còn quyền bị đánh dấu invalid và loại rõ lý do. Không rollback các giao dịch reroll đã commit draft chỉ vì một lệnh khác invalid. Chốt tập hợp lệ tại lock; thực thi đúng một lần trước ngày 1, sau đó compute stars, entitlements, effects, stack, phí. Không cập nhật sao giữa tuần. NPC xử lý cùng pipeline. Chỉ cho xem thông tin public và KPI của mình; preview không simulate tương lai chính xác.


## 6. Vendor synergy — tộc/hệ công nghệ

### 6.1 Định hướng và sử dụng tên

PO yêu cầu dùng trực tiếp Viettel, VNPT, FPT, CMC, MISA, Vin (Vingroup), Bkav và VNG làm tên hiển thị. Mọi SKU, danh mục, năng lực, ưu đãi, giá, buff và quan hệ khắc chế bên dưới đều hư cấu để thiết kế game; không phải sản phẩm/danh mục thực tế hay sự chứng thực của hãng. Không khẳng định quyền sử dụng thương hiệu đã được xác minh; bản prototype dùng text, không logo, không giả mạo tài trợ, để display_name configurable và rà soát quyền trước khi phát hành công khai. Việc giữ tên thật là yêu cầu PO; việc chọn tám tên và định hướng cụ thể là đề xuất thiết kế.

Vendor đa năng cần stack cao; vendor chuyên biệt có ngưỡng thấp, effect hẹp. Không có vendor bắt buộc. Không cộng thuế suất thực: Viettel giảm chi phí CNTT thay cho thuế, theo bản thiết kế; nếu PO muốn buff thuế game, phải có mô hình thuế và test độc lập, không hoàn thuế khi lỗ.

### 6.2 Luật stack

- `stack(v) = count(distinct family_id có license ACTIVE, vendor=v, đã triển khai, đủ điều kiện sử dụng trong scenario)`. Phòng thủ đã active và có exposure được tính dù không xảy ra sự cố. Không tính starter generic, module nâng cấp, bản sao, trial, pending, license không có nghiệp vụ/exposure phù hợp. Phần mềm có prerequisite chưa đạt không active. Một family chỉ có một vendor active. 
- Mốc cao **thay thế** mốc thấp, không cộng dồn 2+3+4+5. Tier cập nhật tại đầu ngày, snapshot sau khi license kích hoạt; không có thao tác trong 7 ngày resolve. Đổi vendor tại ranh giới tuần, không tính hai bản cùng lúc; thanh lý theo mục 5.5, chỉ undo mua trước lock.
- Một SKU được định danh theo family và vendor; beta dùng giá chuẩn mục 5.2 và cùng hiệu ứng theo family/sao; shop xoay vòng và mua trực tiếp hạn chế theo mục 5.7. Không cần phát triển UI mới cho từng vendor. Không bán stack bằng tiền thật.
- Buff synergy mặc định áp trên phạm vi doanh nghiệp đủ điều kiện, không chỉ item cùng vendor; ngoại lệ Bkav cần phòng thủ active đúng loại (của bất kỳ vendor) và exposure. CMC recovery chỉ hạ tầng thông thường, không cộng chồng recovery ATTT. Sử dụng cap toàn cục mục 5.3/7.4. Không cộng thẳng thị phần, tiền, hàng hoặc năng lực khi thiếu nhân sự/tài sản.

### 6.3 Tám vendor và toàn bộ mốc

| Vendor | Định hướng | Stack | Tổng hiệu ứng tại mốc (không cộng mốc trước) |
|---|---|---:|---|
| Viettel | Tinh gọn chi phí | 3 | -5% phí CNTT |
| Viettel | Tinh gọn chi phí | 5 | -10% phí CNTT; -3% chi phí hành chính biến đổi |
| Viettel | Tinh gọn chi phí | 7 | -15% phí CNTT; -5% chi phí hành chính biến đổi |
| Viettel | Tinh gọn chi phí | 9 | -20% phí CNTT; -8% chi phí hành chính biến đổi |
| VNPT | Mở rộng phân phối | 2 | +3 điểm % xác suất mở điểm bán |
| VNPT | Mở rộng phân phối | 4 | +6 điểm % xác suất mở điểm bán |
| VNPT | Mở rộng phân phối | 6 | +9 điểm % xác suất mở điểm bán; +5% công suất sales |
| VNPT | Mở rộng phân phối | 8 | +12 điểm % xác suất mở điểm bán; +10% công suất sales |
| FPT | Dữ liệu và tự động hóa | 2 | -5% sai số dự báo |
| FPT | Dữ liệu và tự động hóa | 4 | -10% sai số dự báo; -5% khối lượng công việc hành chính |
| FPT | Dữ liệu và tự động hóa | 6 | -20% sai số dự báo; -10% khối lượng công việc hành chính |
| FPT | Dữ liệu và tự động hóa | 8 | -30% sai số dự báo; -15% khối lượng công việc hành chính |
| CMC | Hạ tầng và tích hợp | 2 | -10% chi phí hạ tầng số |
| CMC | Hạ tầng và tích hợp | 3 | -15% chi phí hạ tầng số; -15% thời gian phục hồi hạ tầng |
| CMC | Hạ tầng và tích hợp | 5 | -20% chi phí hạ tầng số; -30% thời gian phục hồi hạ tầng |
| MISA | Tài chính và nhân sự | 2 | -5% chi phí hành chính biến đổi |
| MISA | Tài chính và nhân sự | 3 | -10% chi phí hành chính biến đổi; -5% thời gian thu công nợ |
| MISA | Tài chính và nhân sự | 4 | -15% chi phí hành chính biến đổi; -10% thời gian thu công nợ |
| Vin (Vingroup) | Mở rộng tài sản và kho vận | 2 | -5% chi phí mở rộng cơ sở vật chất |
| Vin (Vingroup) | Mở rộng tài sản và kho vận | 4 | -10% chi phí mở rộng cơ sở vật chất; +5% công suất xuất kho |
| Vin (Vingroup) | Mở rộng tài sản và kho vận | 6 | -15% chi phí mở rộng cơ sở vật chất; +10% công suất xuất kho |
| Bkav | ATTT | 2 | -10% thiệt hại ATTT còn lại |
| Bkav | ATTT | 3 | -20% thiệt hại ATTT còn lại |
| Bkav | ATTT | 4 | -30% thiệt hại ATTT còn lại; -15% thời gian phục hồi ATTT |
| Bkav | ATTT | 5 | -40% thiệt hại ATTT còn lại; -25% thời gian phục hồi ATTT |
| VNG | Giữ khách và marketing | 2 | +2 điểm % tỷ lệ giữ chân khách |
| VNG | Giữ khách và marketing | 3 | +4 điểm % tỷ lệ giữ chân khách; +5% hiệu quả marketing |
| VNG | Giữ khách và marketing | 5 | +7 điểm % tỷ lệ giữ chân khách; +10% hiệu quả marketing |

**Effect contracts và điều kiện:**

- Viettel: `it_fee` chỉ recurring license/IT service eligible, không giảm giá mua, lương, thuế, lãi. Chi phí hành chính không bao gồm lương cố định hoặc IT fee đã ghi bucket khác.
- VNPT: cộng điểm phần trăm xác suất chuyển đổi outlet tiềm năng, cap 85%; không tự mở đại lý nếu thiếu vốn, sales hoặc nhu cầu. Áp cap capacity hiện hành.
- FPT: forecast error giảm trên residual error của module Forecast active, không lộ seed hoặc chính xác tuyệt đối. Mốc 2 có ích trực tiếp với DWH + Forecast (4 tuần dữ liệu); có thể kích stack từ hai family khác nhưng UI phải báo bonus chưa có tác dụng. Admin workload giảm nhu cầu công việc, không giảm lương đã trả.
- CMC: hạ tầng số eligible là chi phí vận hành hạ tầng không gồm recurring software đã giảm ở bucket IT fee; nếu chưa tách được ledger bucket thì effect này chưa bật. Recovery áp sự cố hạ tầng thông thường (mất dịch vụ, lỗi đồng bộ, phục hồi dữ liệu), không tăng hazard ATTT. Nếu thiếu mô hình sự cố hạ tầng, mốc recovery là conditional, phải hiển thị trước mua.
- MISA: admin variable cost như Viettel, kết hợp nhân và cap; thu công nợ chỉ giảm delay hành chính có thể kiểm soát, không giảm kỳ hạn tối thiểu hợp đồng, không tự trả nợ thay khách. Dùng daily substep hoặc fractional carry để tránh làm tròn 5% thành 0 hoặc 1 ngày cố định; nếu bán tiền mặt, công nợ không có effect.
- Vin: giảm chi phí đầu tư mở rộng kho/điểm bán do doanh nghiệp chịu, không áp giá mua hàng, bất động sản ngoài game, bán lại hay hoàn tiền. Chỉ công suất pick khi có kho. Chi phí mở rộng tính theo đội hình công nghệ cuối draft hợp lệ tại lock; preview phải cập nhật theo equip/unequip. Không giảm giá thanh lý, tránh mua–hoàn để khai thác.
- Bkav: giảm residual loss chỉ trên sự cố có counter active đúng scope, không thay prevention probability. Recovery giảm duration thực nếu counter hỗ trợ; tính lại damage một lần, không tính cả thiệt hại đã giảm do downtime. Kết hợp reduction nhân, cap impact 97% tổng so với no defense; giữ một phần rủi ro. Không dùng buff để thực hiện tấn công thật.
- VNG: cộng pp retention vào tập khách đủ điều kiện; cap 95%; tăng hiệu quả marketing theo số khách tiềm năng trên mỗi đơn vị ngân sách, không tạo demand ngoài market cap, không buff trực tiếp revenue. Không có khách hàng lặp lại hoặc marketing spend thì buff tương ứng vô hiệu.

### 6.4 Ma trận catalog beta (SKU hư cấu, không phải portfolio thực tế)

Mỗi dấu ✓ là một SKU vendor × family. Giá, phí, hiệu ứng gốc lấy từ mục 5.2. NGFW và SOC/SIEM phải có ở beta đầy đủ nếu bật Bkav 5. MVP không cần build giao diện riêng cho bất kỳ SKU nào.

| Family | Viettel | VNPT | FPT | CMC | MISA | Vin (Vingroup) | Bkav | VNG |
|---|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|
| DMS | ✓ | ✓ | ✓ | – | ✓ | ✓ | – | ✓ |
| ERP | ✓ | – | ✓ | – | ✓ | ✓ | – | – |
| HRMS | ✓ | ✓ | ✓ | – | ✓ | – | – | – |
| WMS | ✓ | ✓ | ✓ | – | – | ✓ | – | – |
| TMS | ✓ | ✓ | – | – | – | ✓ | – | – |
| CRM | – | ✓ | ✓ | – | ✓ | – | – | ✓ |
| Camera AI | ✓ | ✓ | – | – | – | ✓ | – | – |
| SCM | ✓ | ✓ | ✓ | – | – | ✓ | – | – |
| DWH | ✓ | ✓ | ✓ | ✓ | – | – | – | ✓ |
| BI | – | ✓ | ✓ | ✓ | ✓ | – | – | ✓ |
| AI Forecast | – | ✓ | ✓ | – | – | – | – | ✓ |
| RPA | ✓ | – | ✓ | – | ✓ | – | – | – |
| Cloud | ✓ | ✓ | ✓ | ✓ | – | ✓ | – | ✓ |
| iPaaS | ✓ | ✓ | ✓ | ✓ | – | – | – | ✓ |
| Anti-DDoS | ✓ | – | – | ✓ | – | – | ✓ | – |
| WAF | ✓ | – | – | ✓ | – | – | ✓ | – |
| EDR | ✓ | – | – | – | – | – | ✓ | – |
| Backup/DR | ✓ | – | – | ✓ | – | – | ✓ | – |
| NGFW | ✓ | – | – | ✓ | – | – | ✓ | – |
| SOC/SIEM | ✓ | – | – | ✓ | – | – | ✓ | – |
| **Số family** | 17 | 12 | 12 | 9 | 6 | 7 | 6 | 7 |


### 6.5 Đường build và applicability theo loại hình

| Vendor | Đường build mẫu tới mốc tối đa (một trong các phương án, không bắt buộc) | Ngành/scenario phù hợp |
|---|---|---|
| Viettel 9 | DMS, ERP, HRMS, WMS, TMS, SCM, Cloud, RPA, iPaaS | phân phối lớn, FMCG biên thấp |
| VNPT 8 | DMS, HRMS, CRM, WMS, TMS, SCM, BI, Cloud | mở đại lý, FMCG, nhiều khu vực; BI mở khi đủ prerequisite hoặc đổi BI bằng Camera AI |
| FPT 8 | ERP, DWH, AI Forecast, BI, RPA, iPaaS, SCM, HRMS | hàng biến động, thực phẩm, thời trang; Forecast cần lịch sử |
| CMC 5 | Cloud, iPaaS, DWH, Backup/DR, SOC/SIEM | doanh nghiệp nhiều workflow số, vận hành phụ thuộc CNTT |
| MISA 4 | ERP, HRMS, DMS, RPA | SME, vốn hạn chế, công nợ B2B |
| Vin 6 | WMS, TMS, Camera AI, SCM, ERP, DMS | nhiều kho/điểm bán, mở rộng vật lý |
| Bkav 5 | EDR, Backup/DR, WAF, Anti-DDoS, SOC/SIEM (hoặc NGFW tùy exposure) | doanh nghiệp nhiều kênh số, PvP tương lai; không ép PvE |
| VNG 5 | CRM, DMS, DWH, BI, Cloud | mua lặp lại, marketing, bán lẻ đa kênh tương lai |

Một trận phân phối FMCG B2B không có kênh online/exposure web thì không thể mặc định kích Bkav 5 từ WAF/Anti-DDoS vô dụng; chỉ hiện các mốc khả thi theo scenario, tier 2–4 tùy exposure và portfolio. DMS portal/API nghiệp vụ giả lập là một exposure nếu mở chức năng phù hợp. Web D2C ở mục 4.12 là exposure web đầy đủ; gian hàng trên sàn thì không. Beta dùng bản đồ 20 ngành FMCG, ba kênh GT/chuỗi riêng/online theo mục 4. Công nghệ, sao và vendor stack theo các license hợp lệ khi đổi ngành; hệ thống tính lại phạm vi tác dụng theo nghiệp vụ thực tế.

Ví dụ hybrid: ERP + HRMS MISA (2), DMS + CRM VNPT (2), WMS + TMS + Cloud Viettel (3), EDR + Backup Bkav (2), nếu có exposure endpoint/dữ liệu. Đây là bốn tier với 9 family distinct. Full Viettel 9 và hybrid có trade-off; không cho vừa sở hữu hai vendor cùng family để kích đồng thời. Lean/no-tech vẫn là build hợp lệ.

### 6.6 ATTT chuyên biệt: kinh tế và mốc thấp

Baseline 0,15%/tuần trong 52 vòng có ~7,5% khả năng gặp sự cố trước exposure/early protection. Ví dụ giả định thiệt hại residual 100M/event đã gồm mất lợi nhuận: một buff Bkav 2 giảm 10% residual chỉ tránh kỳ vọng khoảng 0,78M/trận (52 × 0,0015 × 100M × 10%). Trong khi EDR + Backup theo catalog hiện có giá mua 40M và phí 0,4M/tuần; base effects của hai sản phẩm có giá trị bổ sung nhưng không thể khẳng định ROI dương. Không tăng hazard PvE để ép mua, không coi phòng thủ là bắt buộc. Cho phép trì hoãn đầu tư, thuê gói phòng thủ quy mô nhỏ (LATER sau đo), Backup hỗ trợ lỗi dữ liệu thông thường đúng chức năng, hiển thị risk estimate và downside. PvP sẽ có hazard khác, cân bằng riêng. Mốc 2/3/4/5 để tạo build phòng thủ từng bước; không mặc định phải mua tới 5. Kiểm tra các tier theo residual cap, giảm giá nếu quá ít uptake, không buff doanh thu ngoài phạm vi. Từ v1.3, giá trị của phòng thủ đến chủ yếu từ thẻ đối kháng (mục 7.5–7.6) và sự cố hạ tầng (mục 8.4); phép tính 0,78M ở trên chỉ còn đúng cho riêng phần sự cố ngẫu nhiên.

### 6.7 Kiểm tra reachability và cân bằng

Slice S3: 5 family DMS, ERP, HRMS, WMS, TMS; bật Viettel 3, VNPT 2, MISA 2; catalog slice chỉ enable mốc đạt được. Beta bật đủ 20 family/8 vendor theo scenario; 28 mốc. Số family hợp lệ theo exposure/prerequisite phải >= mốc, nếu không hiển thị mốc chưa khả dụng. FPT/VNG/MISA buff cần metric tương ứng; FPT 2 không có Forecast thì không có giảm sai số. Không thay đổi tax thực hoặc tạo ưu đãi thuế thật. So build dọc 3 sao với build ngang kích tộc và hybrid; test cùng seed, cùng ngân sách, cùng độ khó. Capability synergy ngoài vendor là LATER, ưu tiên không chồng thêm buff số học ở beta.


## 7. ATTT, rủi ro PvE và đối kháng PvP

### 7.1 Phạm vi an toàn và thiết kế

ATTT là hệ phòng thủ và quản trị rủi ro, không phải minigame tấn công mạng thật. Mọi sự cố/hành động PvP là event trừu tượng trong engine, chỉ tác động state doanh nghiệp ảo. Không sử dụng địa chỉ IP/domain thật, không gửi traffic, không mã độc, không công cụ khai thác hay thao tác lên hạ tầng/người chơi ngoài game. Sự cố trong game không ảnh hưởng auth, server, dữ liệu cá nhân hoặc kết nối thật. Các luật bảo mật ứng dụng thật nằm riêng ở mục kỹ thuật.

### 7.2 Threat taxonomy và counter

| Event mô phỏng | Điều kiện exposure | Tổn thất game | Phòng thủ chính | Phòng thủ phụ |
|---|---|---|---|---|
| DDoS | Có kênh/portal online hoặc API business giả lập | giảm throughput đơn online trong thời gian sự cố | Anti-DDoS | Cloud resilience nếu có |
| Web app incident | Có web app giả lập exposed | downtime kênh số, chi phí xử lý | WAF | SOC phát hiện sớm |
| Malware/virus | Có endpoint nghiệp vụ mô phỏng | giảm capacity admin, xử lý đơn và phục hồi | EDR/AV | SOC, Backup nếu có dữ liệu bị ảnh hưởng |
| Network incident | Có mạng nội bộ/kết nối mô phỏng | gián đoạn một số workflow | NGFW | SOC |
| Data disruption/ransomware event | Có dữ liệu số quan trọng | downtime và chi phí phục hồi | EDR với nhánh malware; Backup/DR giảm impact | SOC |

Không mô tả WAF chống mọi DDoS hoặc Anti-DDoS chống virus. Backup không ngăn sự cố, chỉ giảm thiệt hại sau khi xảy ra. SIEM/SOC không bảo đảm block tự động; tăng detection/recovery. Các effect là mô phỏng khái quát; không tuyên bố hiệu quả của sản phẩm thật.

### 7.3 PvE hiếm nhưng có ý nghĩa

Baseline tổng hazard mỗi tuần của doanh nghiệp có exposure chuẩn: 0,15% (giả thuyết thử nghiệm), không phải 0,15% mỗi loại cộng lại. Phân loại event theo trọng số phù hợp exposure. Một công ty 52 vòng có xác suất gặp ít nhất một event khoảng `1-(1-0.0015)^52 ≈ 7.5%` nếu các tuần độc lập và p không đổi. Nhiều doanh nghiệp trong thị trường có thể gặp sự cố, nhưng không có đợt tấn công dồn lên player. Tăng exposure với kênh số/quy mô trong khoảng 0,5..2× có cap; không có exposure tương ứng thì threat weight 0. Tutorial và 3 vòng đầu không có sự cố phá hủy. Seed tách cyber khỏi demand. Từ v1.3, sự cố ngẫu nhiên chỉ còn là nhiễu nền; nguồn rủi ro chính là thẻ đối kháng ở mục 7.5 và sự cố hạ tầng ở mục 8.4.

Chỉ dùng xác suất nhỏ vì game ưu tiên kinh doanh. Đừng làm ATTT thành khoản mua bắt buộc ở mọi trận PvE: nếu xác suất cực thấp, người chơi bỏ qua phòng thủ có thể là quyết định hợp lý. Để tạo lựa chọn hợp lý mà không tăng tần suất giả tạo, phòng thủ có gói giá thấp theo quy mô, vendor synergy, giảm chi phí gián đoạn ngoài cyber nếu đúng chức năng (Backup/DR hỗ trợ phục hồi sự cố dữ liệu thông thường), hoặc kịch bản ngành số có exposure cao hơn với báo trước.

- Một sự cố thông thường: gián đoạn 1–2 ngày game trên kênh ảnh hưởng; recovery fee + mất phần lợi nhuận cơ hội hợp lý.
- Cap thiệt hại trực tiếp mỗi event (đề xuất nhỏ hơn 5% tài sản thuần, 30% tiền mặt đầu tuần hoặc cap fixed theo tier; thiết kế xử lý cash=0, equity âm). Outage capacity giảm tối đa 30% trong tuần nếu không bảo vệ. Không xóa toàn bộ công ty từ RNG; cap bảo vệ beginner; khó hơn ở scenario nâng cao nếu PO duyệt.
- Sự cố kéo dài có timer theo ngày; một active incident mỗi company/threat, max 1 event gây thiệt hại lớn mỗi 4 vòng ở PvE; không stack vô hạn.
- Hiển thị `risk estimate` theo band, exposure, residual risk, counter tương ứng, log và loss prevented. Không lộ seed/roll tương lai cho player. Tutorial có scripted event riêng không nằm trong xác suất standard.

### 7.4 Mô hình resolve

```
base_weekly_hazard = config.base_hazard * exposure_scale
p_incident_type = allocation_of_hazard_by_eligible_threat
p_success = clamp(p_incident_type * prevention_multiplier, 0, threat_cap)
incident = seeded_roll < p_success
residual_impact = base_impact * mitigation_multiplier * recovery_multiplier
actual_loss = clamp_by_exposure_and_financial_caps(residual_impact)
```

Có hai lớp: prevention giảm xác suất; mitigation/recovery giảm hậu quả. Áp thông số theo cấp sao mục 5.2, cap riêng mục 5.3. Bkav synergy giảm phần impact còn lại nếu có phòng thủ đúng loại. Recovery chỉ giảm duration và các chi phí phụ thuộc duration; không nhân thêm lần nữa lên khoản đã giảm. Cyber loss không ghi trùng doanh thu không phát sinh do outage. Sự cố theo ngày, phân loại impact và counter, log riêng. PvE chuẩn dùng hazard tổng 15 bps/tuần trước modifier, không bắt buộc mua phòng thủ. Tất cả diễn ra trong simulation state.

### 7.5 Đối kháng từ tuần 8 — thẻ gây rối giữa các doanh nghiệp trong trận

**Luật PO.** Từ vòng 8, mỗi doanh nghiệp trong trận, gồm người chơi và NPC, có thể chi tiền ảo mua một **thẻ đối kháng** nhắm vào một đối thủ. Thẻ là event trừu tượng trong engine: chọn `company_id`, trả tiền, engine tung xác suất và ghi tác động lên state của doanh nghiệp ảo. Không có quy trình kỹ thuật, không địa chỉ thật, không hành động mạng nào ngoài game. Ngoài đời đây là hành vi phạm pháp; trong game điều đó được thể hiện bằng cơ chế truy vết, tiền phạt và mất uy tín.

| Thẻ (tên trong game) | Loại sự cố mô phỏng | Mục tiêu phải có | Giá thẻ | Tác động khi mục tiêu không phòng thủ | Phòng thủ chính / phụ |
|---|---|---|---:|---|---|
| Gây nghẽn kênh số | DDoS | Web D2C hoặc cổng đặt hàng của DMS ≥1★ | 6M | Giảm 60% lượng đơn xử lý qua kênh số trong 2 ngày; phí khắc phục 4M | Anti-DDoS / Cloud |
| Phá cổng web | Sự cố ứng dụng web | Web D2C | 6M | Web ngừng nhận đơn 2 ngày; phí khắc phục 4M | WAF / SOC |
| Cài mã độc | Mã độc | Mọi doanh nghiệp (máy trạm nghiệp vụ) | 8M | Giảm 50% công suất admin và xử lý đơn tại kho trong 3 ngày; phí khắc phục 6M | EDR / SOC, Backup |
| Khóa dữ liệu | Gián đoạn dữ liệu | Có ít nhất một app vendor ≥1★ | 12M | Các app vendor về chế độ 0★ thủ công trong 3 ngày, chính sách tự động tắt; phí khắc phục 10M | EDR giảm xác suất; Backup/DR giảm thiệt hại |

Xác suất thành công gốc 70%, sau đó nhân với hệ số ngăn chặn của phòng thủ đúng loại theo sao (mục 5.2) và trần ở mục 5.3. Phòng thủ sai loại không có tác dụng. Mọi con số trong bảng là seed để thử.

| Luật | Giá trị seed |
|---|---|
| Mở khóa | Vòng 8. Trận 12 tuần bật theo kịch bản; chế độ Tutorial và Casual có công tắc "Hòa bình" để tắt |
| Nhịp độ bên tấn công | Tối đa 1 thẻ mỗi 3 vòng; tổng tiền thẻ trong một vòng không quá 10% tiền mặt đầu vòng |
| Bảo vệ mục tiêu | Tối đa 1 sự cố có tác động mỗi vòng; khiên 2 vòng sau mỗi sự cố thành công; thẻ thừa cùng mục tiêu được hoàn tiền theo luật công bố trước lock |
| Trần thiệt hại | Không quá 25% sản lượng tuần của phần bị ảnh hưởng; sau sự cố tiền mặt không bị kéo xuống dưới nghĩa vụ bắt buộc của tuần; không phá sản trực tiếp vì một thẻ |
| Tiền của bên tấn công | Trả dù thất bại. Thiệt hại của mục tiêu không chuyển thành tiền cho bên tấn công; lợi ích chỉ đến qua thị trường khi khách của mục tiêu chuyển sang quầy khác |
| Thời điểm phòng thủ | Tính phòng thủ đang trang bị ở đầu pha resolve; mua trong tuần bị tấn công không kịp |
| Dải phòng thủ công khai | Mỗi doanh nghiệp hiện một trong ba dải Mỏng / Vừa / Dày theo số loại phòng thủ đang trang bị và sao. Bên tấn công chỉ thấy dải, không thấy SKU |
| Truy vết | Nền 10%. SOC/SIEM ở mục tiêu nâng lên 30/50/70% theo sao. Bị lộ: nộp phạt 3 × giá thẻ vào quỹ hệ thống, điểm tin cậy với đại lý giảm trong 2 tuần, tên hiện trên bản tin tuần |
| Doanh nghiệp không thể bị nhắm | Đang mất khả năng thanh toán, đang trong khiên, hoặc không có điều kiện ở cột "Mục tiêu phải có" |

**NPC dùng cùng luật.** Mỗi profile có ngưỡng hiếu chiến riêng (`cost_leader` thấp, `brand_builder` gần 0, `digital_optimizer` cao). NPC chỉ mua thẻ khi thiệt hại kỳ vọng lên mục tiêu, sau khi nhân với hệ số theo dải phòng thủ, lớn hơn giá thẻ nhân ngưỡng, và còn đủ đệm tiền mặt. Điểm chọn mục tiêu = thiệt hại kỳ vọng × mức chồng lấn thị trường × khoảng cách thứ hạng. NPC không cộng điểm vì mục tiêu là người chơi. QA đo tỷ lệ thẻ rơi vào ghế người chơi so với kỳ vọng theo hạng (test A05).

**Hệ quả thiết kế.** Thiệt hại tỷ lệ theo quy mô còn giá thẻ cố định, nên công ty dẫn đầu bị nhắm nhiều hơn; đây là cơ chế kéo lại tự nhiên cho người đang thua. Dải phòng thủ công khai khiến phòng thủ có giá trị răn đe: kẻ tấn công chuyển sang mục tiêu mỏng hơn.

**Người thật đấu người thật** vẫn là S6. Khi đó dùng cùng bộ thẻ, thêm chống teaming, chống dồn mục tiêu và log review. Nếu tỷ lệ thắng bị chi phối bởi thẻ thay vì kinh doanh, chuyển thẻ thành chế độ tùy chọn hoặc bỏ khỏi ranked.

### 7.6 Đã đủ nặng để mua ATTT chưa? Phép tính tay trước khi mô phỏng

Phép tính dưới đây chỉ là số học trên giả định, chưa phải kết quả mô phỏng. Gọi C là lãi đóng góp một tuần của mục tiêu.

- Thẻ Cài mã độc lên mục tiêu không phòng thủ: mất 3/7 × 50% ≈ 21% sản lượng tuần, cộng 6M phí. Thiệt hại D ≈ 0,21 × C + 6M. Với C = 20 / 40 / 80 triệu thì D ≈ 10 / 15 / 23 triệu.
- Bên tấn công bỏ 8M, kỳ vọng gây 0,7 × D ≈ 7 / 10 / 16 triệu. Thẻ chỉ đáng mua khi mục tiêu có C trên khoảng 25 triệu/tuần và là đối thủ trực tiếp về hạng hoặc địa bàn.
- Mục tiêu thiết kế cho tần suất: một công ty trong top 2 nhận khoảng 1 lượt thẻ ở trận 12 tuần, 4 lượt ở trận 26 tuần, 9 lượt ở trận 52 tuần. Trần lý thuyết theo luật khiên là 2 / 7 / 15.

| Trận, C = 40 triệu/tuần | Thiệt hại kỳ vọng nếu không phòng thủ | EDR 1★ mua ở tuần 8 (giá + phí) | Lợi ích nếu chỉ tính phần chặn được (30%, mọi thẻ đều là mã độc) | Lợi ích nếu dải phòng thủ đẩy hết thẻ sang đối thủ khác |
|---|---:|---:|---:|---:|
| 12 tuần | khoảng 10M | 21M | 3M → lỗ 18M | 10M → lỗ 11M |
| 26 tuần | khoảng 41M | 24M | 12M → lỗ 12M | 41M → lãi 17M |
| 52 tuần | khoảng 92M | 29M | 28M → gần hòa | 92M → lãi 63M |

**Kết luận.** Thẻ đối kháng nặng hơn hẳn sự cố ngẫu nhiên 0,15%/tuần, nhưng riêng nó chưa đủ ở giá hiện tại. Ở trận 12 tuần chỉ có 5 tuần đối kháng nên phòng thủ vẫn lỗ, kể cả cho người dẫn đầu. Ở trận 26 tuần, một lớp 1★ chỉ có lãi nhờ hiệu ứng răn đe của dải phòng thủ công khai. Ở trận 52 tuần hoặc với công ty lớn (C từ 80 triệu), phòng thủ có lãi rõ. EDR 2★ (60M + phí) lỗ ở cả 12 và 26 tuần với C = 40 triệu.

Dải phòng thủ công khai đã được PO duyệt và là mặc định. Ba núm chỉnh, theo thứ tự nên thử trong thí nghiệm B-8: (1) so dải công khai với dải ẩn để đo giá trị răn đe; (2) hạ giá gốc nhóm ATTT hoặc gộp thành gói; (3) nâng ngưỡng hiếu chiến của NPC. Mục tiêu cân bằng đề xuất: ở trận 26 tuần, công ty top 2 hòa vốn với một lớp phòng thủ 1★ đúng loại; công ty ở nửa dưới bảng bỏ qua phòng thủ vẫn là quyết định hợp lý. Sự cố hạ tầng ở mục 8.4 cộng thêm một nguồn giá trị nữa cho riêng Backup/DR và Cloud.

## 8. Sự kiện thị trường, tiến trình, xếp hạng

### 8.1 Sự kiện

Nhóm demand (nắng nóng, lễ/Tết, đổi xu hướng), supply (giá nhập tăng, nhà cung cấp trễ), cost (nhiên liệu tăng, sàn tăng phí), labor (lương thị trường), tech (giá license ưu đãi), thiên tai và hạ tầng (mục 8.4), cyber ngẫu nhiên hiếm riêng. Khoảng 1 sự kiện đáng chú ý mỗi 3–5 vòng; báo trước khi có thể, UI top 3 cảnh báo. Sự kiện gắn vùng, ngành/dịp mua hoặc tuyến giao và kéo dài 1..3 tuần; không buff theo cảm tính. Có ceiling khi nhiều event cùng metric; không dùng cyber như một sự kiện thường xuyên.

### 8.2 Progression

Early (1–10): sống sót, hàng hóa/giá, nhân sự nhỏ, 1–2 phần mềm. Mid (11–25): mở rộng, kho/logistics, build vendor. Late (26–45): tự động, data, tối ưu, phòng thủ tùy exposure. End (46–52): giá trị công ty, lợi nhuận bền vững, không mua capex không cần thiết. Không ép mua công nghệ theo level; điều kiện gồm shop, slot, tiền và prerequisite. Mở dần UI theo tutorial/tiến trình tránh overload, không ngăn nghiệp vụ sinh tồn.

### 8.3 Win condition

Đề xuất rank cuối trận theo điểm chuẩn hóa so với các công ty cùng scenario: 45% net asset/equity (trừ nợ), 30% cumulative net profit, 15% thị phần giá trị sell-out toàn bản đồ trung bình 4 tuần cuối theo mục 4.2 (tuần không có giao dịch toàn bản đồ bỏ khỏi trung bình; cả cửa sổ trống thì phần điểm này bằng 0), 10% financial resilience (cash coverage, debt service); insolvent xếp cuối. Beta chọn fixed scenario target: component = clamp(metric/target,0,2) × 100; target >0 và freeze theo scenario, negative profit/equity tính 0. Resilience = 0.5×clamp(cash/4-week mandatory opex,0,2) + 0.5×clamp(operating cash flow / due debt service,0,2); khi không có nợ đặt debt-service component = 1, khi mẫu số opex=0 đặt coverage=1. Tất cả nhân 100 và trọng số tương ứng. Targets hiệu chỉnh ở S0 từ headless seeds; slice có thể rank equity đơn giản ghi rõ. Không cộng trùng market share + revenue quá nặng; giá trị công ty không phải cash đơn thuần. Có bảng thành tích riêng: profit leader, market leader, digital efficiency, resilience. Score không tự thưởng vì sở hữu nhiều license. **Cách tính công nghệ vào vốn chủ (PO đã duyệt):** tiền mua và nâng cấp ghi thành tài sản, định giá trong equity theo giá thanh lý 40%; phí tuần là chi phí. Nếu ghi toàn bộ tiền mua vào chi phí, cả hai thành phần 45% và 30% cùng giảm và build không công nghệ được lợi sẵn. Vì equity đã gồm lợi nhuận giữ lại, thí nghiệm B-7 so thêm bộ trọng số 60/15/15/10; bộ 45/30/15/10 là mặc định cho tới khi có kết quả.

Tie-break: equity rồi cash coverage rồi stable deterministic ID. Lưu score components, không dùng random tie-break nếu cùng trạng thái.


### 8.4 Thiên tai và sự cố hạ tầng (DC/DR)

Thiên tai được thêm để tạo rủi ro có thể lường trước, không để ép mua DC/DR. Trụ cột ở mục 1.2 và D11 yêu cầu mọi giải pháp là lựa chọn. Thiên tai vì vậy có lịch mùa công khai, có cảnh báo trước và có ít nhất một cách đối phó không cần công nghệ. Người chơi biết trước rủi ro và tự chọn mức bảo vệ.

| Sự kiện | Phạm vi | Tác động khi không chuẩn bị | Cách đối phó |
|---|---|---|---|
| Bão, ngập | Một khu hoặc một tuyến, 2–4 ngày | Sức chở trên tuyến giảm 50%, một phần tạp hóa đóng cửa. Trước bão hộ mua trữ hàng để lâu; sau bão ví của nhóm hộ bị ảnh hưởng giảm trong 1–2 tuần | Giao sớm theo cảnh báo, tồn an toàn tại quầy, kho ở khu khác, đổi tuyến |
| Ngập kho | Kho của doanh nghiệp trong khu bị ảnh hưởng | Mất tối đa 15% giá trị tồn tại kho đó | Bảo hiểm tồn kho, chia tồn hai kho, kê cao hàng (chi phí một lần) |
| Mất điện kéo dài | Một khu, 1–2 ngày | Hàng mát và đông lạnh (C06, C14) hỏng theo giờ; cửa hàng riêng giảm giờ bán | Máy phát cho kho lạnh (tài sản), giảm tồn lạnh trước cảnh báo |
| Sự cố trung tâm dữ liệu | Doanh nghiệp có app vendor ≥1★ | App về chế độ 0★ thủ công 1–3 ngày, chính sách tự động tắt, công suất xử lý đơn giảm 40%; web D2C ngừng nhận đơn | Backup/DR giảm thời gian và thiệt hại 30/60/90%; Cloud giảm thêm thời gian gián đoạn; không dùng app vendor thì miễn nhiễm |

**Luật.**

- **Lịch mùa.** Mỗi trận công bố từ SETUP một cửa sổ mùa mưa bão dài 6 tuần trong mỗi 26 tuần. Trong cửa sổ, DMS hiện dải xác suất theo khu cho tuần tới. Cảnh báo cụ thể đến trước 1 tuần và có thể sai: seed 70% cảnh báo thành sự kiện thật.
- **Tần suất seed.** Kỳ vọng 1–1,5 sự kiện/trận 26 tuần, 2–3 sự kiện/trận 52 tuần. Trận 12 tuần dùng kịch bản tùy chọn "Mùa mưa bão" với đúng một sự kiện trong tuần 5–10. Tutorial và 3 vòng đầu không có thiên tai. RNG thiên tai tách stream khỏi cầu và cyber.
- **Trần.** Một sự kiện không gây thiệt hại trực tiếp quá 10% tài sản thuần; không có hai sự kiện lớn trong 4 vòng liên tiếp trên cùng một doanh nghiệp; mọi doanh nghiệp trong khu chịu cùng sự kiện, NPC không được miễn.
- **Bảo hiểm tồn kho.** Hành động cơ bản trong ERP 0★: phí 0,3% giá trị tồn bình quân mỗi tuần, bồi thường 80% giá vốn hàng mất do ngập hoặc mất điện, tiền về sau 2 tuần. Không bảo hiểm doanh thu mất.
- **Không cộng trùng.** Doanh thu không phát sinh vì gián đoạn không được ghi thêm thành khoản lỗ thiên tai. Backup/DR giảm thời gian gián đoạn rồi mới tính thiệt hại, đúng một lần, cùng quy tắc với mục 7.4.

**Vì sao cách này vẫn làm DC/DR đáng mua.** Backup/DR giờ có ba nguồn giá trị: thẻ Khóa dữ liệu của đối thủ, sự cố trung tâm dữ liệu theo mùa, và sự cố dữ liệu thông thường. Doanh nghiệp càng dựa vào tự động hóa 2–3★ và web D2C thì thiệt hại khi app về chế độ thủ công càng lớn, nên nhu cầu DR tăng theo mức số hóa thay vì do hệ thống áp đặt. Build tinh gọn không công nghệ không cần DR nhưng vẫn phải lo bão bằng tồn kho và bảo hiểm. Tên hiển thị của family có thể đổi thành "Backup/DR (trung tâm dữ liệu dự phòng)"; mã family giữ nguyên.


## 9. UI/UX — cấu trúc cụ thể

**Hai hình tham chiếu cho UI/UX.** Đây là ảnh phác thảo tĩnh trên desktop. Số liệu hiển thị là ví dụ để kiểm tra người chơi có nhìn ra việc cần làm trong tuần. Trên điện thoại, nút Bản đồ mở toàn màn hình.

| Màn hình | Nội dung cần giữ khi làm bản bấm được | Ảnh tham chiếu |
|---|---|---|
| Chọn khu và ngành | Toàn cảnh An Phú, chạm từng khu để xem khách, tạp hóa và tiền thuê, chọn ngành rồi bấm Sẵn sàng. Chỉ khu được mở trong kịch bản mới chọn được | [Khởi nghiệp tại Khu Công Nghiệp](https://chatgpt.com/library?file_id=libfile_51f63945461c81919189a014255785fc&account_id=personal) |
| Điều hành trong tuần | DMS mở bằng cảnh báo cụ thể, ví dụ ba tạp hóa sắp hết mì ly. Chạm cảnh báo phải dẫn tới đúng cụm và hành động đang được phép. Giữ thời gian, ba chỉ số chính, minimap và nút Sẵn sàng trong tầm nhìn | [Điều hành mì ly tại An Phú](https://chatgpt.com/library?file_id=libfile_14b35d9f09108191822ba82bba7f6b29&account_id=personal) |

ERP Marketplace: 5 offer ngang, giá lần mua, nhãn Mới hoặc Nâng cấp, sao hiện tại → sao kế, vendor, effect/feature mới, stack trước → sau, phí tuần, slot, cash còn lại. Reroll, lock, focus, kho, equip/unequip, sell có nút nhanh. Active app luôn có shortcut `1/2/3`; shop shortcut `M` mở ERP drawer, không phải app thứ tư. Report hiển thị 3 KPI + 3 cảnh báo; không buộc người chơi mở nhiều màn hình. Feature cao có preview ngắn, policy preset và thao tác hàng loạt. Upgrade toast không che timer. Tutorial cho học shop/ghép sao/đổi vendor không giới hạn thời gian; 30s bắt đầu sau khi snapshot sẵn sàng. Mobile dùng 3 tab dưới cùng, shop drawer, không hover bắt buộc.

**Góc nhìn thành phố.** Trước trận, bản đồ 2D nhìn từ trên cao chiếm màn hình chính. Ở mức toàn thành phố, hiện tên và ranh giới từng khu. Khi chạm một khu, hiện cụm tạp hóa, vị trí kho xuất phát và thẻ đặc điểm thị trường để so ngành. Ví dụ khu công nghiệp nhiều khách mua theo ca có thể hợp mì ly và nước đóng chai. Chỉ hiện vị trí đối thủ đã công bố sau khi mọi bên chốt.

Trong tuần, DMS có minimap bên cạnh bảng điều hành trên desktop. Chạm minimap để mở bản đồ lớn, chọn ngành đang xem và chạm một cụm để xem kệ đang bán hàng mình, tình trạng hết hàng và tín hiệu cạnh tranh công khai của kỳ trước. Trên điện thoại dùng nút **Bản đồ** mở toàn màn hình, khi đóng quay đúng tab và giữ các lệnh nháp. Khi 7 ngày tự chạy, bản đồ có thể phát lại tuyến giao từ kho tới điểm bán. ERP hiển thị dòng tiền, tiền cọc và điểm hòa vốn. Luồng ra quyết định mẫu ở mục 4.9.

**UX acceptance target (chưa đo):** sau tutorial 10 phút, 80% người thử lần đầu hoàn thành ≥2 quyết định trong 30s; người đã chơi 3 trận đạt median 3–5 quyết định, timeout lệnh chưa hoàn thành <10%; không quá 3 app switch trong một vòng typical; p95 UI interaction phản hồi <150ms trên thiết bị test; không tính animation vào thời gian thao tác. Mobile có nút lớn và bảng thu gọn, không đòi hỏi kéo ngang để thao tác cốt lõi.


## 10. Kiến trúc kỹ thuật

### 10.1 Chọn modular monolith

Đề xuất TypeScript, React/Next.js (UI), Node server (API + engine thuần TS), PostgreSQL (save và ledger), ORM/query builder chọn ở S0, Vitest hoặc tương đương, Playwright E2E. Pin dependencies sau khi kiểm tra repo và môi trường. Không bắt buộc Redis, WebSocket, microservice, PixiJS hay LLM ở MVP. UI business dashboard 2D bằng component web là đủ. REST/polling nhẹ đủ cho PvE; PvP server coordination/WebSocket LATER.

```mermaid
flowchart TD
  UI[3 UI DMS ERP HRMS] --> API[Game API / Round Controller]
  API --> V[Action Validator & Budget Reservation]
  V --> E[Pure Simulation Engine]
  E --> M[Market + Supply + Workforce + Finance]
  E --> F[Effect Registry + Vendor Synergy]
  E --> R[Risk + NPC Policy + Seeded RNG]
  M --> P[Ledger / Snapshot / Reports]
  F --> P
  R --> P
  P --> DB[(PostgreSQL)]
  DB --> API
```

```
apps/web/                     # DMS ERP HRMS, timer, summary, tutorial
packages/contracts/          # schemas, API DTO, commands, IDs
packages/sim-core/           # pure function, no network/db/time
  market/ finance/ supply/ workforce/ npc/
  effects/ vendors/ tech/ shop/ entitlements/ risk/ round/ rng/
packages/content/            # scenario, product catalog, vendors, event configs
packages/ui/                 # tables, cards, alerts, formatters
packages/test-harness/       # headless matches, replay, property tests
server/                      # API, auth, repositories, transactional round runner
prisma-or-migrations/        # schema and migrations, choose tool in S0
docs/adr/ docs/reviews/      # decisions, agent review reports
```

Không để UI tự tính authoritative profit/buffs. Preview chỉ dùng shared pure functions hoặc server preview; không cấp oracle về hidden demand, risk roll, NPC draft. Engine nhận config version và seed, không dùng `Date.now()`/`Math.random()` trong resolve. Engine có numeric overflow guards, deterministic ordering và test. Mục tiêu có thể chạy headless hàng nghìn trận trước UI.

### 10.2 Data model đề xuất

| Entity | Key / fields quan trọng |
|---|---|
| Match | id, owner_id, scenario_id, map_id, map_version, config_version, seed, round_no, phase, phase_deadline, version, mode |
| Company | id, match_id, strategy/profile, cash, status, counters |
| CompanyState | match_id, company_id, round/day, snapshot fields hoặc normalized state |
| CityMap / Region / Outlet | map_id, map_version, region_id, outlet_id, tọa độ, tuyến và vùng phục vụ. Trận tham chiếu tập điểm đang hoạt động theo seed. Cùng một điểm có cùng mã ở UI, engine và báo cáo |
| Industry / ConsumerSKU | category_id, occasion_id, comparison_group, reference_price, pack_size, standard_unit, expiry, storage, volume_per_pack, source_year |
| LocalMarket / HouseholdCohort | region, catchment, cohort, group_count, category_envelopes, wallet_remaining, pantry_units, deferred_need_id, expiry |
| Range / ShelfOffer | outlet_id, category, sku, brand_owner, wholesale_terms, shelf_price, available_qty, slot_capacity, substitution_group |
| SectorTransition / RetailSite | old/new_category, locked_day, ready_day, cooldown, location, rent, capex, build_eta, owner, status |
| GTOrder / ChannelMovement / ConsumerSale | endpoint, lot, owner_from/to, economic_event_id, qty, shelf_value, supplier_revenue, receivable_due, demand_origin_id |
| Supplier/PO | supplier_id, sku_id, qty, cost, eta_day, status, company_id |
| InventoryLot | lot_id, owner_id, location, sku_id, qty, unit_cost, cost_remainder, expiry_day, storage_condition |
| OutletCluster | region, catchment_overlap, channel, permitted_storage, shelf_slots, fulfillment_capacity, partner_credit, customer_relationship |
| Workforce | company_id, role, headcount, skill, wage, effective_day |
| Vendor | vendor_id, display_name, tier config |
| SoftwareCatalog | product_id, family_id, vendor_id, tier, base_price, fee_by_star, feature/effect_by_star, prerequisite |
| TechnologyHolding | company_id + product_id unique, stars 1..3 (chỉ server ghi, bằng số lần mua hợp lệ), total_paid, fee_arrears |
| EquippedTechnology | company_id + family_id unique, product_id, status, active_from_round; FK holding, max slots |
| ShopState | company_id, round, refresh_index, lock, focus_product_id, pity_counter, rerolls_used |
| ShopOffer | shop_instance_id + slot unique, offer_id, product_id, kind NEW/UPGRADE, target_star, giá tính theo sao hiện tại lúc mua, status |
| OnlineChannel / OnlineOrder | company_id, kind MARKETPLACE/D2C, status, open_round; order: cohort, basket, shipping_fee, platform_fee, settlement_due, return_flag |
| DisruptionAction | match_id, round, attacker_id, target_id, card, cost, success, traced, fine, refund; chỉ tham chiếu company_id trong trận |
| HazardSeason / DisasterEvent | match_id, window, region, type, warning_round, start/end day, impact; InsurancePolicy: company_id, coverage, premium, claim_due |
| ITCapacity | company_id, level, slots, upgrade_round |
| Policy | company_id, type, threshold, budget, enabled, revision |
| ActionDraft/Command | match_id, round_no, actor, type, payload, idempotency_key, status, expected_version |
| Event | match_id, round/day, type, scope, params, visibility |
| CyberIncident | company_id, threat_type, exposure, start/end, impact, resolution, source game event |
| LedgerEntry/Line | immutable transaction id, account, debit/credit, cause |
| RoundResult | match_id + round_no unique, state_hash, report, metrics, command_hash |

Save snapshot có schema version, immutable config snapshot hoặc exact config hash + retained version, RNG stream keys. Không silently migrate match đang chơi sang balance mới. Ledger append-only, UI không sửa lịch sử. Retention cho report và compact snapshots khi cần.

### 10.3 API tối thiểu

| Endpoint | Ý nghĩa |
|---|---|
| `POST /matches` | Tạo trận ở SETUP, trả bản đồ và chỉ số khu công khai trước khi chọn ngành. NPC chuẩn bị độc lập trên cùng snapshot |
| `POST /matches/:id/start` | Chốt cặp region_id/category_id hợp lệ đã chọn. Công bố các lựa chọn đồng thời, bắt đầu PREPARE tuần 1 đúng một lần; reconnect trước đó trả về cùng bản đồ |
| `GET /matches/:id/state` | State hợp lệ theo owner, phase, timer server, visibility |
| `PUT /matches/:id/rounds/:n/draft` | Upsert atomic draft, idempotency/expected version |
| `POST /matches/:id/rounds/:n/ready` | Khóa sớm ở PvE, không cho chỉnh sau lock |
| `POST /matches/:id/rounds/:n/resolve` | Internal/authorized runner; không cho client chạy state tùy ý |
| `GET /matches/:id/rounds/:n/report` | Kết quả immutable |
| `POST /matches/:id/pause` | Chỉ mode được phép; server giữ thời gian còn lại |
| `GET /catalog?matchId=...` | Vendor products/prereq/effects config, không lộ secret seed |

Mọi write validate ownership, phase, round, schema, idempotency, budget, prerequisites. Duplicate ready/resolve trả kết quả cũ. Lock match row/version, unique round result và ledger transaction keys. Transaction commit toàn round hoặc không commit; retry deterministic. Không dùng timer frontend làm nguồn sự thật. Khi reconnect, read authoritative state; PvE pause/timeout theo mode. Server có deadline worker hoặc lazy resolve khi vào lại nhưng offline progress không tự chạy nhiều vòng; chỉ có thể finalize vòng đã lock. PvE khi rời trang: vòng PREPARE đang chạy vẫn hết giờ và được finalize đúng một lần; dừng ở REPORT, không tự chạy tuần mới. Pause chủ động (chế độ cho phép) lưu thời gian còn lại server-side. Draft shop đã xác nhận không mất khi đóng tab.

### 10.4 Command and effect contract (minh họa)

```ts
type Command =
  | { type: 'SET_PRICE'; skuId: string; priceVnd: number }
  | { type: 'SET_GT_DELIVERY_LIMIT'; clusterId: string; skuId: string; maxPacksPerDay: number }
  | { type: 'PLACE_PO'; supplierId: string; skuId: string; qty: number }
  | { type: 'SET_REPLENISHMENT'; skuId: string; minQty: number; targetQty: number; maxSpendVnd: number }
  | { type: 'EXPAND_OUTLETS'; regionId: string; budgetVnd: number }
  | { type: 'START_SECTOR_TRANSITION'; categoryId: string }
  | { type: 'OPEN_RETAIL_SITE'; siteId: string; maxWeeklyRentVnd: number }
  | { type: 'CLOSE_RETAIL_SITE'; siteId: string }
  | { type: 'SET_CHANNEL_MIX'; skuId: string; gtBps: number }
  | { type: 'PILOT_SKU'; skuId: string; outletId: string; budgetVnd: number }
  | { type: 'SET_PROMOTION'; skuId: string; budgetVnd: number }
  | { type: 'HIRE'; role: string; count: number }
  | { type: 'LAYOFF'; role: string; count: number }
  | { type: 'SET_WAGE'; role: string; weeklyVnd: number }
  | { type: 'BUY_OFFER'; offerId: string; equipIfPossible: boolean }
  | { type: 'BUY_FIRST_ACTIVE'; productId: string }
  | { type: 'REROLL_SHOP' }
  | { type: 'LOCK_SHOP'; locked: boolean }
  | { type: 'SET_FOCUS'; productId: string | null }
  | { type: 'EQUIP'; productId: string }
  | { type: 'UNEQUIP'; familyId: string }
  | { type: 'SELL_HOLDING'; productId: string }
  | { type: 'UPGRADE_IT_CAPACITY' }
  | { type: 'OPEN_ONLINE_CHANNEL'; kind: 'MARKETPLACE' | 'D2C' }
  | { type: 'CLOSE_ONLINE_CHANNEL'; kind: 'MARKETPLACE' | 'D2C' }
  | { type: 'SET_ONLINE_PRICE'; skuId: string; kind: 'MARKETPLACE' | 'D2C'; priceVnd: number }
  | { type: 'PLAY_DISRUPTION'; card: 'CHANNEL_JAM' | 'WEB_BREAK' | 'MALWARE' | 'DATA_LOCK'; targetCompanyId: string }
  | { type: 'SET_INSURANCE'; coverage: 'INVENTORY'; enabled: boolean }
  | { type: 'SET_POLICY'; featureId: string; policy: unknown }; // runtime discriminated schema, never arbitrary executable code

type Effect = {
  metric: string; sourceId: string; scope: string;
  operation: 'MULTIPLY_BPS' | 'ADD_BPS' | 'UNLOCK_FEATURE';
  value: number | string; priority: number;
  activeFromDay: number; activeUntilDay?: number;
};

function resolveWeek(state: MatchState, commands: ValidatedCommand[],
                     config: FrozenConfig, seed: Seed): RoundResult;
```

SET_GT_DELIVERY_LIMIT (dms.basic) đặt trần số gói có thể giao mỗi ngày cho một cụm GT đối tác và SKU. Mặc định dùng lượng đại lý đặt. Máy chủ kiểm số nguyên không âm và phạm vi đối tác. Mức thực giao còn phụ thuộc đơn chưa giao, hợp đồng đã cam kết, tồn, hạn tín dụng và sức chở. Mở rộng sang địa bàn khác vẫn cần dms.region_expand. Lệnh EXPAND_OUTLETS chỉ ký thêm điểm GT. OPEN_RETAIL_SITE kiểm đồng thời dms.region_price, erp.asset_buy và TMS đang trang bị ≥2★ sau các thao tác shop hợp lệ, cộng đủ ngân sách, mặt bằng và vận hành. CLOSE_RETAIL_SITE luôn cho phép quyết toán nghĩa vụ. SET_CHANNEL_MIX là lựa chọn cơ bản khi có cả hai kênh, tổng trọng số = 10.000 bps. PILOT_SKU cần dms.promotion và điểm đủ điều kiện. START_SECTOR_TRANSITION kiểm ngành đích, dự án, thời gian chờ và ngân sách. Trận dùng config cũ tiếp tục replay theo phiên bản gốc. Mỗi feature ở mục 3 cần command/payload typed cụ thể, không dùng SET_POLICY để vượt quyền. Shop RNG server-side, persist draft, idempotency per command. `stars` bằng số lần mua hợp lệ của SKU, tối đa 3, chỉ server ghi; BUY_OFFER trên SKU đã sở hữu là nâng cấp và giá = (sao hiện tại + 1) × giá gốc. Validate ownership/offer/version/slot/sao/vòng mở 3★/cost trước mua. OPEN_ONLINE_CHANNEL kiểu D2C kiểm DMS ≥1★ và CRM ≥1★ đang trang bị. PLAY_DISRUPTION chỉ nhận enum thẻ và `company_id` cùng trận, kiểm vòng ≥8, cooldown, khiên, điều kiện mục tiêu và hạn mức tiền; không nhận bất kỳ địa chỉ hay tham số tự do nào. Tập feature và effect được derive từ trạng thái equipped cuối cùng. DTO runtime schema bắt buộc, không tin kiểu TS phía client. Monetary number chỉ dùng trong safe integer range hoặc bigint ở persistence với serializer riêng; vượt giới hạn reject. Effect metric registry quy định unit, aggregation, allowed scope, cap. Vendor synergy tạo effect cùng registry, không sửa market formula ngoài contract.

### 10.5 Bảo mật ứng dụng thật

Auth, authorization theo match owner, validate server-side, rate limit, CSRF nếu cookie auth, output escaping, secrets server-side, DB least privilege, dependency review, log không chứa secrets, backup DB, không có lệnh arbitrary code/URL từ game payload. Lệnh thẻ đối kháng chỉ nhận game entity id và action enum, ở PvE lẫn PvP sau này. Không tạo tool thực hiện network request theo event. Tách security game mechanics với bảo mật hạ tầng thật. Test IDOR, replay, cross-match read/write, client spoof buff, double spend, concurrent resolve. Không lưu thông tin cá nhân không cần thiết.


## 11. Balance và QA

### 11.1 Invariants bắt buộc

- Theo ID và suất chuẩn của nhu cầu gốc: phát sinh + đến hạn + mua sớm đã ghi nợ nhu cầu tương lai = hoàn tất (kể cả địa phương) + hoãn chuyển sang kỳ sau + bỏ. Chuyển ngành/kênh của một lượt chỉ phân loại lại đầu ra. Gói bán ≤ tồn quầy, chi tiền ≤ ví, mỗi sell-out chỉ ghi một lần. Kiểm bảo toàn riêng lượng suất và tiền.
- Mỗi journal debit = credit; cash không bị trừ hai lần; không bán tài sản hai lần; fee active tính đúng; company không nhận tài nguyên từ debug.
- Cùng snapshot + commands + seed + config -> cùng hash. RNG tách stream theo market, NPC, cyber, tie-break; thêm một cosmetic không đổi kinh tế.
- Stack distinct families, active license only; tier highest-only; caps ở registry; không stack duplicate hoặc đổi vendor instant để farm.
- WMS/TMS/Camera scope đúng; không tiết kiệm khi base eligible = 0; TMS không giảm phí kho; WAF không bảo vệ malware; Backup không làm prevention; no exposure => no cyber incident type đó.
- Lock đúng giờ, pause mode, no duplicate round; reconnect không trả lại vốn/giờ; UI chỉ render allowed data. Không có malicious network behavior trong mô phỏng.

### 11.2 Test matrix

| ID | Tình huống | Kết quả kỳ vọng |
|---|---|---|
| E01 | 2 công ty cùng demand 100, mỗi công ty chỉ còn 30 hàng | tối đa 60 fulfilled, phần còn lại unmet/outside |
| E02 | Giá giảm dưới cost hợp lệ | doanh thu có thể tăng, gross margin âm, cash chịu hậu quả |
| E03 | PO lead time 3 ngày, ngày 1 không có stock | không bán hàng PO trước khi nhận |
| E04 | WMS giảm 15% process loss 100 units | còn 85 trước rounding; theft bucket không đổi |
| E05 | TMS 1 sao eligible 30M, fixed 10M | eligible 27,6M + fixed 10M; fee ghi riêng |
| E06 | Camera AI theft loss = 0 | direct saving = 0 |
| E07 | Viettel có 5 active distinct family + 2 SKU Viettel nằm trong kho | tier 5, không tier 7 |
| E08 | Gỡ license active làm stack 5 → 4 | tier 3 sau effective cancellation |
| E09 | Tháo hoặc đổi vendor cuối draft | không đếm cả hai vendor, đúng đầu tuần |
| E10 | WAF trên malware event | không giảm risk malware |
| E11 | Backup trên data incident | giảm recovery, không đổi prevention |
| E12 | Player no commands | policy cũ, 7 ngày resolve hợp lệ |
| E13 | 2 command mua software cùng budget không đủ | không double spend; reject theo thứ tự documented |
| E14 | Concurrent resolve 2 request | 1 result, ledger duy nhất |
| E15 | Pause, reload, reconnect sát deadline | đúng phase, không cộng thời gian hoặc duplicate |
| E16 | NPC cùng seed, đổi thứ tự array | same economic outcome theo sort stable |
| E17 | Cyber hazard zero/no exposure | không phát sinh loại đó |
| E18 | Save version cũ sau cân bằng catalog | resume cùng frozen config |
| E19 | Không có DMS upgrade/ERP/HRMS | vẫn nhập hàng, chỉnh giá, thuê người cơ bản |
| E20 | Thẻ đối kháng nhắm mục tiêu lặp, ngoài trận hoặc trước vòng 8 | cooldown/cap/authorization từ chối, không network effect |

| ID | Tình huống | Kết quả kỳ vọng |
|---|---|---|
| V01 | Eight vendor configs, every enabled tier | enough usable distinct families per scenario and milestone |
| V02 | Bkav 5 with duplicate EDR licenses or missing web exposure | no duplicate/irrelevant stack; tier recomputed |
| V03 | FPT without Forecast; MISA cash-only; VNG no marketing | conditional effects inactive, truthful UI |
| V04 | Viettel + CMC + MISA, overlapping fees | expense bucket disjoint, multiplicative same-scope cap |
| V05 | Vin discount with purchase/undo/asset resale | no negative cash cost or refund arbitrage |
| V06 | Bkav residual loss + recovery duration | no double count, correct counter, mitigation cap |

**Bộ nghiệm thu thị trường**

| ID | Đầu vào | Điều kiện đạt |
|---|---|---|
| M00 | Tất cả chọn cùng khu và cùng ngành sau khi xem bản đồ; reconnect trước/sau Sẵn sàng | Một tập hộ/kệ chung, tồn và tiền riêng, lựa chọn đối thủ ẩn tới lúc công bố; chỉ tạo tài sản và bắt đầu tuần 1 một lần |
| M01 | 8 bên cùng ngành/cùng cụm; ngành khác không có NPC xếp hạng | Một quỹ cầu theo cụm, ngành bỏ trống vẫn có hàng địa phương; đảo thứ tự công ty không đổi kết quả |
| M02 | Bán 100 gói cho GT, GT bán 60; điều nội bộ 40 gói, quầy riêng bán 25 | DN ghi 100 × giá sỉ + 25 × giá lẻ; DMS đếm 85 gói sell-out. GT còn 40, cửa hàng còn 15; tiền về đúng kỳ |
| M03 | Một lượt không đủ tiền, hết hàng, hoặc có sản phẩm thay thế khác ngành | Một kết quả cuối cho mỗi ID; thay thế, bỏ hoặc hoãn đúng hạn; không chi âm, không sinh ngân sách ở ngành đích |
| M04 | Khuyến mãi hàng trữ được; hết tuần, replay; so ngành hàng tươi | Mua trước được trừ đúng kỳ, không nhân đôi nhu cầu; hàng đã hết hạn không bán được; đối chiếu tồn hộ và nguồn |
| M05 | Pivot gần/xa; công nợ và lô lạnh cũ, auto-PO bật, hủy draft, reconnect, thử gửi lại | Cam kết cũ còn hiệu lực, một lần thu phí, không tự mua thêm ngành cũ; ETA/cooldown đúng và không reset uy tín để thưởng lại |
| M06 | Thiếu một gate 2★, trùng mặt bằng, hạ sao sau khi đã ký | Từ chối mở mới nếu thiếu; một bên thắng mặt bằng; trả phần vốn chưa dùng; cửa hàng cũ và công trình đã ký tiếp tục chịu phí |
| M07 | Mở 2 điểm cạnh nhau và mở ở 2 cụm tách biệt, giữ nguyên hộ, ví và giá | Điểm trùng địa bàn phải chia cùng lượt khách; báo doanh số chuyển kênh; tổng chi không vượt ngân sách chung |
| M08 | Sức chở đủ 100 gói, hai kênh đều đòi 90; hàng GT đã giao bị đem điều nội bộ | Tổng giao ≤100; preset tuân hợp đồng đã cam kết; reject điều hàng đã thuộc GT |
| M09 | Thêm bản sao cùng một SKU hoặc cùng điểm bán gộp; đổi giá sỉ nhưng đại lý giữ giá kệ | Bản sao không đổi tổng sức hút/độ phủ; khách cuối không phản ứng với giá kệ chưa đổi |
| M10 | GT, chuỗi và hybrid trên cùng seed, cùng vốn, ở địa bàn dày/thưa | Báo lãi ròng, cash, số tuần tới gate 2★, số tuần còn để hoàn vốn và xác suất phá sản theo từng build; có seed mà mỗi lựa chọn tạo giá trị |
| M11 | Doanh nghiệp quay sang độc chiếm một ngành ngách, giao sỉ nhưng kệ không bán | Tính rank ở cùng mẫu số sell-out toàn bản đồ, gồm nguồn địa phương; stock-in không làm tăng thành phần thị phần |
| M12 | Khởi đầu từng ngành, gồm C06/C14; không mua công nghệ | Mỗi ngành có ít nhất một nhà cung cấp, một tuyến/điểm GT và đủ điều kiện lưu kho giao hàng thuê được, có cơ hội bán trước khi hết vốn |

### 11.3 Mô phỏng toàn trận (chưa chạy)

- S1: 1.000 trận ngắn qua nhiều seed để kiểm invariant; benchmark runtime.
- S2/S3: 10.000 trận so chiến lược (lean/no-tech, rush vendor, aggressive growth, defensive, balanced, low price). Dùng paired seeds và cùng initial resources.
- S4/beta: mục tiêu 100.000 trận nếu tài nguyên cho phép; ghi seed, version, phân phối win-rate, insolvency, equity, share, software purchase, tier activation, security frequency/loss, early/mid/late ROI. Không tuyên bố đã chạy nếu chưa có log.
- So một policy với và không tech, không coi kết quả giữa hai chiến lược khác nhau là ROI causal. Dùng ablation test vendor buff off, tech effect off, cyber off; báo sensitivity.
- Với rare p=0,15%/week, 1.000 trận × 52 tuần ~78 sự cố kỳ vọng ở exposure chuẩn (trước modifiers), quá ít để kết luận chi tiết mỗi threat; test forced seeds và Monte Carlo đủ lớn kèm confidence interval. Không làm rare event thường xuyên chỉ vì thiếu mẫu.

Gate giả thuyết: zero invariant violations; không một vendor/strategy có win-rate vượt trội ổn định khi dùng nhiều seed/đối thủ tương đương (đánh giá theo matchup/scenario và khoảng tin cậy, không dùng một ngưỡng win-rate chung cho các build bất đối xứng); ít nhất 3 build có hiệu quả trong kịch bản khác nhau; không có softlock khi bỏ qua ATTT ở PvE. Giá phần mềm phải có cả trường hợp ROI dương và âm. Báo tỷ lệ phá sản người mới qua playtest, thời gian ra quyết định, unused alerts, tỷ lệ mua nhầm, số vòng abandon. Không cân bằng chỉ bằng NPC bot, vì human có khả năng đọc dashboard khác bot.


### 11.4 Test bắt buộc cho shop, sao và quyền

| ID | Given / When | Then |
|---|---|---|
| S01 | Có WMS Viettel 1★, mua offer cùng SKU | offer hiện Nâng cấp lên 2★, giá 40M; sau mua 2 sao, 1 stack, effect 35% process loss, total_paid 60M |
| S02 | SKU 2★ mua lần ba; thử mua lần bốn; thử trước vòng mở 3★ | 3 sao, 1 slot, fee 3 sao, giá 3 × gốc; SKU 3★ không còn trong tập rút, lệnh mua thêm bị từ chối; trước vòng mở không có offer 3★ |
| S03 | WMS Viettel 2★ + mua WMS VNPT | không nâng chéo vendor; VNPT là bản 1★ riêng; một SKU active, stack không trùng |
| S04 | DMS 2 sao | tất cả feature 0/1/2 có, 3 bị khóa server-side |
| S05 | DMS 3 → 1 bằng đổi vendor | giữ data/hợp đồng; suspend override/policy cao; fallback giá hợp lệ |
| S06 | ERP 3 sao tháo khi còn nợ/PO | nợ/PO tiếp tục, free thanh toán; auto PO ngừng |
| S07 | HRMS 3 sao không đặt policy mới | không có tuyển/điều chuyển tự động ngoài cấu hình hợp lệ |
| S08 | Passive 3 sao | không mở giao diện mới; effect cấp cao thay thế cấp thấp, cap đúng |
| S09 | Mua offer đã sold hoặc retry cùng key; hai offer cùng SKU trong một shop | không trừ cash lần 2; không nâng sao lần 2; offer thứ hai được định giá lại theo bậc kế tiếp |
| S10 | Reroll, reload, undo mua, save/load | danh sách và RNG counter không reset; phí reroll không hoàn |
| S11 | Lock shop có slot đã mua | offer chưa mua giữ ID, slot sold refill; lock hết sau 1 vòng |
| S12 | focus đủ 3 lần miss | slot 5 shop mới kế tiếp trúng SKU đủ điều kiện; reset khi đổi focus |
| S13 | Kho đầy, swap không có chỗ | atomic reject; cash/sao/slot không đổi |
| S14 | Mua, ghép, bán, mua lại lặp | thanh lý 40% không sinh tiền; direct buy first chỉ một lần/family |
| S15 | Slot capacity đạt max | equip vượt giới hạn reject, Cloud không tạo slot vòng lặp |
| S16 | Mua nâng sao rồi dùng feature trong draft, sau đó tháo app | quyền được kiểm lại; lệnh vượt quyền loại rõ; không ảnh hưởng giao dịch cam kết cũ |
| S17 | Anti-DDoS 3 sao và Bkav 5, Camera AI 3 sao | cap impact 97%, theft 85%; không âm |
| S18 | NPC và player cùng catalog và luật shop | không có bản cấp miễn phí ngoài starter; deterministic replay |
| S19 | 52 tuần, build 3 sao với focus và không focus | báo median/p90 thời điểm đạt sao, reroll cost, tỷ lệ bỏ cuộc; không gọi balance pass khi chưa chạy |
| S20 | Thu phí fail, suspend, trả arrears | không tính stack khi suspended; không ghi nợ hai lần; free UI vẫn dùng được |

| ID | Given / When | Then |
|---|---|---|
| A01 | PLAY_DISRUPTION trước vòng 8, sai điều kiện mục tiêu, trong cooldown hoặc vượt 10% tiền mặt | từ chối trước Ready với mã lỗi rõ; không trừ tiền |
| A02 | Hai bên cùng nhắm một mục tiêu trong một vòng | một sự cố tối đa; lệnh thừa hoàn tiền; thứ tự theo seed, đảo thứ tự công ty không đổi kết quả |
| A03 | Thẻ Cài mã độc lên mục tiêu có WAF 3★, không EDR | WAF không giảm xác suất; có EDR thì giảm đúng hệ số theo sao |
| A04 | Sự cố thành công lên mục tiêu sắp cạn tiền | trần 25% sản lượng phần bị ảnh hưởng; tiền mặt không xuống dưới nghĩa vụ bắt buộc; không phá sản trong vòng đó vì thẻ |
| A05 | 2.000 trận 1 bot + 3 NPC và 1 bot + 7 NPC | tỷ lệ thẻ rơi vào ghế người chơi nằm trong khoảng tin cậy của kỳ vọng theo hạng và chồng lấn; không dồn mục tiêu vào người |
| A06 | Mục tiêu có SOC/SIEM 2★, bên tấn công bị truy vết | phạt 3 × giá thẻ vào quỹ hệ thống, không vào tiền mục tiêu; giảm tin cậy đại lý 2 tuần; bản tin nêu tên |
| O01 | Cùng một hộ thấy hàng ở tạp hóa, cửa hàng riêng và online | một lượt mua hoàn tất một lần; sell-out đếm một lần; tổng chi không vượt ví |
| O02 | Mở D2C khi thiếu CRM hoặc DMS 0★; tháo CRM sau khi đã mở | từ chối mở mới; kênh đã mở tiếp tục chạy và chịu phí, mất hiệu ứng giữ khách |
| O03 | Đơn online một gói nhỏ; hàng mát; dịp mua dùng ngay | cước làm đơn lỗ và hiện cảnh báo; C06/C14/C15 không lên kênh; độ phủ dịp dùng ngay bằng 0 |
| O04 | Kho đủ nhặt 100 đơn/ngày, GT và online cùng cần 90 | tổng xuất không vượt công suất; chia theo preset kênh; hàng hoàn về kho đúng lô |
| O05 | Sàn đối soát sau 7 ngày; COD bị từ chối | doanh thu ghi khi giao thành công; tiền về đúng kỳ; đơn từ chối không ghi doanh thu, có phí hoàn |
| N01 | Cảnh báo bão ở Khu Công Nghiệp, hai doanh nghiệp cùng khu | cùng chịu giảm sức chở; NPC không được miễn; replay cho cùng kết quả |
| N02 | Ngập kho có và không có bảo hiểm | mất tối đa 15% giá trị tồn; bồi thường 80% giá vốn sau 2 tuần; không bồi thường doanh thu |
| N03 | Sự cố trung tâm dữ liệu với Backup/DR 0/1/2/3★ và với build không app vendor | thời gian thủ công giảm đúng hệ số; build không app vendor không bị ảnh hưởng; không ghi trùng doanh thu mất |
| N04 | Trận 26 và 52 tuần trên 2.000 seed | số sự kiện trung bình trong khoảng seed; không có hai sự kiện lớn trong 4 vòng trên cùng doanh nghiệp; không sự kiện ở 3 vòng đầu |

S3 bắt buộc test 1.000 shop sequences riêng (phân phối tier, vendor, focus, lock) và 10.000 headless trận paired seeds khi engine hoàn thiện. Mục tiêu giả thuyết: người chơi tập trung một SKU tier 1–2 có cơ hội đạt 3 sao trước endgame mà không phải hy sinh toàn bộ vốn kinh doanh; không ép mọi trận đều có 3 sao. Báo xác suất đạt sao, cost và win-rate theo percentile; điều chỉnh focus/giá, không tự buff mạnh không có test. So ba chiến lược (vertical, horizontal, hybrid) + lean. Test active app 3 sao qua user playtest: nhiều quyền nhưng không bắt nhiều thao tác hơn.


## 12. Roadmap và backlog triển khai

Các mốc dưới đây là thứ tự phụ thuộc. Lịch nén 5 ngày cho đội agent mở rộng nằm ở mục 12.4. Mốc ghép tối thiểu ở mục 12.3 nối một tuần chạy trên web trước khi hoàn thiện vòng lặp 12 tuần. Kho mã nguồn và môi trường triển khai sẽ được ghi ở S0.

| Milestone | Deliverable | Gate |
|---|---|---|
| S0 Design freeze | Review, ADR, seed SKU hàng hóa, supplier, demand, wages, opening inventory; contract state/command/effects/shop/entitlements; wireframe | P0 xử lý, schema validate, economics seed có thể chạy |
| S1 Headless Economy | 7 ngày resolve, market/supply/finance/workforce, 3 NPC; 12 vòng CLI | phân bổ ví/cầu, sell-in/sell-out, FEFO, pivot; kiểm invariant toàn trận và replay với 1.000 seed |
| S2 First Playable | 3 app cơ bản, chọn 1/4 ngành, mở GT, thử pivot, timer, report, tutorial, save/reload | chơi đủ 12 vòng, không cần mua phần mềm để sống, test thao tác 30s |
| S3 Tech Auto Battler | 5 family DMS/ERP/HRMS/WMS/TMS; 1–3 sao passive; active feature theo milestone; shop, focus, equip, capacity; Viettel 3/VNPT 2/MISA 2 | shop/merge, fixture mở một điểm riêng bằng gate 2★, test S01–S16 và M02/M06/M08; 12 vòng playable |
| S4 Full Tech & Risk | hoàn thiện feature sao 3 trong thương mại; vận hành ba kênh (GT, chuỗi riêng, online), thử SKU, báo cáo địa bàn; 20 family, 8 vendor; DWH/BI/Forecast; thẻ đối kháng từ tuần 8, thiên tai và bảo hiểm | full catalog, reachability, scope effect, forced incident, test A01–A06, O01–O05, N01–N04, balance report |
| S5 Single-player Beta | 26/52 tuần, 1+7 NPC, đủ 20 ngành trên cùng bản đồ, chuyển ngành, GT/chuỗi/hybrid, UX, save, auth, deploy | playtest, QA bảo mật, 10k–100k headless theo tài nguyên, zero invariant violation, release checklist |
| S6 Future PvP | lobby, đồng bộ thời gian, người thật cạnh tranh và dùng thẻ đối kháng với nhau; nghiên cứu shared pool; gói ngành C21 | spec riêng, anti-grief, fairness; không thay đổi save PvE |

### 12.1 Backlog chia cho agent

| Ticket | Owner | Dependency | Acceptance |
|---|---|---|---|
| ARCH-01 | Architect | S0 | schemas, ADR, type contracts, config validators |
| CONTENT-01 | Economy/Retail | ARCH-01 | seed supplier/SKU/region/cost, catalog and version |
| ECON-01 | Economy | ARCH-01 | market allocation, price/coverage, capped fulfillment |
| ECON-02 | Finance | ARCH-01 | journal, FIFO/FEFO và quyền sở hữu theo kênh, cash, receivable, loans |
| NPC-01 | Game AI | ECON-01/02 | common validator, 3 profiles; expand to 7 |
| MARKET-02 | Economy/AI | ECON-01/02 | cohort, ví, nguồn địa phương, thay thế, pantry và cạnh tranh cùng ngành |
| CHANNEL-01 | Economy/Backend | MARKET-02/ACTIVE-01 | GT tự đặt, giá tại quầy, cửa hàng/ETA, hai sổ sell-in/sell-out, M02/M06–M09 |
| SECTOR-01 | Content/UX | MARKET-02 | 20 thẻ ngành, lô cũ, pivot trong trận, UI vùng, M01/M05/M12 |
| ROUND-01 | Backend | ARCH-01 | timer, draft, idempotency, transaction, save |
| UX-01 | UX | S0 | 3-tab prototype, shop drawer, 30s decision test |
| UI-01 | Frontend | UX-01/ROUND-01 | 3 app free + report/timer, no fake actions |
| TECH-01 | Systems | ECON-02 | effect registry, cap, passive star effects |
| SHOP-01 | Systems | ARCH-01/TECH-01 | seeded offers, lock, reroll, focus, nâng sao theo lần mua, slot/fee, sell |
| ACTIVE-01 | Systems/Frontend | SHOP-01 | 3 app feature registry, commands, downgrade, policy persistence |
| VENDOR-01 | Systems | SHOP-01/TECH-01 | 8 vendors, distinct stack, reachability |
| DATA-01 | Economy/UI | TECH-01 | DWH/BI/Forecast embedded; no hidden oracle |
| SEC-GAME-01 | Systems/QA | TECH-01 | virtual risk, counter, forced seed tests |
| DISRUPT-01 | Systems/AI | SEC-GAME-01/NPC-01 | thẻ đối kháng, dải phòng thủ, truy vết, NPC dùng thẻ; A01–A06 |
| ONLINE-01 | Economy/Backend/UI | MARKET-02/CHANNEL-01 | quầy ảo, sàn và D2C, đơn/cước/hoàn/đối soát; O01–O05 |
| HAZARD-01 | Systems/Content | ECON-02/TECH-01 | lịch mùa, cảnh báo, bốn loại sự kiện, bảo hiểm; N01–N04 |
| QA-01 | QA | All | invariant/property tests, integration, replay, E2E |
| BAL-01 | Economy/Game | S3–S5 | shop and economics benchmark, paired-seed, human playtest |
| OPS-01 | Backend/QA | S5 | auth, deployment, monitoring, database backup |

### 12.2 Phân công đội hình: một lead và mười agent trưởng nhóm

Mỗi agent trưởng nhóm sở hữu một vùng mã, tự chia việc cho subagent và chịu trách nhiệm về test của vùng đó. Subagent làm việc theo đợt ngắn, mỗi đợt một ticket hoặc một họ test, rồi trả kết quả cho trưởng nhóm gộp thành một PR.

| Nhóm | Quyền sở hữu | Subagent dùng vào việc gì |
|---|---|---|
| Lead (người) | Quyết định luật chơi thay PO khi cần, duyệt hợp đồng dữ liệu, mở/đóng gate mỗi ngày | — |
| A0 Điều phối và tích hợp | Hàng đợi merge, CI, `PROGRESS.md`, bản build mỗi tối | Gỡ xung đột, tìm commit gây hồi quy, chạy replay |
| A1 Hợp đồng và server | `packages/contracts`, `server`, lưu trận, khóa vòng, đăng nhập cơ bản | Mỗi nhóm lệnh một subagent viết schema và validator |
| A2 Engine thị trường | `sim-core/market`, ba kênh GT/chuỗi/online | Mỗi cơ chế (logit, hết hàng, dự trữ, đại lý đặt hàng, quầy ảo) một subagent kèm property test |
| A3 Engine tài chính và vận hành | `sim-core/finance`, `supply`, `workforce`, `round`, `rng` | Sổ kép, FIFO/FEFO, công nợ, chuyển ngành |
| A4 Engine công nghệ và rủi ro | `sim-core/tech`, `shop`, `entitlements`, `vendors`, `risk` | Shop và sao, effect registry, synergy, thẻ đối kháng, thiên tai |
| A5 Nội dung và kinh tế | `packages/content`, `docs/seed-rationale.md` | Một subagent cho mỗi ngành (20 + C21), mỗi khu, mỗi vendor |
| A6 Giao diện | `apps/web`, `packages/ui` | Một subagent cho mỗi màn hình: bản đồ, DMS, ERP, HRMS, shop, báo cáo, tutorial |
| A7 NPC và bot | `sim-core/npc`, bot chiến lược cho cân bằng | Bảy profile, bốn bot thuần chiến lược |
| A8 QA và bộ test | `packages/test-harness`, E2E | Một subagent cho mỗi họ test E, V, M, S, A, O, N |
| A9 Phòng cân bằng | `test-harness/balance`, `docs/balance` | Một subagent cho mỗi thí nghiệm B-1…B-10 |
| A10 Review độc lập | `docs/reviews`, test tái hiện lỗi | Đọc diff theo vai ở mục 13.1, không sửa mã nguồn |

Tên owner trong backlog mục 12.1 biểu thị chuyên môn của ticket; bảng trên cho biết nhóm nào nhận. Mỗi thay đổi liên quan nhiều nhóm đi qua hợp đồng chung do A1 giữ và lead duyệt.

**Thêm agent giúp được gì.** Subagent tăng tốc các việc rộng và độc lập: 21 thẻ ngành, 76 SKU, từng màn hình, từng họ test, từng thí nghiệm. Chúng không rút ngắn chuỗi nối tiếp hợp đồng → lõi engine → ghép → cân bằng, và không thay được người chơi thật. Vì vậy lịch 12.4 dành nửa ngày đầu cho hợp đồng, và coi gate mỗi tối là thứ quyết định ngày hôm sau làm gì.

**Ví dụ giao nhau trên bản đồ.** A5 khai báo cụm tạp hóa sát cổng nhà máy với các mã điểm cố định. A6 dùng đúng mã đó để vẽ và chọn điểm. A2 ghi lượng giao, lượng bán và cảnh báo theo cùng mã. Khi DMS báo ba tạp hóa thiếu mì ly, người chơi bấm vào sẽ thấy đúng ba điểm đã phát sinh cảnh báo.

### 12.3 Nghiệm thu lần ghép đầu tiên — một tuần thật

1. **Xem và chọn.** Một seed cố định mở bản đồ An Phú. Người chơi xem hai khu, chọn Khu Công Nghiệp và ngành mì ăn liền. Cho một NPC chọn trùng để kiểm tra hai bên dùng chung tập khách và kệ.
2. **Ra quyết định.** Trong tình huống kiểm thử, kho có mì ly và cụm tạp hóa đã có đơn chờ. Người chơi mở cảnh báo, chỉnh giới hạn giao, xem dự thảo rồi bấm Sẵn sàng. Ghi lại mã cụm, SKU và số lượng yêu cầu.
3. **Chạy bảy ngày.** Server khóa kế hoạch đúng một lần. Engine xử lý hàng tới, giao cho đại lý, lựa chọn của khách và công nợ. Báo cáo trả về lượng giao, lượng bán tại quầy, hàng còn ở từng nơi, doanh thu, tiền đã thu và thị phần.
4. **Đối chiếu.** Cùng một trạng thái đầu tuần, chạy hai lần với giới hạn giao khác nhau. Ở tình huống đã chuẩn bị đủ xe và có đơn chờ, lượng giao thay đổi đúng mức hợp lệ. Thị phần chỉ thay đổi theo phần khách thực mua. Gửi lại cùng lệnh Sẵn sàng hay tải lại trang phải trả về đúng kết quả đã khóa.

**Phép thử sổ hàng tối thiểu.** Đầu tuần kho DN có 100 gói, quầy GT có 0. Trong tuần kho giao 60 gói, quầy bán 40, giả sử không hư hỏng, trả hàng hay nhập thêm. Báo cáo phải còn 40 gói ở kho và 20 gói ở quầy. Doanh thu DN tính trên 60 gói theo giá sỉ, tử số thị phần tính trên 40 gói theo giá kệ. Nếu hóa đơn 60 gói chưa đến hạn và chưa được thanh toán, toàn bộ giá trị hóa đơn nằm ở khoản phải thu. QA dùng trường hợp này để đối chiếu engine, API và giao diện trước khi mở rộng sang 12 tuần.


### 12.4 Lịch 5 ngày cho đội agent mở rộng

Giả định: lead làm đủ 5 ngày, mười nhóm agent chạy song song cả 5 ngày, mỗi nhóm có hạn mức để gọi subagent theo đợt. Năng suất của đội hình này chưa được đo trên dự án; lịch dưới là kế hoạch có thứ tự cắt, không phải cam kết.

| Ngày | Việc chính | Gate cuối ngày |
|---|---|---|
| D1 sáng | Lead + A1 đóng băng `contracts@0.1`: mã định danh, tiền và làm tròn, `MatchConfig`, `MatchState`, toàn bộ `Command` kể cả kênh online, thẻ đối kháng và bảo hiểm, `WeeklyReport`, schema nội dung, chữ ký `resolveWeek`, fixture. A0 dựng monorepo, CI, lint cấm `Date.now`/`Math.random` trong sim-core | Tag hợp đồng tồn tại trước 13:00 |
| D1 chiều | A3: rng, sổ kép, máy trạng thái vòng. A2: khung cầu theo cohort. A4: khung shop với luật sao v1.3. A5: An Phú 2 khu, 4 ngành, 12 tạp hóa. A6: mọi màn hình chạy trên fixture. A8: khung invariant và replay | CI xanh; `sim --seed 1 --weeks 1` chạy; nội dung hợp lệ theo schema |
| D2 | A2 + A3: thị trường hai tầng, GT sell-in/sell-out, hết hàng bốn nhánh, dự trữ, công nợ. A7: 3 NPC. A4: shop đầy đủ, effect WMS/TMS, 3 vendor. A1: API và lưu trận. A5: nháp 20 ngành và 76 SKU. A6: ba app nối API | Bài 12.3 đạt ở headless và qua API; 12 tuần CLI 1+3; invariant trên 1.000 seed; S01–S16 |
| D3 | Chơi được 12 tuần trên web. A2: chuỗi riêng và kênh online. A4: đủ 20 family, 8 vendor. A7: 7 profile. A3: chuyển ngành. A5: đủ 20 ngành, 3–5 khu. A9: chạy thử B-1, B-2, B-3 | Một trận 12 tuần trên web; trận 52 tuần 1+7 headless không vi phạm invariant; M00–M12, O01–O05 |
| D4 | A4: thẻ đối kháng, thiên tai, bảo hiểm. A7: NPC dùng thẻ. A6: hoàn tất UI, tutorial, mobile. A9: B-1…B-10 vòng một, từ 10.000 trận. A1 + A0: đăng nhập, triển khai nội bộ. A10: review toàn bộ công thức kinh tế | A01–A06, N01–N04, V01–V06; báo cáo cân bằng v1; khóa tính năng lúc cuối ngày |
| D5 | A9 + A5: chỉnh seed vòng hai, chỉ đổi dữ liệu. Lead: cho 3–5 người nội bộ chơi thử, ghi lại chỗ khó hiểu. A6: sửa theo quan sát. A8: khóa golden replay. A10: review cuối | Bản ứng viên nội bộ: chơi được 12/26/52 tuần, không vi phạm invariant, có báo cáo cân bằng v2 và danh sách việc còn lại |

**Thứ tự cắt khi một gate trượt.** (1) C21 và mobile hoàn chỉnh; (2) trận 52 tuần trên web, giữ ở headless; (3) thiên tai, giữ sự cố trung tâm dữ liệu; (4) web D2C, giữ gian hàng trên sàn; (5) 5 vendor ngoài Viettel/VNPT/MISA; (6) chuỗi riêng; (7) 16 ngành ngoài bốn ngành thử. Không cắt: determinism, sổ kép và invariant, bài 12.3, vòng lặp 12 tuần, báo cáo tuần.

**Những gì sau D5 vẫn chưa xong, dù thêm bao nhiêu agent.** Playtest có phương pháp với người chơi mới (đo 30 giây, tỷ lệ bỏ cuộc); hiệu chỉnh tham số với dữ liệu bán hàng thật; rà quyền dùng tên tám vendor, nhất là khi game cho các doanh nghiệp mang tên thật "tấn công" nhau; thủ tục phát hành game; chịu tải khi mở cho người ngoài; PvP người thật.

**Quy ước làm việc.** Mỗi nhóm một worktree và một nhánh `agent/<nhóm>/*`. PR chỉ chạm thư mục được sở hữu, dưới khoảng 400 dòng logic, tên PR có ticket và ID test. Thứ tự merge: contracts → sim-core → content → server → web. A10 review trước; lead chỉ đọc sâu thay đổi hợp đồng, công thức thị trường, tài chính và thay đổi seed vượt ±20%. Test in tối đa 5 dòng, chi tiết ghi vào file log, lỗi theo dạng `ERROR <tên> seed=<n> week=<w>`.

### 12.5 Bộ thí nghiệm cân bằng

Mọi thí nghiệm dùng seed ghép cặp: cùng tập seed cho mỗi cấu hình, chỉ đổi một yếu tố. Ngưỡng là mặc định; lead chỉnh trong ADR sau khi có số liệu.

| ID | Câu hỏi | Thiết kế | Ngưỡng đạt đề xuất |
|---|---|---|---|
| B-1 | Các profile NPC có cân? | Bot `balanced` ở ghế người chơi + NPC, 2.000 trận | Không profile nào thắng quá 40% ở trận 4 bên |
| B-2 | Công nghệ có đáng mua? | Bot không mua công nghệ so với bot `balanced` | Có công nghệ thắng 55–70% số cặp; SKU tier 1 hoàn vốn trung vị ≤6 tuần |
| B-3 | Luật sao v1.3 và reroll | Không reroll / 1 lần mỗi tuần / tối đa; có và không `star3_min_round`; focus 25% so với 15% | 3★ đầu tiên không sớm hơn trung vị vòng 6 (12 tuần); reroll tối đa thắng dưới 60% số cặp so với 1 lần/tuần |
| B-4 | Tắt từng hệ thống | Lần lượt tắt WMS, TMS, synergy, dự trữ, tái phân bổ hết hàng | Mỗi hệ thống đổi điểm trên 2%; không hệ nào chiếm quá nửa tổng chênh |
| B-5 | Độ nhạy cầu | β, λ, giá ±20% | Đổi 20% không làm thị phần nhảy quá 2 lần |
| B-6 | Dẫn trước có thắng chắc? Chuyển ngành có đáng? | Mọi trận ở trên | Tương quan hạng tuần 4 với hạng cuối trong 0,5–0,8; 10–25% trận người đứng cuối ở giữa trận vào top 2 |
| B-7 | Công thức điểm | 45/30/15/10 so với 60/15/15/10; công nghệ ghi tài sản so với ghi chi phí | Chọn cấu hình không làm đảo kết quả B-2 |
| B-8 | Đối kháng và phòng thủ | Bật/tắt thẻ; dải phòng thủ công khai/ẩn; giá ATTT ±50%; ngưỡng hiếu chiến NPC | Trận 26 tuần: top 2 hòa vốn với một lớp 1★ đúng loại; bật thẻ không đổi tỷ lệ thắng của bất kỳ profile nào quá 10 điểm %; thẻ không rơi lệch vào ghế người chơi |
| B-9 | Thiên tai | Có/không mùa bão; Backup/DR 0–3★; có/không bảo hiểm | Build không công nghệ có bảo hiểm không tệ hơn quá 5% điểm so với build có DR; không build nào phá sản chỉ vì một sự kiện |
| B-10 | Kênh online | Chỉ GT / GT + sàn / GT + D2C theo từng ngành | Online có lãi ở nhóm ngành "Hợp", lỗ ở đơn nhỏ; không ngành nào mà online thắng GT ở mọi seed |


## 13. Agent workflow và review pack

Lead tiếp nhận các góp ý kỹ thuật, ghi quyết định và chia việc theo mục 12.2. PO quyết định các thay đổi luật chơi có ảnh hưởng đến trải nghiệm. Có thể dùng model mạnh cho economy/architecture/security review, model tầm trung cho UI/API, model nhẹ cho fixture, catalog, test nhỏ; không phụ thuộc tên model cụ thể. Không yêu cầu mọi agent sửa chung một file cùng lúc.

### 13.1 Reviewer roles

| Role | Câu hỏi cần phản biện |
|---|---|
| Game Designer | 30s có quá ngắn? 52 vòng có repetitive? Có game loop thú vị nếu không cyber? |
| Economy Designer | Price elasticity, cap, compounding, cash, vendor rush, ROI và bankruptcy có cân bằng? |
| Retail/DX Expert | 3 app có đúng bản chất nghiệp vụ, passive effect có sai phạm vi? |
| Security Game Designer | Hazard thấp, cost, tail risk, counter, anti-griefing; tuyệt đối chỉ mô phỏng game |
| Solution Architect | Round deterministic, idempotency, save, schema, modular monolith; tránh over-engineering |
| UX | 3 app, timer, action count, quick decisions, mobile, tutorial |
| QA/Red Team | Exploit trong game, double spend, stack farm, skip timer, IDOR; test hợp lệ trong môi trường test |
| Project Manager | Cut scope, dependencies, milestones, staffing; không ship PvP trước beta |

### 13.2 Prompt review độc lập (copy cho agent)

> Đọc toàn bộ `Thuong_Chien_Online_GDD_TDD_v1.3_Final.md`. Không coding, không sửa source, không tự mở rộng phạm vi. Đóng vai [ROLE]. Mục tiêu bắt buộc: round-based 30s, 7 ngày tự vận hành, chỉ 3 UI DMS/ERP/HRMS, phần mềm phụ chạy nền, vendor synergy, nâng sao theo lần mua, ba kênh bán, sự cố ATTT ngẫu nhiên hiếm, thẻ đối kháng từ tuần 8 và thiên tai chỉ là event mô phỏng trong game, PvP người thật để sau. Tìm các mâu thuẫn, giả định không có bằng chứng, scope creep, lỗi cân bằng, UX và kỹ thuật. Mỗi finding ghi ID, mức P0/P1/P2/P3, section, vấn đề, hệ quả, đề xuất cụ thể, trade-off, test/acceptance. Chỉ rõ đề xuất nào làm thay đổi yêu cầu PO. Đề xuất cắt MVP trước nếu cần. Không xem con số seed là đã cân bằng. Xuất `docs/reviews/<role>-v1.3.md`. Nếu cần thử mô phỏng, ghi phương pháp và kết quả thật, không bịa. Không tạo hoặc mô tả bất kỳ hoạt động tấn công mạng thật nào; review cyber chỉ trên event game.

### 13.3 AGENTS.md đề xuất

```md
# Project rules
- Canonical design: docs/Thuong_Chien_Online_GDD_TDD_v1.3_Final.md and approved ADRs.
- Respect milestone scope. Only DMS, ERP, HRMS operational UIs.
- Simulation is deterministic and pure. No network, clock, database or unseeded RNG in sim-core.
- Integer money, units, versioned content, effect registry and explicit scopes.
- Active feature gating; passive star effects; seeded shop; stars rise by repurchase, max 3 buys per SKU; no duplicate vendor stacks; no client-trusted economics.
- Cyber events are abstract virtual game mechanics only, never real network actions.
- Tests for every economy invariant and command. No silent balance changes.
- Read contract first. Small branches/PRs; do not rewrite unrelated files.
- Record changed files, tests actually run, known limitations, migration/compatibility impact.
- Do not claim test/deploy/commit success without verification.
```

Lead agent approves contract changes, branch ownership, merges. Agent can propose ADR, not silently change scope or schema. Review severity P0 = blocks development/security/economy correctness; P1 = major gameplay/UX; P2 improvement; P3 optional. Resolve P0 before S1, P1 relevant before milestone. Handoff template: task, base commit, files changed, schema changes, tests/results, open issues, next dependency. No background promises. No assumption of access to user machine or repository.


## 14. Decision log và các rủi ro còn phải kiểm chứng

| ID | Rủi ro / giả định chưa kiểm chứng | Mặc định và cách kiểm |
|---|---|---|
| Q01 | 30s quá ngắn khi mở feature cao | preset, persistence, 3 alerts, tutorial; đo human playtest |
| Q02 | 52 vòng dài | slice 12; beta A/B 26 vs 52; nominal 39 phút |
| Q03 | Luật sao v1.3 làm 3★ đến quá sớm | giá nâng cấp 2×/3×, vòng mở 3★, focus 25% so với 15%; thí nghiệm B-3 |
| Q04 | Mốc 9 vendor quá dễ/khó | IT capacity 4→15, phí, scenario applicability, reachability test |
| Q05 | Active sao cao nhưng tăng workload | feature tùy chọn, auto policy, không thêm tab |
| Q06 | 3 sao passive không hoàn vốn | tổng 6 × giá gốc, phí 3★, số tuần còn lại, ROI test |
| Q07 | ATTT không đáng mua | phép tính mục 7.6: lỗ ở trận 12 tuần, có lãi ở 26/52 tuần nhờ dải phòng thủ công khai; chỉnh bằng B-8 |
| Q08 | Vendor tên thật | PO yêu cầu; text-only, SKU/buff hư cấu, chưa xác minh quyền phát hành |
| Q09 | Viettel giảm thuế? | seed giảm phí IT thay thuế; không có thuế đặc quyền ngoài đời |
| Q10 | Build full vendor thống trị | cap, phí, slot, lean/hybrid baseline, ablation |
| Q11 | Thẻ đối kháng thành công cụ dồn ép người chơi hoặc người đang thua | cooldown, khiên, trần thiệt hại, truy vết và phạt, công tắc Hòa bình; test A05; PvP người thật vẫn hoãn |
| Q12 | Độ lớn danh mục | 4 ngành test trước, beta 20 ngành dùng cùng engine; sản xuất/MES LATER |
| Q13 | Scope/hosting/repo | chưa được cung cấp, S0 quyết định; không giả định quyền truy cập máy |
| Q14 | UX và giá phần mềm chưa cân bằng | tất cả số liệu là seed; reviewer có quyền đề xuất tuning kèm test |
| Q15 | Gate ba hệ thống 2★ làm chuỗi mở quá muộn | Chạy shop đúng giá/odds. So thời gian tới gate, thời gian hoàn vốn và số tuần còn lại đối với người chủ động focus; thử nới điều kiện trong bản A/B nếu phần lớn trận dài không còn thời gian khai thác |
| Q16 | Hai mươi ngành, tám doanh nghiệp khiến quá nhiều ngách trống | Nguồn địa phương hữu hạn, ví và cụm khách chung; thử cả seed dồn ngành lẫn rải đều, so tỷ lệ chọn/pivot/thắng |
| Q17 | Tham số hành vi thiếu POS nội địa | Gắn nguồn và độ tin cậy cho từng ngành; đo đối chứng theo mục 4.10 và kiểm độ nhạy trước khi chốt |
| Q18 | Kênh online ăn vào GT của chính mình hoặc thành kênh thắng ở mọi ngành | Cùng tập hộ, cước theo đơn, tắt hàng lạnh; thí nghiệm B-10 |
| Q19 | Thiên tai gây cảm giác bị phạt ngẫu nhiên | Lịch mùa công khai, cảnh báo trước, trần thiệt hại, bảo hiểm; B-9 và playtest |
| Q20 | Chủ đề doanh nghiệp tấn công nhau đi cùng tên vendor thật | Tên thẻ trung tính, có truy vết và phạt; bản công khai dùng tên vendor hư cấu cho tới khi có văn bản đồng ý; cần ý kiến pháp lý |
| Q21 | Phạm vi v1.3 lớn hơn trong khi lịch rút còn 5 ngày | Thứ tự cắt ở mục 12.4; gate mỗi tối; không cắt invariant và bài 12.3 |
| Q22 | Các mặc định PO duyệt ở v1.3 chưa qua mô phỏng toàn trận | Coi là điểm xuất phát; B-3, B-7, B-8, B-9, B-10 quyết định giữ hay đổi, ghi ADR khi đổi |

Luật người dùng yêu cầu nằm ở mục 0. Các thông số đề xuất (500M, 1+7 NPC, 52 tuần, slot, giá gốc và hệ số nâng cấp, 40% thanh lý, phí/reroll/focus, mốc cụ thể, scoring, 0,15% hazard, stack TypeScript/PostgreSQL) không phải yêu cầu bất biến, chưa được kiểm chứng. Thay đổi gameplay core phải được PO duyệt; tuning trong ADR có thể do lead chốt sau test. Không tự thêm tiền thật, logo hãng, NFT, đấu mạng thật hay triển khai 20 ứng dụng đầy đủ.


## 15. Seed config có cấu trúc (YAML)

Seed minh họa dùng làm đầu vào content registry, không phải production config hoàn chỉnh. Tạo SKU theo tích vendor × danh sách family, ID ổn định (slug). Có 76 SKU, 28 mốc, 20 family. Các số effect và feature table phải đồng nhất với mục 3/5/6. YAML parse được; engine chưa tồn tại, cần schema validation và scenario data ở S0 (SKU hàng hóa, supplier, event distribution, exposure, cost buckets, rank targets). Phép thử shop và phân bổ ở mục 4.11 chỉ bao phủ từng cơ chế; các odds và tham số kinh tế còn cần kiểm tra toàn trận. `effects_by_star` là array [★,★★,★★★], còn `features_by_star` cộng dồn theo key. `slice_enabled_tiers` chỉ dành S3; beta dùng tier đạt được theo scenario. `upgrade_description` chỉ dùng UI, effect registry đọc typed metric.

```yaml
version: 1.3.0-final
scenario: vn_fmcg_shared_market_slice
map:
  id: an_phu
  version: 1
  geometry: fixed
  slice_regions: [industrial, residential]
  beta_region_count_range: [3, 5]
  seeded_market_fields: [purchasing_power, active_outlets, rent, seasonal_opportunities]
currency: VND
round:
  prepare_seconds: 30
  simulate_days: 7
  animation_seconds: 10
  report_seconds: 5
  max_rounds: 12
  offline_progression: false
  mode: standard_pve
  beta_rounds: 52
  beta_round_options: [26, 52]
player:
  cash_vnd: 500000000
  warehouse_capacity_units: 12000  # đơn vị sức chứa chuẩn; quy đổi theo thể tích SKU
  starting_outlets: 12
  free_features:
  - dms.basic
  - erp.manual
  - hrms.manual
  roles:
    sales: 2
    warehouse: 2
    admin: 1
market:
  initial_category_count: 1
  allow_duplicate_categories: true
  opening: {region_selection: player_choice, allow_shared_region: true, map_visible_before_category: true, reveal: simultaneous}
  slice_categories: [C01, C07, C06, C16]
  beta_categories: [C01, C02, C03, C04, C05, C06, C07, C08, C09, C10, C11, C12, C13, C14, C15, C16, C17, C18, C19, C20]
  beta_extension_categories: [C21]  # Thời trang cơ bản, LATER
  regional_background_supply: finite
  demand_reallocation_passes_after_first: 1
  saturation_alert: {supply_demand_ratio_bps: 12000, consecutive_weeks: 2}
  rank_share: final_consumer_value_all_categories_with_local_supply
  # Seed phân loại cho pivot, bảo quản và điều kiện cửa hàng.
  # Các thuộc tính cụ thể của SKU có quyền ưu tiên khi tính cước, tồn, hạn dùng và sức mua.
  category_profiles:
    C01: {handling: ambient, network: everyday_gt, occasion: thirst}
    C02: {handling: ambient, network: everyday_gt, occasion: refreshment}
    C03: {handling: ambient, network: coffee_tea, occasion: home_coffee}
    C04: {handling: ambient, network: coffee_tea, occasion: tea_or_gift}
    C05: {handling: ambient, network: family_grocery, occasion: family_nutrition}
    C06: {handling: chilled, network: family_grocery, occasion: chilled_snack}
    C07: {handling: ambient, network: everyday_gt, occasion: quick_meal}
    C08: {handling: ambient, network: family_grocery, occasion: staple_meal}
    C09: {handling: ambient, network: family_grocery, occasion: seasoning}
    C10: {handling: ambient, network: family_grocery, occasion: cooking_oil}
    C11: {handling: ambient, network: everyday_gt, occasion: pantry_protein}
    C12: {handling: ambient, network: snack_gift, occasion: snack_or_gift}
    C13: {handling: ambient, network: snack_gift, occasion: impulse_snack}
    C14: {handling: frozen, network: family_grocery, occasion: frozen_meal}
    C15: {handling: fresh, network: family_grocery, occasion: fresh_meal}
    C16: {handling: ambient, network: household, occasion: laundry}
    C17: {handling: ambient, network: household, occasion: cleaning}
    C18: {handling: ambient, network: personal_care, occasion: personal_care}
    C19: {handling: ambient, network: baby_care, occasion: baby_care}
    C20: {handling: ambient, network: household, occasion: paper_use}
  pivot:
    near: {setup_vnd: 12000000, setup_days: 7, brand_transfer_cap_bps: 5000}
    far: {setup_vnd: 24000000, setup_days: 14, brand_transfer_cap_bps: 1500}
    cooldown_after_completion_days: 14
    max_in_flight: 1
  channels:
    gt: {start_available: true, typical_receivable_days: [7, 14]}
    owned_store:
      required_active_stars: {DMS: 2, ERP: 2, TMS: 2}
      build_days_seed: 7
      capex_vnd_seed: 60000000
      weekly_fixed_cash_cost_vnd_seed: 6000000
      existing_commitments_survive_downgrade: true
    split_gt_owned_bps: {gt_first: [7000, 3000], balanced: [5000, 5000], owned_first: [3000, 7000]}
    online:
      marketplace: {start_available: true, platform_fee_bps: 1800, settlement_days: 7, creates_web_exposure: false}
      d2c: {required_active_stars: {DMS: 1, CRM: 1}, setup_vnd: 20000000, build_days: 7, weekly_fixed_vnd: 2000000, payment_fee_bps: 200, prepaid_settlement_days: 2, creates_web_exposure: true}
      online_reach_bps_seed: {residential: 1200, industrial: 600}
      disabled_handling: [chilled, frozen, fresh]
npc_profiles:
- cost_leader
- coverage_builder
- digital_optimizer
effects:
  reduction_cost_cap_bps: 4500
  process_loss_cap_bps: 7500
  theft_loss_cap_bps: 8500
  capacity_bonus_cap_bps: 6000
  retention_max_bps: 9500
  cyber_prevention_cap_bps: 9500
  cyber_impact_cap_bps: 9700
  recovery_time_cap_bps: 8500
vendors:
  viettel:
    display_name: Viettel
    families:
    - DMS
    - ERP
    - HRMS
    - WMS
    - TMS
    - Camera AI
    - SCM
    - DWH
    - RPA
    - Cloud
    - iPaaS
    - Anti-DDoS
    - WAF
    - EDR
    - Backup/DR
    - NGFW
    - SOC/SIEM
    tiers:
    - count: 3
      it_fee_reduction_bps: 500
    - count: 5
      it_fee_reduction_bps: 1000
      admin_cost_reduction_bps: 300
    - count: 7
      it_fee_reduction_bps: 1500
      admin_cost_reduction_bps: 500
    - count: 9
      it_fee_reduction_bps: 2000
      admin_cost_reduction_bps: 800
    slice_enabled_tiers:
    - 3
  vnpt:
    display_name: VNPT
    families:
    - DMS
    - HRMS
    - WMS
    - TMS
    - CRM
    - Camera AI
    - SCM
    - DWH
    - BI
    - AI Forecast
    - Cloud
    - iPaaS
    tiers:
    - count: 2
      outlet_acquisition_bonus_bps: 300
    - count: 4
      outlet_acquisition_bonus_bps: 600
    - count: 6
      outlet_acquisition_bonus_bps: 900
      sales_capacity_bonus_bps: 500
    - count: 8
      outlet_acquisition_bonus_bps: 1200
      sales_capacity_bonus_bps: 1000
    slice_enabled_tiers:
    - 2
  fpt:
    display_name: FPT
    families:
    - DMS
    - ERP
    - HRMS
    - WMS
    - CRM
    - SCM
    - DWH
    - BI
    - AI Forecast
    - RPA
    - Cloud
    - iPaaS
    tiers:
    - count: 2
      forecast_error_reduction_bps: 500
    - count: 4
      forecast_error_reduction_bps: 1000
      admin_workload_reduction_bps: 500
    - count: 6
      forecast_error_reduction_bps: 2000
      admin_workload_reduction_bps: 1000
    - count: 8
      forecast_error_reduction_bps: 3000
      admin_workload_reduction_bps: 1500
    slice_enabled_tiers: []
  cmc:
    display_name: CMC
    families:
    - DWH
    - BI
    - Cloud
    - iPaaS
    - Anti-DDoS
    - WAF
    - Backup/DR
    - NGFW
    - SOC/SIEM
    tiers:
    - count: 2
      infra_cost_reduction_bps: 1000
    - count: 3
      infra_cost_reduction_bps: 1500
      infra_recovery_time_reduction_bps: 1500
    - count: 5
      infra_cost_reduction_bps: 2000
      infra_recovery_time_reduction_bps: 3000
    slice_enabled_tiers: []
  misa:
    display_name: MISA
    families:
    - DMS
    - ERP
    - HRMS
    - CRM
    - BI
    - RPA
    tiers:
    - count: 2
      admin_cost_reduction_bps: 500
    - count: 3
      admin_cost_reduction_bps: 1000
      receivable_collection_time_reduction_bps: 500
    - count: 4
      admin_cost_reduction_bps: 1500
      receivable_collection_time_reduction_bps: 1000
    slice_enabled_tiers:
    - 2
  vin:
    display_name: Vin (Vingroup)
    families:
    - DMS
    - ERP
    - WMS
    - TMS
    - Camera AI
    - SCM
    - Cloud
    tiers:
    - count: 2
      facility_expansion_cost_reduction_bps: 500
    - count: 4
      facility_expansion_cost_reduction_bps: 1000
      pick_capacity_bonus_bps: 500
    - count: 6
      facility_expansion_cost_reduction_bps: 1500
      pick_capacity_bonus_bps: 1000
    slice_enabled_tiers: []
  bkav:
    display_name: Bkav
    families:
    - Anti-DDoS
    - WAF
    - EDR
    - Backup/DR
    - NGFW
    - SOC/SIEM
    tiers:
    - count: 2
      residual_cyber_loss_reduction_bps: 1000
    - count: 3
      residual_cyber_loss_reduction_bps: 2000
    - count: 4
      residual_cyber_loss_reduction_bps: 3000
      cyber_recovery_time_reduction_bps: 1500
    - count: 5
      residual_cyber_loss_reduction_bps: 4000
      cyber_recovery_time_reduction_bps: 2500
    slice_enabled_tiers: []
  vng:
    display_name: VNG
    families:
    - DMS
    - CRM
    - DWH
    - BI
    - AI Forecast
    - Cloud
    - iPaaS
    tiers:
    - count: 2
      retention_bonus_bps: 200
    - count: 3
      retention_bonus_bps: 400
      marketing_efficiency_bonus_bps: 500
    - count: 5
      retention_bonus_bps: 700
      marketing_efficiency_bonus_bps: 1000
    slice_enabled_tiers: []
risk:
  enabled_in_slice: false
  weekly_base_hazard_bps: 15
  early_protection_rounds: 3
  pve_major_incident_cooldown_rounds: 4
  disruption:
    enabled_from_round: 8
    peace_switch_modes: [tutorial, casual_pve]
    base_success_bps: 7000
    attacker_cooldown_rounds: 3
    attacker_spend_cap_bps_of_cash: 1000
    target_shield_rounds: 2
    max_impact_incidents_per_target_per_round: 1
    impact_cap_bps_of_weekly_volume: 2500
    trace: {base_bps: 1000, soc_bps_by_star: [3000, 5000, 7000], fine_multiplier: 3, trust_penalty_weeks: 2}
    public_defense_bands: [thin, medium, thick]
    cards:
      channel_jam: {cost_vnd: 6000000, needs: digital_order_channel, throughput_cut_bps: 6000, days: 2, recovery_fee_vnd: 4000000, counter: Anti-DDoS}
      web_break: {cost_vnd: 6000000, needs: d2c_web, days: 2, recovery_fee_vnd: 4000000, counter: WAF}
      malware: {cost_vnd: 8000000, needs: any, capacity_cut_bps: 5000, days: 3, recovery_fee_vnd: 6000000, counter: EDR}
      data_lock: {cost_vnd: 12000000, needs: vendor_app, manual_mode_days: 3, recovery_fee_vnd: 10000000, counter: Backup/DR}
hazards:
  enabled_in_slice: optional_scenario
  season_window_weeks: 6
  season_every_weeks: 26
  warning_lead_rounds: 1
  warning_hit_bps: 7000
  early_protection_rounds: 3
  major_event_cooldown_rounds: 4
  direct_loss_cap_bps_of_equity: 1000
  events:
    storm_flood: {days: [2, 4], route_capacity_cut_bps: 5000}
    warehouse_flood: {inventory_loss_cap_bps: 1500}
    power_outage: {days: [1, 2], affects_handling: [chilled, frozen]}
    datacenter_outage: {manual_mode_days: [1, 3], order_capacity_cut_bps: 4000, needs: vendor_app}
  inventory_insurance: {weekly_premium_bps_of_inventory: 30, payout_bps_of_cost: 8000, payout_delay_days: 14}
pvp:
  enabled: false
technology:
  star_rule: repurchase_upgrades
  purchases_to_stars: [1, 2, 3]
  upgrade_price_multiplier_by_target_star: [1, 2, 3]
  star3_min_round: {weeks_12: 6, weeks_26_52: 10}
  max_purchases_per_sku: 3
  bench_piles: 8
  sell_refund_bps: 4000
  one_equipped_per_family: true
  it_capacity:
    slots:
    - 4
    - 6
    - 8
    - 10
    - 12
    - 15
    upgrade_cost_vnd:
    - 50000000
    - 90000000
    - 150000000
    - 230000000
    - 350000000
    unlock_rounds:
    - 5
    - 10
    - 17
    - 26
    - 36
    slice_max_slots: 8
  active_families:
  - DMS
  - ERP
  - HRMS
shop:
  slots: 5
  reroll_cost_vnd: 5000000
  max_rerolls_per_round: 3
  lock_duration_rounds: 1
  focus_chance_bps: 2500
  focus_guarantee_after_misses: 3
  focus_slot: 5
  active_slot: 1
  direct_first_active_markup_bps: 12500
  tier_weights_by_round:
  - start: 1
    weights:
    - 75
    - 25
    - 0
    - 0
  - start: 5
    weights:
    - 55
    - 35
    - 10
    - 0
  - start: 13
    weights:
    - 35
    - 40
    - 20
    - 5
  - start: 26
    weights:
    - 20
    - 35
    - 30
    - 15
families:
  DMS:
    type: ACTIVE
    tier: 1
    base_price_vnd: 15000000
    weekly_fee_vnd:
    - 400000
    - 800000
    - 1600000
    upgrade_description: feature mục 3.1
    features_by_star:
      0:
      - dms.basic
      1:
      - dms.sku_price
      - dms.region_expand
      - dms.sales_assignment
      - dms.discount
      2:
      - dms.region_price
      - dms.promotion
      - dms.segment
      - dms.marketing
      - dms.credit_policy
      3:
      - dms.segment_price
      - dms.competitor_rule
      - dms.exclusive
      - dms.auto_price
      - dms.auto_expand
  ERP:
    type: ACTIVE
    tier: 2
    base_price_vnd: 25000000
    weekly_fee_vnd:
    - 600000
    - 1200000
    - 2400000
    upgrade_description: feature mục 3.2
    features_by_star:
      0:
      - erp.manual
      1:
      - erp.multi_supplier
      - erp.credit
      - erp.loan
      - erp.cost_view
      2:
      - erp.long_contract
      - erp.budget
      - erp.asset_buy
      - erp.source_mix
      - erp.margin_view
      3:
      - erp.auto_po
      - erp.investment_plan
      - erp.refinance
      - erp.cash_floor
      - erp.auto_budget
  HRMS:
    type: ACTIVE
    tier: 1
    base_price_vnd: 15000000
    weekly_fee_vnd:
    - 400000
    - 800000
    - 1600000
    upgrade_description: feature mục 3.3
    features_by_star:
      0:
      - hrms.manual
      1:
      - hrms.role_hire
      - hrms.wage
      - hrms.transfer
      - hrms.productivity
      2:
      - hrms.expert
      - hrms.kpi
      - hrms.training
      - hrms.manager
      - hrms.retention
      3:
      - hrms.executive
      - hrms.auto_hire
      - hrms.budget
      - hrms.auto_allocate
      - hrms.delegate
  WMS:
    type: PASSIVE
    tier: 2
    base_price_vnd: 20000000
    weekly_fee_vnd:
    - 500000
    - 1000000
    - 2000000
    upgrade_description: giảm process loss 15/35/65%; tăng pick capacity 5/12/25%
    effects_by_star:
      process_loss_reduction_bps:
      - 1500
      - 3500
      - 6500
      pick_capacity_bonus_bps:
      - 500
      - 1200
      - 2500
  TMS:
    type: PASSIVE
    tier: 2
    base_price_vnd: 20000000
    weekly_fee_vnd:
    - 500000
    - 1000000
    - 2000000
    upgrade_description: giảm cước biến đổi 8/20/35%
    effects_by_star:
      transport_cost_reduction_bps:
      - 800
      - 2000
      - 3500
  CRM:
    type: PASSIVE
    tier: 1
    base_price_vnd: 15000000
    weekly_fee_vnd:
    - 300000
    - 600000
    - 1200000
    upgrade_description: giữ khách +2/5/10 điểm %
    effects_by_star:
      retention_bonus_bps:
      - 200
      - 500
      - 1000
  Camera AI:
    type: PASSIVE
    tier: 2
    base_price_vnd: 20000000
    weekly_fee_vnd:
    - 300000
    - 600000
    - 1200000
    upgrade_description: giảm theft loss 20/45/80%
    effects_by_star:
      theft_loss_reduction_bps:
      - 2000
      - 4500
      - 8000
  SCM:
    type: PASSIVE
    tier: 3
    base_price_vnd: 35000000
    weekly_fee_vnd:
    - 700000
    - 1400000
    - 2800000
    upgrade_description: giảm tỷ lệ giao trễ nguồn cung (tương đối) 10/25/50%, ETA sớm nhất vẫn >= lead time
    effects_by_star:
      supplier_delay_risk_reduction_bps:
      - 1000
      - 2500
      - 5000
  DWH:
    type: PASSIVE
    tier: 3
    base_price_vnd: 40000000
    weekly_fee_vnd:
    - 700000
    - 1400000
    - 2800000
    upgrade_description: lịch sử liên app 4/12/52 tuần, cấp dữ liệu cho phân tích
    effects_by_star:
      cross_app_history_weeks:
      - 4
      - 12
      - 52
  BI:
    type: PASSIVE
    tier: 2
    base_price_vnd: 25000000
    weekly_fee_vnd:
    - 500000
    - 1000000
    - 2000000
    upgrade_description: dashboard tổng hợp; tự cảnh báo điểm nghẽn; tự phân tích nguyên nhân sâu hơn (scope dữ liệu hiện
      có)
    effects_by_star:
      diagnosis_level:
      - 1
      - 2
      - 3
  AI Forecast:
    type: PASSIVE
    tier: 4
    base_price_vnd: 60000000
    weekly_fee_vnd:
    - 1000000
    - 2000000
    - 4000000
    upgrade_description: giảm sai số dự báo 10/30/60%; cần DWH active và 4 tuần dữ liệu
    effects_by_star:
      forecast_error_reduction_bps:
      - 1000
      - 3000
      - 6000
    requires:
      equipped_families:
      - DWH
      min_history_weeks: 4
  RPA:
    type: PASSIVE
    tier: 3
    base_price_vnd: 35000000
    weekly_fee_vnd:
    - 600000
    - 1200000
    - 2400000
    upgrade_description: giảm khối lượng admin 10/25/50%; không giảm lương trực tiếp
    effects_by_star:
      admin_workload_reduction_bps:
      - 1000
      - 2500
      - 5000
  Cloud:
    type: PASSIVE
    tier: 2
    base_price_vnd: 25000000
    weekly_fee_vnd:
    - 500000
    - 1000000
    - 2000000
    upgrade_description: giảm chi phí hạ tầng đủ điều kiện 5/12/25%; không tăng slot ngay khi trang bị
    effects_by_star:
      infra_cost_reduction_bps:
      - 500
      - 1200
      - 2500
  iPaaS:
    type: PASSIVE
    tier: 3
    base_price_vnd: 35000000
    weekly_fee_vnd:
    - 600000
    - 1200000
    - 2400000
    upgrade_description: giảm độ trễ đồng bộ dữ liệu 10/30/60%, tối thiểu 0; yêu cầu >=2 app có vendor active
    effects_by_star:
      sync_latency_reduction_bps:
      - 1000
      - 3000
      - 6000
    requires:
      min_active_apps: 2
  Anti-DDoS:
    type: PASSIVE
    tier: 1
    base_price_vnd: 10000000
    weekly_fee_vnd:
    - 150000
    - 300000
    - 600000
    upgrade_description: giảm impact DDoS 40/70/95%
    effects_by_star:
      ddos_impact_reduction_bps:
      - 4000
      - 7000
      - 9500
  WAF:
    type: PASSIVE
    tier: 1
    base_price_vnd: 10000000
    weekly_fee_vnd:
    - 150000
    - 300000
    - 600000
    upgrade_description: giảm risk sự cố web 35/60/90%
    effects_by_star:
      web_incident_risk_reduction_bps:
      - 3500
      - 6000
      - 9000
  EDR:
    type: PASSIVE
    tier: 2
    base_price_vnd: 20000000
    weekly_fee_vnd:
    - 200000
    - 400000
    - 800000
    upgrade_description: giảm risk mã độc 30/55/85%
    effects_by_star:
      malware_risk_reduction_bps:
      - 3000
      - 5500
      - 8500
  Backup/DR:
    type: PASSIVE
    tier: 2
    base_price_vnd: 20000000
    weekly_fee_vnd:
    - 200000
    - 400000
    - 800000
    upgrade_description: giảm thiệt hại dữ liệu 30/60/90% (kể cả sự cố dữ liệu thông thường)
    effects_by_star:
      data_loss_reduction_bps:
      - 3000
      - 6000
      - 9000
  NGFW:
    type: PASSIVE
    tier: 2
    base_price_vnd: 20000000
    weekly_fee_vnd:
    - 200000
    - 400000
    - 800000
    upgrade_description: giảm risk sự cố mạng 20/45/75%
    effects_by_star:
      network_risk_reduction_bps:
      - 2000
      - 4500
      - 7500
  SOC/SIEM:
    type: PASSIVE
    tier: 3
    base_price_vnd: 35000000
    weekly_fee_vnd:
    - 400000
    - 800000
    - 1600000
    upgrade_description: giảm thời gian phát hiện/xử lý 20/40/70%
    effects_by_star:
      cyber_recovery_time_reduction_bps:
      - 2000
      - 4000
      - 7000
```


## 16. Checklist bàn giao và bước tiếp theo

- [ ] PO/lead xác nhận decision log và scope S0; đội agent ở mục 12.2 rà lại các mục phụ thuộc lẫn nhau và thống nhất hợp đồng dữ liệu cho tuần đầu.
- [ ] Chốt scenario seed, game engine contract, source folder/repo, toolchain và test fixtures.
- [ ] Xây headless engine trước, đảm bảo không sinh tiền/hàng và kết quả deterministic.
- [ ] Nghiệm thu một tuần thật theo mục 12.3 trước khi đóng mốc bản chơi thử.
- [ ] First playable 12 vòng; xác nhận 30s có đủ 3–5 quyết định có ý nghĩa.
- [ ] Shop/ghép sao/đổi vendor/slot/feature gating hoạt động đúng; sau đó mở catalog đầy đủ.
- [ ] Thẻ đối kháng từ tuần 8, thiên tai, bảo hiểm, kênh online: qua A01–A06, N01–N04, O01–O05 và thí nghiệm B-8…B-10; không triển khai PvP người thật trong MVP.
- [x] PO duyệt các thay đổi của v1.3 (26/11/2026): luật sao theo lần mua, giá nâng cấp 2×/3×, vòng mở 3★, thẻ đối kháng từ tuần 8 và dải phòng thủ công khai, kênh online và gate D2C, thiên tai và bảo hiểm, công nghệ ghi tài sản, đội hình và lịch 5 ngày.
- [ ] Trước khi phát hành ra ngoài: ý kiến pháp lý về tên vendor thật đi cùng thẻ đối kháng (Q20).
- [ ] Playtest, benchmark, QA, release review (kể cả tên thương hiệu); đánh dấu rõ mọi feature chưa nghiệm thu.

- [ ] Qua M00–M12, xác nhận đủ tiền/vòng để mở chuỗi, thử chuyển ngành và hoàn vốn theo nhiều seed.
- [ ] Đối chiếu chỉ số ngành/kênh với tập dữ liệu độc lập cùng phạm vi và hoàn thành playtest.

**Trạng thái bản bàn giao v1.3 Final.** PO đã duyệt toàn bộ thay đổi ngày 26/11/2026; tài liệu này là nguồn chuẩn cho D1. Đã đối chiếu nguồn ở mục 4.10, kiểm thử phép phân bổ, phép tính tài chính và thời gian chờ đủ ba hệ thống 2★ trong shop ở mục 4.11, gồm lần chạy lại theo luật nâng sao mới. Kinh tế thẻ đối kháng (7.6), ví dụ đơn online (4.12) và tần suất thiên tai (8.4) mới là phép tính tay trên giả định, chưa qua mô phỏng. YAML, 20 mã ngành, 20 family công nghệ, 76 SKU công nghệ và 28 mốc vendor đã được kiểm tra tĩnh. Dữ liệu bán lẻ chi tiết từng SKU, tham số hành vi, độ cân bằng toàn trận, hiệu năng engine và UX vẫn cần kiểm chứng theo milestone.
