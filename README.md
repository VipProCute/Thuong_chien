# Thương Chiến Online

Thương Chiến Online là game quản lý doanh nghiệp phân phối hàng tiêu dùng ở thành phố An Phú, chạy trên web (máy tính và điện thoại). Bạn chọn khu và ngành, đặt giá, đặt hàng, thuê nhân sự, rồi xem bảy ngày bán hàng diễn ra mỗi tuần. Các màn hình điều hành là **DMS, ERP và HRMS**. Đăng nhập bằng Google đã có nhưng không bắt buộc để chơi.

## Phạm vi Beta và trạng thái tích hợp

Mục tiêu phát hành là **52 tuần cho cả PvE và PvP**, **5 khu vực, 20 ngành** trên một bản đồ An Phú; PvE có **1 người + 7 NPC**, PvP có tối đa 8 người và NPC lấp ghế trống. Beta gồm cửa hàng công nghệ (shop, sao, nhà cung cấp, bench/equipment), kênh GT/chuỗi riêng/online, rủi ro–bảo hiểm và chuyển ngành. **12 tuần chỉ còn là định dạng kiểm thử nhanh**, không phải định dạng phát hành hay lựa chọn trong setup của người chơi.

**Beta đang tích hợp, chưa được nghiệm thu để phát hành.** Đối chiếu [PROGRESS — “Not wired yet”](docs/PROGRESS.md), [PLAN-BETA §1](docs/PLAN-BETA.md#1-release-boundary-and-present-state) và [quyết định Beta](docs/content-beta/decisions.md) trước khi tổ chức chơi thử. Không coi mockup hoặc UI chạy bằng fixture là tính năng đã hoạt động với server.

| Phần | Đã có / giới hạn hiện tại |
|---|---|
| Vòng trận, nội dung, thị trường, điểm | Engine/harness/server hỗ trợ 12/26/52 tuần; nội dung `an-phu-beta` có 5 vùng, 20 ngành, 60 hàng hóa và lịch 52 tuần. Market `logit-v3`, bộ nhớ pantry và chấm điểm cuối trận đã có; nghiệm thu đầy đủ vẫn còn. |
| Công nghệ | Shop/bench/equipment/upkeep đã nối vào vòng engine (T220). Hiệu ứng vận hành còn chờ T240; DTO/persistence/UI shop–board còn trong chuỗi tích hợp T221/T222/T223. Chưa hứa mua trên web là có toàn bộ hiệu ứng. |
| Kênh và rủi ro | Các module thuần cho bán lẻ/online/địa điểm, thẻ gián đoạn, phòng vệ, sự cố cyber trừu tượng, thiên tai và bảo hiểm đã có ở engine; chưa phải luồng web hoàn chỉnh (T240/T241/T242 và UI). Không có hành động mạng thật. |
| Dữ liệu và chuyển ngành | DWH/BI/Forecast và chuyển ngành có module hoặc UI fixture; còn chờ nối vòng trận, DTO và UI thực. Không coi dự báo là biết trước RNG. |
| Số ghế và NPC | Beta cần 8 công ty, 7 hồ sơ NPC khác nhau. Luồng tạo PvE và `runMatch` hiện vẫn khởi tạo 1 người + 3 NPC; preset không tự thêm ghế. Chính sách NPC dùng shop/kênh/rủi ro/chuyển ngành còn cần tích hợp. |
| Web | Luồng M1/PvP, đăng nhập và tiếp tục trận đã có; setup/lịch/tổng kết Beta và các panel mới chưa đồng nghĩa đã nối dữ liệu thật. Cần nghiệm thu desktop/mobile và 52 tuần. |

Điểm Beta dùng trọng số **45% vốn chủ sở hữu + 30% lợi nhuận lũy kế + 15% thị phần + 10% sức chống chịu**, hiển thị trên thang **0–200**. Thị phần chấm điểm là trung bình bốn tuần cuối, mẫu số gồm bán ra toàn bản đồ kể cả nguồn cung địa phương; không chỉ là thị phần tuần 52. Mục tiêu chuẩn hóa hiện là giả định chờ cân bằng. Xem [ENGINE-INTEGRATION](docs/ENGINE-INTEGRATION.md#final-scoring-t271).

[M1](docs/PLAN-M1.md) và [checklist M1](docs/ACCEPTANCE.md) được giữ để hồi quy; phần “ngoài M1” không còn có nghĩa là ngoài Beta.

## Yêu cầu

- Node.js 25 (project chạy TypeScript trực tiếp bằng Node).
- npm (đi kèm Node.js).

## Cài đặt

```sh
npm install
```

## Chạy game

Mở hai terminal ở thư mục gốc:

1. `npm run dev:server` — API chạy ở cổng 8787.
2. `npm run dev:web` — giao diện web chạy ở cổng 5173.

Sau đó mở http://localhost:5173/ để vào trang chủ. Từ đây chọn **Tiếp tục** ở trận đã lưu, bắt đầu PvE, vào phòng PvP hoặc đăng nhập; hoặc dùng:

- `?pve=1` — tạo trận PvE.
- `?pvp=1` — vào phòng chơi PvP.
- `?signin=1` — đăng nhập bằng Google (không bắt buộc để chơi).
- `?tester=1` — công cụ kiểm thử; API cần `--dev-tools` hoặc `TC_DEV_TOOLS=1`. Lệnh `npm run dev:server` đã truyền `--dev-tools`.

Bản mẫu thiết kế (mockup HTML/CSS) chạy riêng bằng `npx vite docs/design --port 5199`, rồi mở http://localhost:5199.

## Biến môi trường máy chủ

| Biến | Công dụng |
|---|---|
| `PORT` | Cổng API; mặc định `8787`. |
| `HOST` | Địa chỉ lắng nghe; mặc định `127.0.0.1`. |
| `TC_DB_PATH` | Đường dẫn SQLite; mặc định `server/data/game.sqlite` khi không dùng PostgreSQL. |
| `DATABASE_URL` | Bắt buộc trong production; thiếu/rỗng thì máy chủ từ chối khởi động, không chuyển sang SQLite. Trên Render Free dùng Neon vùng Singapore, bật Connection pooling và giữ `sslmode=require`, ví dụ giả `postgresql://USER:PASSWORD@ep-EXAMPLE-pooler.ap-southeast-1.aws.neon.tech/neondb?sslmode=require`. Khóa ghi `pg_advisory_xact_lock` tương thích pooler giao dịch. |
| `TC_ALLOWED_ORIGINS` | Danh sách origin được phép, phân cách bằng dấu phẩy; mặc định là localhost cổng 5173 khi phát triển, rỗng trong production. |
| `TC_DEV_TOOLS` | Đặt `1` để bật API công cụ kiểm thử; mặc định tắt. |
| `GOOGLE_CLIENT_ID` | OAuth client ID loại **Web application** từ Google Cloud. Đăng nhập tắt nếu cả ID và secret đều không có (kể cả khi có `TC_PUBLIC_URL`); chỉ có một trong hai thì máy chủ từ chối khởi động. |
| `GOOGLE_CLIENT_SECRET` | Secret của cùng OAuth client; lưu bí mật trên Render, không đưa vào mã nguồn/frontend. Google consent ở trạng thái **Testing** cần thêm tài khoản thử vào **Test users**. |
| `TC_PUBLIC_URL` | Origin HTTPS công khai của chính web/API, không có đường dẫn, thông tin đăng nhập, query, fragment hay dấu `/` cuối; bắt buộc trong production, kể cả khi tắt Google. Authorized redirect URI trong Google Cloud phải khớp chính xác `<TC_PUBLIC_URL>/api/auth/google/callback`. Biến này còn dùng cho origin và chức năng production khác; có biến này riêng không bật đăng nhập. |
| `NODE_ENV` | `production` thay đổi cấu hình bảo mật và mặc định origin; xem hướng dẫn triển khai. |

Không bật dev tools trên môi trường production; xem [hướng dẫn triển khai](docs/DEPLOY.md) để cấu hình đăng nhập Google, Neon và các biến trên.

Xem [runbook phát hành](docs/RUNBOOK.md) để chuẩn bị Render, sao lưu và diễn tập staging.

## Kiểm thử và thí nghiệm

- `npm test -w <pkg>` — chạy test workspace bị ảnh hưởng, ví dụ `npm test -w server`.
- `npm run typecheck -w <pkg>` — kiểm tra kiểu của workspace đó.
- `node packages/test-harness/src/cli.ts --seed 1 --weeks 12` — smoke headless M1, seed 1; không tự chọn nội dung/preset Beta.
- [ACCEPTANCE](docs/ACCEPTANCE.md) — checklist M1 và checklist Beta **chưa thực hiện**, không phải chứng nhận PASS.

**Các lượt nặng do coordinator chạy trên Modal, không chạy trên máy người dùng**: full harness, slow suite, sweep 1000 seed, cân bằng và tune NPC. Runner [scripts/modal/tune_npc.py](scripts/modal/tune_npc.py) gửi `git archive $TC_REF` (mặc định `HEAD`), **không gửi working tree**. Coordinator chọn ref đã duyệt, nhãn riêng và ngân sách trong phần credit còn lại; trần mỗi lượt là 25 USD, tổng không vượt credit 30 USD/tháng.

Ví dụ cho coordinator, thay `REVIEWED_REF` bằng ref đã kiểm tra (lệnh này tạo lượt chạy có tính phí):

```sh
TC_REF=REVIEWED_REF python -m modal run --detach scripts/modal/tune_npc.py --label long-run-baseline --cmd "npm run experiment -w packages/test-harness -- long-run --seeds 10" --cores 4 --budget-usd 1
```

`long-run` mặc định 52 tuần, 10 seed, bật sự kiện; báo diễn biến lượng bán, doanh thu, tồn kho, tiền và dấu hiệu phá sản theo các khối bốn tuần. **Đây vẫn là đối chứng M1 (`an-phu-m1`, `logit-v2`, `utility-v1`, 1+3 công ty), không phải nghiệm thu toàn bộ Beta.** CSV/manifest ở `packages/test-harness/results/long-run/`; trên Modal, kết quả nằm trong volume `tc-tune-npc` dưới `results/long-run/`, log là `run-<sha>-<label>.log`. Xem [TEACHING](docs/TEACHING.md) để tải và diễn giải kết quả.

Harness có preset Beta opt-in, xuất từ `@tc/test-harness`:

```ts
import { loadContent } from '@tc/content'
import { BETA_PRESET, betaContent, runMatch } from '@tc/test-harness'

const result = runMatch({ seed: 1, content: betaContent(loadContent('an-phu-beta')), ...BETA_PRESET })
```

Đây là ví dụ API cho mã nghiên cứu trong workspace, không phải lệnh CLI; các lượt nặng vẫn qua Modal. `BETA_PRESET` đặt `weeks: 52`, `model: 'logit-v3'`, `npc: 'utility-v2'`, `events: 'on'`, `stateRules: 'v2'`, `capacityRule: 'neutral'`, `priceMath: 'integer'`; `betaContent` giữ mục tiêu chấm điểm có sẵn hoặc thêm mục tiêu tạm. Preset không tự đổi nội dung, tạo 7 NPC hay nối các module đang thiếu. Giữ mặc định thí nghiệm lịch sử để đối chiếu M1; không áp preset ngầm lên save cũ.

## Cấu trúc repo

- `apps/web` — giao diện web (React + Vite).
- `server` — API (Fastify).
- `packages/contracts` — schema dùng chung (zod) cho API và engine.
- `packages/sim-core` — engine mô phỏng thuần, xác định theo seed.
- `packages/content` — dữ liệu kịch bản (bản đồ An Phú, khu vực, sản phẩm, nhu cầu ẩn của khách); client chỉ nhận phần công khai qua `publicContent()`.
- `packages/ui` — thành phần giao diện và stylesheet dùng chung.
- `packages/test-harness` — trận headless, kiểm tra bất biến và thí nghiệm kinh tế.
- `docs/design` — mockup HTML/CSS của các màn hình.
- `docs/tasks` — brief của từng task (`Txx-*.md`).
- `docs/prs` — mô tả PR local của từng task.
- `docs/reviews` — báo cáo đánh giá, ví dụ `economy-m1.md`.

Tài liệu: [thiết kế đầy đủ](docs/Thuong_Chien_Online_GDD_TDD_v1.3_Final.md) · [triển khai](docs/DEPLOY.md) · [kiểm thử tải](docs/LOAD-TEST.md) · [giảng dạy và nghiên cứu](docs/TEACHING.md) · [kế hoạch PvP](docs/PLAN-PVP.md) · [trạng thái dự án](docs/PROGRESS.md).

## Cách làm việc

- `docs/PROGRESS.md` — trạng thái dự án và việc tiếp theo. Đọc file này đầu tiên mỗi khi bắt đầu phiên làm việc.
- `docs/WORKFLOW.md` — quy trình: mỗi task là một nhánh `task/Txx-*` và một PR local (merge `--no-ff`). Repo chưa có remote, chưa push.
- `AGENTS.md` — quy tắc cho coding agent: phạm vi, quyền sở hữu thư mục, test, phong cách code.
