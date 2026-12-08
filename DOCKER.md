# Hướng dẫn chạy EZ-Space Admin bằng Docker

## 1. Cấu hình biến môi trường

Tạo file `.env` trong thư mục `admin/` (cùng cấp với `docker-compose.yml`) nếu dùng mật khẩu PostgreSQL hoặc `JWT_SECRET` khác mặc định:

```env
DB_HOST=host.docker.internal
DB_PORT=5432
DB_USER=postgres
DB_PASSWORD=your_postgres_password
DB_NAME=ez_space
JWT_SECRET=your_shared_jwt_secret
NEXT_PUBLIC_PARTNER_ORIGIN=http://localhost:3001
```

*(Đảm bảo `JWT_SECRET` khớp với `backend/.env` của User/Partner để đăng nhập chéo Admin ↔ Partner hoạt động.)*

---

## 2. Chế độ A — Dùng PostgreSQL đang chạy sẵn trên máy (Khuyên dùng)

Phù hợp khi chạy chung 1 database `ez_space` với User và Partner:

```powershell
cd D:\HocTap\EZ-Space\Capstone1_EZ-Parking2\EZ-Space-Admin\admin
docker compose up -d --build
```

- Truy cập Admin Portal tại: `http://localhost:3002`
- Express Backend chạy nội bộ trên `127.0.0.1:8000` bên trong container và được Next.js proxy qua `/api/*`.

---

## 3. Chế độ B — Chạy độc lập kèm container PostgreSQL 16 (`with-db`)

Phù hợp khi mang sang máy mới chưa cài PostgreSQL (khi chạy, nhớ đặt `DB_HOST=postgres` trong `admin/.env`):

```powershell
cd D:\HocTap\EZ-Space\Capstone1_EZ-Parking2\EZ-Space-Admin\admin
docker compose --profile with-db up -d --build
```

Database mới sẽ tự khởi tạo từ `sql/schema.sql` và `sql/seed.sql`.

---

## 4. Các lệnh thường dùng

```powershell
# Xem trạng thái & log
docker compose ps
docker compose logs -f admin

# Dừng container
docker compose down

# Dừng và xóa dữ liệu PostgreSQL (khi dùng profile with-db)
docker compose --profile with-db down -v
```

