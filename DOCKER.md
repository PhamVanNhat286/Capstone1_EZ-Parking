# 🚀 Hướng dẫn chạy EZ-Space bằng Docker

## Yêu cầu
- [Docker Desktop](https://www.docker.com/products/docker-desktop/) đã được cài đặt và đang chạy
- **PostgreSQL 16** đang chạy trên máy chủ (cổng `5432`) và đã nạp `database/schema.sql` + `database/seed.sql` vào database `ez_space`
- File `.env` tại thư mục gốc đã được cấu hình (copy từ `.env.example`)

---

## ⚡ Chạy nhanh (3 lệnh)

```bash
# 1. Vào thư mục dự án
cd EZ-Space-Smart-Parking

# 2. Copy file env (nếu chưa có) và cập nhật DB_PASSWORD / các key tùy chọn
cp .env.example .env

# 3. Build và chạy tất cả 4 containers
docker compose up -d --build
```

Sau khi chạy xong, truy cập:

| Service | Container | URL |
|---|---|---|
| 🌐 Customer App (Tài xế) | `ezspace-frontend` | http://localhost:3000 |
| 🏢 Partner Portal (Chủ bãi) | `ezspace-partner-frontend` | http://localhost:3001 |
| 🛡️ Admin & SSO Portal | `ezspace-admin` | http://localhost:3002 |
| ⚙️ Core Backend API | `ezspace-backend` | http://localhost:5000/api/health |
| 🗄️ PostgreSQL 16 (Host) | Host machine | `host.docker.internal:5432` |

---

## 🏗️ Kiến trúc Docker

```text
docker-compose.yml
├── ⚙️  backend           (Express + Node.js)           → port 5000
├── 🌐  frontend          (Next.js Customer App)        → port 3000
├── 🏢  partner-frontend  (Next.js Partner Portal)      → port 3001
└── 🛡️  admin             (Admin API :8000 + UI :3002)  → port 3002
         ↓ (host.docker.internal:5432)
    🗄️  PostgreSQL 16 trên máy chủ (database: ez_space)
```

**Thứ tự khởi động:**
1. `backend` kết nối PostgreSQL trên máy chủ và chờ healthy (`/api/health`).
2. `frontend` và `partner-frontend` khởi động sau khi `backend` healthy.
3. `admin` chạy song song Admin Backend (`127.0.0.1:8000`) và Admin Frontend (`0.0.0.0:3002`).

---

## 📋 Các lệnh thường dùng

```bash
# Xem trạng thái containers
docker compose ps

# Xem logs realtime tất cả services
docker compose logs -f

# Xem logs từng service
docker compose logs -f backend
docker compose logs -f frontend
docker compose logs -f partner-frontend
docker compose logs -f admin

# Dừng tất cả containers
docker compose down

# Rebuild sau khi thay đổi code
docker compose up -d --build

# Rebuild riêng một service
docker compose build backend
docker compose up -d backend
```

---

## 🔧 Cấu hình môi trường (`.env` tại thư mục gốc)

```env
# PostgreSQL trên máy chủ
DB_PORT=5432
DB_USER=postgres
DB_PASSWORD=postgres
DB_NAME=ez_space

# Backends & Shared SSO Secret
PORT=5000
ADMIN_PORT=8000
JWT_SECRET=ezspace_jwt_secret_capstone_2026

# URLs
FRONTEND_URL=http://localhost:3000
NEXT_PUBLIC_API_URL=http://localhost:5000/api
NEXT_PUBLIC_PARTNER_ORIGIN=http://localhost:3001
NEXT_PUBLIC_ADMIN_ORIGIN=http://localhost:3002

# Tùy chọn: Google Gemini AI & Email OTP
GEMINI_API_KEY=your_gemini_api_key_here
GEMINI_MODEL=gemini-2.5-flash-lite
GMAIL_USER=
GMAIL_APP_PASSWORD=
```

---

## 🐛 Xử lý lỗi thường gặp

### Port đã bị chiếm
```bash
netstat -ano | findstr :3000
netstat -ano | findstr :3001
netstat -ano | findstr :3002
netstat -ano | findstr :5000
```

### Container không kết nối được PostgreSQL trên máy chủ
- Đảm bảo dịch vụ PostgreSQL đang chạy trên cổng `5432` và cho phép kết nối từ `host.docker.internal` (kiểm tra `postgresql.conf` `listen_addresses = '*'` và `pg_hba.conf`).
- Kiểm tra lại `DB_USER`, `DB_PASSWORD`, `DB_NAME=ez_space` trong file `.env`.
