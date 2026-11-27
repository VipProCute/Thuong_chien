# Thương Chiến Online

Thương Chiến Online là game quản lý doanh nghiệp phân phối hàng tiêu dùng ở thành phố An Phú, chạy trên web (máy tính và điện thoại). Bạn chọn khu và ngành, đặt giá, đặt hàng, thuê nhân sự, rồi xem bảy ngày bán hàng diễn ra mỗi tuần, cạnh tranh với doanh nghiệp do máy điều khiển. Milestone hiện tại là **M1**: một tuần chơi trọn vẹn trên web, và 12 tuần chạy headless với 1 người chơi cùng 3 NPC (phạm vi chi tiết trong `docs/PLAN-M1.md`). Các phần như cửa hàng công nghệ, bán lẻ, kênh online, thiên tai để sau M1.

## Yêu cầu

- Node.js 25 trở lên (project chạy TypeScript trực tiếp bằng Node).
- npm (đi kèm Node.js).

## Cài đặt

```sh
npm install
```

## Chạy game

Mở hai terminal ở thư mục gốc:

1. `npm run dev:server` — API chạy ở cổng 8787.
2. `npm run dev:web` — giao diện web chạy ở cổng 5173.

Sau đó mở http://localhost:5173. Một trận mới sẽ được tạo tự động.

Bản mẫu thiết kế (mockup HTML/CSS) chạy riêng bằng:

```sh
npx vite docs/design --port 5199
```

rồi mở http://localhost:5199.

## Kiểm thử

- `npm test` — chạy test của tất cả workspace.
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

Tài liệu thiết kế đầy đủ: `docs/Thuong_Chien_Online_GDD_TDD_v1.3_Final.md`.

## Cách làm việc

- `docs/PROGRESS.md` — trạng thái dự án và việc tiếp theo. Đọc file này đầu tiên mỗi khi bắt đầu phiên làm việc.
- `docs/WORKFLOW.md` — quy trình: mỗi task là một nhánh `task/Txx-*` và một PR local (merge `--no-ff`). Repo chưa có remote, chưa push.
- `AGENTS.md` — quy tắc cho coding agent: phạm vi, quyền sở hữu thư mục, test, phong cách code.
