# EduTrack

Ứng dụng demo quản lý lớp học và tiến độ học viên. Vite build frontend, FastAPI phục vụ cả giao diện và API, còn SQLite lưu dữ liệu. Giao diện trên Render gọi `/api` cùng origin.

## Chạy thử

Cần Node.js 22 và Python 3.12. Chạy từ thư mục gốc của repo trên macOS hoặc Linux.

```sh
npm ci
npm run build
python3.12 -m venv .venv
.venv/bin/python -m pip install -r backend/requirements.txt
.venv/bin/python -m uvicorn main:app --app-dir backend --host 127.0.0.1 --port 8000
```

Mở [http://127.0.0.1:8000](http://127.0.0.1:8000). Trên Windows có thể chạy `start_project.bat` để khởi động frontend và backend riêng cho phát triển.

FastAPI tự tạo schema và nạp dữ liệu mẫu vào SQLite ở lần chạy đầu. Frontend và SQLite dùng chung dữ liệu mẫu về tài khoản demo, học viên, lớp học, ghi danh, lịch học và điểm danh từ `shared/demo-roster.json`. Màn hình Điểm danh đọc và ghi qua API.

Mặc định SQLite lưu vào `backend/edutrack.db`. Để mở một bản sao SQLite đã có trong môi trường riêng, đặt `EDUTRACK_DB_PATH` thành đường dẫn đến bản sao trước khi khởi động. Giữ bản gốc để sao lưu trước khi FastAPI cập nhật schema.

## Deploy lên Render

- **Dịch vụ hiện có**. Mở Web Service `edutrack`, chọn repo `HoangMinhTrong/Capp`, nhánh `main`, runtime Docker và bật Auto-Deploy. Health check dùng `/api/health`.
- **Dịch vụ mới**. Trong Render Dashboard chọn **New → Blueprint**, kết nối repo `HoangMinhTrong/Capp` và triển khai theo `render.yaml` ở nhánh `main`.
- Kiểm tra `/api/health` sau deploy. Trường `revision` trả về commit đang chạy trên Render.

Blueprint dùng gói Free cho bản demo. SQLite tạo lại dữ liệu mẫu khi máy chủ khởi động với filesystem mới, chẳng hạn sau một lần redeploy hoặc spin down. Để giữ thay đổi SQLite qua các lần deploy, dùng dịch vụ trả phí có persistent disk gắn tại `/app/storage` và giữ `EDUTRACK_DB_PATH=/app/storage/edutrack.db`. Nếu dùng Blueprint để quản lý dịch vụ trả phí, đặt plan và disk trong Blueprint trước khi đồng bộ cấu hình. [Render Blueprints](https://render.com/docs/infrastructure-as-code) · [Render Free](https://render.com/docs/free) · [Persistent disks](https://render.com/docs/disks)

Dùng dữ liệu mẫu cho demo công khai. Ứng dụng hiện dùng đăng nhập demo ở trình duyệt và cần xác thực, phân quyền ở API trước khi lưu dữ liệu thật.
