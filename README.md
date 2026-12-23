# EZ-Space 🅿️

**Nền tảng tìm kiếm chỗ đỗ xe thông minh và tối ưu công suất bãi xe**
*A Smart Parking Space Search and Capacity Optimization Platform*

![Trạng thái](https://img.shields.io/badge/trạng_thái-hoàn_thiện_bảo_vệ-brightgreen)
![Loại](https://img.shields.io/badge/đồ_án-Capstone_Project_1-blue)
![Frontend](https://img.shields.io/badge/frontend-Next.js_+_Tailwind_CSS-black)
![Backend](https://img.shields.io/badge/backend-Node.js_+_Express_+_TypeScript-339933)
![Database](https://img.shields.io/badge/database-PostgreSQL_16-4169E1)

> Đồ án **Capstone Project 1 (CMU-SE 450)**, Khoa Quốc tế, Đại học Duy Tân.
> Nhóm **C1SE.78** • Thời gian thực hiện: 21/08/2026 – 06/12/2026 (15 tuần).

---

## 📌 Giới thiệu

**EZ-Space** là nền tảng đặt chỗ đỗ xe và quản lý vận hành bãi xe theo mô hình **multi-tenant**, hoàn toàn bằng phần mềm. Hệ thống kết nối **tài xế**, **chủ bãi xe (Partner)** và **quản trị viên (Admin)** trên cùng một nền tảng PostgreSQL tập trung:

- **Tài xế (Customer App)** tìm bãi gần mình theo GPS, xem sơ đồ ô đỗ 2D theo thời gian thực, giữ chỗ, thanh toán cọc (Ví EZ-Space / VNPay Sandbox / Chuyển khoản VietQR SePay), nhận **mã QR** vào/ra bãi và trò chuyện với **Trợ lý AI**.
- **Chủ bãi (Partner Portal)** quản lý nhiều bãi, dựng sơ đồ ô đỗ 2D, cấu hình bảng giá linh hoạt, quét vé tại Gate Kiosk và theo dõi doanh thu thực thu (95% sau phí nền tảng).
- **Quản trị viên (Admin Portal)** duyệt bãi xe mới, quản lý tài khoản người dùng, đối soát hoàn cọc, theo dõi nhật ký hệ thống và doanh thu nền tảng (5%).

## 🎯 Vấn đề và giải pháp

| Vấn đề thực tế | Cách EZ-Space giải quyết |
| --- | --- |
| Không biết bãi còn chỗ hay không, phải chạy vòng tìm chỗ 15–30 phút | Hiển thị bãi và sơ đồ ô 2D thời gian thực theo màu: 🟢 Trống • 🟡 Đang giữ • 🔴 Đã kín |
| Hai người cùng giành một ô đỗ | Giao dịch PostgreSQL kèm khóa mức dòng (**Row-Level Lock `SELECT ... FOR UPDATE`**) và kiểm tra chồng lấn khung giờ, trả lỗi `409 Conflict` khi tranh chấp |
| Đặt rồi không đến (no-show) | Worker nền tự hủy giữ chỗ sau **10 phút** nếu chưa trả cọc; tự phạt mất cọc (`forfeited`) và giải phóng ô nếu quá **20 phút** sau giờ vào không đến bãi |
| Soát vé thủ công gây ùn tắc cổng | Vé QR điện tử kèm trạm Gate Kiosk quét vào/ra, tự tính thời gian đỗ và tất toán phần chênh lệch |
| Hoàn tiền & đối soát phức tạp | Tích hợp **Ví EZ-Space** (tự động hoàn cọc khi hủy trong thời gian quy định, hỗ trợ liên kết tài khoản ngân hàng & rút tiền) |
| Chủ bãi khó theo dõi doanh thu nhiều bãi | Bảng điều khiển Partner & Admin thống kê công suất, phiên đỗ và báo cáo doanh thu xuất CSV |

## ✨ Tính năng chính

### Tài xế (Customer App — Port `3000`)
- Đăng ký / đăng nhập bằng Email hoặc SĐT (xác thực JWT, OTP qua Gmail SMTP cho đăng ký & quên mật khẩu)
- Quản lý hồ sơ cá nhân, danh sách xe (biển số, loại xe: `Sedan`, `SUV`, `EV` kèm dáng xe điện)
- Tìm bãi theo từ khóa, quận, khoảng cách GPS thực tế (Haversine); lọc theo loại xe và chỗ trống
- Xem sơ đồ ô đỗ 2D thời gian thực, gợi ý ô phù hợp theo luật (rule-based), xem lịch khung giờ đã đặt của từng ô
- Giữ ô 10 phút, thanh toán cọc **50.000đ** qua **Ví EZ-Space**, **VNPay Sandbox** hoặc **Chuyển khoản ngân hàng (VietQR / SePay Webhook)**
- Vé QR điện tử, chỉ đường Google Maps, hủy đặt chỗ hoàn cọc về Ví EZ-Space, liên kết ngân hàng & rút tiền, xem lịch sử chi tiết
- **Trợ lý AI (Google Gemini)**: hỏi đáp bằng ngôn ngữ tự nhiên kết hợp GPS và dữ liệu chỗ trống thời gian thực từ PostgreSQL, đồng bộ lịch sử chat đa thiết bị

### Quản lý bãi (Partner Portal)
- Quản lý thông tin bãi xe, sức chứa, sơ đồ lưới ô đỗ 2D (`standard`, `large`, `ev_charging`, `disabled`)
- Thiết lập bảng giá theo khung giờ, phụ thu và thời gian hiệu lực
- Gate Kiosk: quét mã QR / nhập mã vé xác nhận xe vào/ra, tự tính phí đỗ và phí quá giờ
- Báo cáo doanh thu theo ngày/tháng/năm, biểu đồ trực quan, xuất CSV và nhật ký thao tác

### Quản trị hệ thống (Admin Portal)
- Quản lý tài khoản người dùng (kích hoạt / khóa tài khoản) và duyệt bãi xe mới đăng ký
- Đối soát yêu cầu hoàn cọc thủ công, giám sát nhật ký hệ thống (`audit_logs`) và doanh thu nền tảng
- Endpoint quản trị Cron & mô phỏng hết hạn (`POST /api/cron/simulate-expire`, bảo vệ RBAC chỉ dành cho `admin`) phục vụ kiểm thử và bảo vệ đồ án

## 🔄 Luồng đặt chỗ của khách hàng

```
Đăng nhập → Tìm bãi (hoặc hỏi AI) → Xem sơ đồ 2D → Chọn khung giờ → Giữ chỗ (10p) → Thanh toán cọc (50.000đ) → Vé QR → Quét vào/ra Kiosk
```

**Quy tắc nghiệp vụ chính:**

- **Giữ chỗ tạm thời**: **10 phút** để hoàn tất thanh toán cọc (`50.000đ`)
- **Khung giờ vào bãi**: Cho phép quét QR từ **20 phút trước** đến **20 phút sau** giờ vào đã đặt; quá hạn không đến bãi sẽ chuyển `forfeited`, mất cọc và tự nhả ô trống
- **Chính sách hủy & hoàn cọc**: Hủy đúng điều kiện hoàn **100% tiền cọc** về Ví EZ-Space; có thể dùng số dư ví cho lần đặt sau hoặc rút về tài khoản ngân hàng đã liên kết

## 🏗️ Kiến trúc và công nghệ

| Thành phần | Công nghệ thực tế |
| --- | --- |
| Giao diện khách hàng (Customer App) | Next.js (App Router, React, TypeScript), Tailwind CSS, Zustand |
| Giao diện Chủ bãi & Quản trị (Partner / Admin) | Next.js (App Router, TypeScript), Tailwind CSS |
| Backend REST API | Node.js, Express 5, TypeScript |
| Cơ sở dữ liệu & Chống đặt trùng | PostgreSQL 16 (19 bảng chuẩn, 13 Enums, Row-Level Lock `SELECT ... FOR UPDATE`) |
| Tác vụ nền (giải phóng giữ chỗ & phạt no-show) | Node.js Background Expiration Worker (`expiration.worker.ts`, chu kỳ 15 giây) |
| Thanh toán & Ví | Ví EZ-Space, VNPay Sandbox (HMAC-SHA512 IPN), Chuyển khoản VietQR (SePay Webhook) |
| Trợ lý hội thoại AI | Google Gemini API (`@google/genai`) đọc dữ liệu bãi xe thời gian thực từ PostgreSQL |
| Gửi Email OTP | Nodemailer (Gmail SMTP) |
| Đóng gói & Kiểm thử API | Docker, Docker Compose, Postman Collection |

**Yêu cầu phi chức năng tiêu biểu:** chống đặt trùng ô khi có tranh chấp đồng thời bằng giao dịch nguyên tử PostgreSQL; băm mật khẩu `bcryptjs`, xác thực `JWT` kèm phân quyền `RBAC` (`customer`, `manager`, `admin`); xác thực chữ ký callback thanh toán; giao diện responsive tối ưu cho di động.

## 📦 Phạm vi

**Trong phạm vi:** ứng dụng web responsive cho khách hàng; cổng quản lý bãi (Partner) và quản trị viên (Admin); kiến trúc multi-tenant; bộ quét hết hạn tự động; thanh toán thử nghiệm (Ví EZ-Space / VNPay Sandbox / VietQR); luồng xác minh QR tại Kiosk; trợ lý AI hội thoại.

**Ngoài phạm vi:** lắp đặt phần cứng vật lý (cảm biến từ, thanh chắn barrier, camera nhận diện biển số); dịch vụ xe đưa đón; giao dịch ngân hàng thương mại thực tế.

## 🗓️ Lộ trình (Agile/Scrum, 5 sprint)

| Sprint | Thời gian | Nội dung |
| --- | --- | --- |
| 1. Khởi tạo và thiết kế | Tuần 1–3 | Phân tích yêu cầu, thiết kế ERD/SQL, prototype Figma, đặc tả API |
| 2. Nền tảng và giao diện cơ bản | Tuần 4–6 | JWT, OTP Email, RBAC, CRUD bãi/ô/xe, hiển thị sơ đồ 2D |
| 3. Engine đặt chỗ | Tuần 7–9 | Khóa chống đặt trùng (`FOR UPDATE`), gợi ý ô theo xe, worker hết hạn 10/20 phút |
| 4. Thanh toán, Kiosk & AI | Tuần 10–12 | VNPay Sandbox, VietQR, Ví EZ-Space, vé QR, Gate Kiosk, Trợ lý AI, thống kê |
| 5. Kiểm thử và phát hành | Tuần 13–15 | Kiểm thử tích hợp & đồng thời, bảo mật RBAC, đóng gói Docker, báo cáo bảo vệ |

## 🚀 Hướng dẫn cài đặt và chạy cục bộ

> Hướng dẫn chi tiết đầy đủ (bao gồm cấu hình từng file `.env`, triển khai Docker và xử lý sự cố) xem tại file [readme.txt](readme.txt).

Yêu cầu: **Node.js 20+ / 22 LTS** và **PostgreSQL 16**.

### 1. Khởi tạo cơ sở dữ liệu PostgreSQL
Tạo database `ez_space`, sau đó nạp lần lượt 2 file SQL trong thư mục `database/`:
```bash
psql -U postgres -c "CREATE DATABASE ez_space;"
psql -U postgres -d ez_space -v ON_ERROR_STOP=1 -f database/schema.sql
psql -U postgres -d ez_space -v ON_ERROR_STOP=1 -f database/seed.sql
```

### 2. Cấu hình biến môi trường
Copy các file mẫu tương ứng và cập nhật thông tin PostgreSQL (`DB_USER`, `DB_PASSWORD`, `DB_NAME=ez_space`):
```bash
cp backend/.env.example backend/.env
cp frontend/.env.example frontend/.env.local
cp partner-frontend/.env.example partner-frontend/.env.local
cp EZ-Space-Admin/admin/.env.example EZ-Space-Admin/admin/.env.local
```

### 3. Cài đặt thư viện
```bash
cd backend && npm install && cd ..
cd frontend && npm install && cd ..
cd partner-frontend && npm install && cd ..
cd EZ-Space-Admin/admin && npm run install:all && cd ../..
```

### 4. Khởi động toàn bộ 5 dịch vụ
* **Cách nhanh trên Windows:** chạy `start-all.bat` tại thư mục gốc.
* **Chạy thủ công từng terminal:**
  * Core Backend (`:5000`): `cd backend && npm run dev`
  * Customer App (`:3000`): `cd frontend && npm run dev`
  * Partner Portal (`:3001`): `cd partner-frontend && npm run dev`
  * Admin Backend (`:8000`) & Admin Portal (`:3002`): `cd EZ-Space-Admin/admin && npm run dev`
* **Hoặc chạy bằng Docker:** xem hướng dẫn tại [DOCKER.md](DOCKER.md).

Mở trình duyệt tại:
* **Customer App (Tài xế)**: `http://localhost:3000` (giao diện **mobile-first**, trên PC bật `F12` chế độ di động)
* **Partner Portal (Chủ bãi)**: `http://localhost:3001`
* **Admin & Partner SSO Portal**: `http://localhost:3002`

> Tài khoản mẫu mặc định từ `database/seed.sql` (mật khẩu chung `password123`):
> - **Customer**: `customer@ezspace.vn`
> - **Manager (Partner)**: `manager@ezspace.vn`
> - **Admin**: `admin@ezspace.vn`

## 👥 Nhóm thực hiện

| Thành viên | Vai trò |
| --- | --- |
| Phạm Văn Nhật | Trưởng nhóm / Product Owner / Backend |
| Phạm Thuận Hoàng | Backend |
| Phạm Văn Huy | Frontend / DevOps |
| Phạm Trần Vũ Thái | Frontend / Scrum Master / QA |

**Giảng viên hướng dẫn:** ThS. Phạm Thành Đạt, Khoa Quốc tế, Đại học Duy Tân.

## 🤖 Sử dụng AI trong quá trình thực hiện

Nhóm sử dụng công cụ AI hỗ trợ (ChatGPT, Google Antigravity) cho việc brainstorm kiến trúc, sinh mã mẫu, gỡ lỗi và soạn thảo tài liệu, theo đúng *Chính sách AI cho đồ án Capstone* của trường. Mọi nội dung do AI tạo đều được nhóm xem xét, chỉnh sửa và chịu trách nhiệm.
