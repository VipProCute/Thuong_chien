# Thương Chiến Online

Thương Chiến Online là game quản lý doanh nghiệp phân phối hàng tiêu dùng ở thành phố An Phú, chạy trên web (máy tính và điện thoại). Bạn chọn khu và ngành, đặt giá, đặt hàng, thuê nhân sự, rồi xem bảy ngày bán hàng diễn ra mỗi tuần. Một trận kéo dài 12 tuần, có mùa vụ và sự kiện thị trường: PvE gồm 1 người chơi và 3 NPC; PvP gồm 2–8 người, NPC lấp các ghế trống. PvP đã được triển khai; xem [trạng thái dự án](docs/PROGRESS.md) về nghiệm thu và các việc còn lại. Đăng nhập email đã có nhưng không bắt buộc để chơi. Phạm vi M1 ở [PLAN-M1](docs/PLAN-M1.md); các phần như cửa hàng công nghệ, bán lẻ, kênh online, thiên tai để sau M1.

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
- `?signin=1` — đăng nhập bằng liên kết email (không bắt buộc để chơi); liên kết phải được xác nhận trong cùng trình duyệt đã yêu cầu.
- `?tester=1` — công cụ kiểm thử; API cần `--dev-tools` hoặc `TC_DEV_TOOLS=1`. Lệnh `npm run dev:server` đã truyền `--dev-tools`.

Bản mẫu thiết kế (mockup HTML/CSS) chạy riêng bằng `npx vite docs/design --port 5199`, rồi mở http://localhost:5199.

## Biến môi trường máy chủ

| Biến | Công dụng |
|---|---|
| `PORT` | Cổng API; mặc định `8787`. |
| `HOST` | Địa chỉ lắng nghe; mặc định `127.0.0.1`. |
| `TC_DB_PATH` | Đường dẫn SQLite; mặc định `server/data/game.sqlite` khi không dùng PostgreSQL. |
| `DATABASE_URL` | Chuỗi kết nối PostgreSQL; khi có, máy chủ dùng PostgreSQL thay SQLite. |
| `TC_ALLOWED_ORIGINS` | Danh sách origin được phép, phân cách bằng dấu phẩy; mặc định là localhost cổng 5173 khi phát triển, rỗng trong production. |
| `TC_DEV_TOOLS` | Đặt `1` để bật API công cụ kiểm thử; mặc định tắt. |
| `RESEND_API_KEY` | Khóa API Resend cho bộ gửi email đăng nhập; bắt buộc trong production. |
| `MAIL_FROM` | Địa chỉ gửi email được Resend cho phép; bắt buộc trong production. |
| `TC_PUBLIC_URL` | Origin HTTPS công khai của web app, dùng tạo liên kết đăng nhập; bắt buộc trong production. |
| `NODE_ENV` | `production` thay đổi cấu hình bảo mật và mặc định origin; xem hướng dẫn triển khai. |

Không bật dev tools trên môi trường production; xem [hướng dẫn triển khai](docs/DEPLOY.md) để cấu hình email và các biến trên.

## Kiểm thử

- `npm test` — chạy test của tất cả workspace.
- `npm test -w <pkg>` — chạy test của một workspace, ví dụ `npm test -w server`.
- `npm run experiment -w packages/test-harness -- <name>` — chạy thí nghiệm, ví dụ `price-response`.
- `npm run typecheck` — kiểm tra kiểu TypeScript ở mọi workspace.
- `node packages/test-harness/src/cli.ts --seed 1 --weeks 12` — chạy headless 12 tuần với seed 1.
- `npm run sweep -w packages/test-harness` — chạy 1000 seed, mỗi seed 12 tuần (cổng kiểm tra CLI của M1).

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
