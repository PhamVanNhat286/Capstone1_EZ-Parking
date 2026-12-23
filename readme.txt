================================================================================
                        EZ-SPACE SMART PARKING PLATFORM
        He thong tim kiem cho do xe thong minh & toi uu cong suat bai xe
================================================================================

Do an:     Capstone Project 1 (CMU-SE 450) - Khoa Quoc te, Dai hoc Duy Tan
Nhom:      C1SE.78
GVHD:      ThS. Pham Thanh Dat
Thanh vien:
  - Pham Van Nhat     (Truong nhom / Product Owner / Backend)
  - Pham Thuan Hoang  (Backend)
  - Pham Van Huy      (Frontend / DevOps)
  - Pham Tran Vu Thai (Frontend / Scrum Master / QA)

Repository: https://github.com/PhamVanNhat286/Capstone1_EZ-Parking.git


================================================================================
1. KIEN TRUC HE THONG & CAU TRUC THU MUC
================================================================================

He thong EZ-Space gom 5 dich vu ket noi chung co so du lieu PostgreSQL 16:

  1. Core Backend API       (backend/)                       -> Port 5000
     - Node.js + Express 5 + TypeScript
     - Phuc vu API cho Customer App & Partner Portal, worker het han 15s,
       thanh toan (Vi EZ-Space, VNPay Sandbox, VietQR/SePay), Email OTP.

  2. Admin Backend API      (EZ-Space-Admin/admin/backend/)  -> Port 8000
     - Node.js + Express + TypeScript (bind 127.0.0.1:8000)
     - Phuc vu API quan tri he thong, duyet bai, doi soat, SSO voi Partner.

  3. Customer Frontend      (frontend/)                      -> Port 3000
     - Next.js (App Router) + React + Tailwind CSS + Zustand
     - Giao dien mobile-first cho tai xe: GPS, so do 2D, dat cho, ve QR, AI Chat.

  4. Partner Portal         (partner-frontend/)              -> Port 3001
     - Next.js (App Router) + React + Tailwind CSS
     - Giao dien cho chu bai: quan ly bai, so do o 2D, bang gia, Gate Kiosk.

  5. Admin Portal           (EZ-Space-Admin/admin/frontend/) -> Port 3002
     - Next.js (App Router) + React + Tailwind CSS
     - Giao dien quan tri vien & cong dang nhap SSO dung chung Admin/Partner.

Cau truc thu muc chinh:
  .
  ├── backend/                  # Core REST API (Client + Partner)
  ├── frontend/                 # Customer Web App (Port 3000)
  ├── partner-frontend/         # Partner Portal (Port 3001)
  ├── EZ-Space-Admin/admin/     # Admin Backend (8000) & Admin Frontend (3002)
  ├── database/                 # schema.sql (19 bang) va seed.sql (du lieu mau)
  ├── postman/                  # Postman Collection & Environment de test API
  ├── docker-compose.yml        # Cau hinh trien khai bang Docker
  ├── start-all.bat             # Script khoi dong nhanh 5 dich vu tren Windows
  ├── dev-local.bat             # Script khoi dong nhanh Backend + Customer App
  ├── .env.example              # Mau bien moi truong goc (dung cho Docker)
  └── readme.txt                # Tai lieu huong dan cai dat & trien khai nay


================================================================================
2. YEU CAU MOI TRUONG (PREREQUISITES)
================================================================================

Bat buoc (khi chay truc tiep tren may local):
  - Node.js >= 20 LTS (khuyen nghi Node.js 22 LTS) va npm >= 10
  - PostgreSQL 16 (da khoi dong service tren cong mac dinh 5432)
  - Git

Tuy chon (khi trien khai bang Docker):
  - Docker Desktop (ho tro Docker Compose v2)
  - PostgreSQL 16 tren may chu (cac container ket noi qua host.docker.internal)

Kiem tra phien ban:
  node -v
  npm -v
  psql --version


================================================================================
3. BUOC 1 - TAI MA NGUON
================================================================================

Clone ma nguon tu GitHub (hoac giai nen file .rar):

  git clone https://github.com/PhamVanNhat286/Capstone1_EZ-Parking.git
  cd Capstone1_EZ-Parking


================================================================================
4. BUOC 2 - KHOI TAO CO SO DU LIEU POSTGRESQL 16
================================================================================

1. Tao database moi ten `ez_space` (bang psql hoac pgAdmin):

   psql -U postgres -c "CREATE DATABASE ez_space;"

2. Nap lan luot schema (19 bang, 13 enums) va du lieu mau:

   psql -U postgres -d ez_space -v ON_ERROR_STOP=1 -f database/schema.sql
   psql -U postgres -d ez_space -v ON_ERROR_STOP=1 -f database/seed.sql

Luu y:
  - Khi Core Backend khoi dong, he thong tu dong tao them cac bang phu tro
    cho thanh toan (vnpay_payment_attempts, bank_payment_attempts) neu chua co.
  - Neu muon nap lai du lieu sach tu dau, chay lai lenh `database/seed.sql`
    (file seed da co san lenh TRUNCATE ... RESTART IDENTITY CASCADE).


================================================================================
5. BUOC 3 - CAU HINH BIEN MOI TRUONG (.env)
================================================================================

Tao cac file bien moi truong tu cac file `.env.example` tuong ung va dien
thong tin PostgreSQL cua may ban (DB_USER, DB_PASSWORD, DB_NAME=ez_space).
KHONG commit cac file `.env` / `.env.local` len Git.

--- 5.1. Core Backend: `backend/.env` ---
Copy tu `backend/.env.example`:
  Windows CMD:        copy backend\.env.example backend\.env
  PowerShell / Bash:  cp backend/.env.example backend/.env

Cac bien chinh trong `backend/.env`:
  PORT=5000                                 # Cong chay Core Backend
  DB_HOST=localhost                         # Host PostgreSQL
  DB_PORT=5432                              # Cong PostgreSQL
  DB_USER=postgres                          # User PostgreSQL
  DB_PASSWORD=postgres                      # Mat khau PostgreSQL cua may ban
  DB_NAME=ez_space                          # Ten database da tao o Buoc 2
  JWT_SECRET=ezspace_jwt_secret_capstone_2026
                                            # PHAI TRUNG voi JWT_SECRET cua Admin
                                            # de tinh nang SSO hoat dong
  FRONTEND_URL=http://localhost:3000        # URL Customer App
  PUBLIC_BACKEND_URL=http://localhost:5000  # URL cong khai (neu dung VNPay IPN)

Cac bien tuy chon (co the de trong neu chi chay demo/test cuc bo):
  VNP_TMN_CODE=                             # Ma TMN VNPay Sandbox
  VNP_HASH_SECRET=                          # Chuoi bi mat VNPay Sandbox
  VNP_PAYMENT_URL=https://sandbox.vnpayment.vn/paymentv2/vpcpay.html
  SEPAY_API_TOKEN=                          # Token SePay API v2 (doi soat VietQR)
  SEPAY_BANK_ACCOUNT_NO=                    # So tai khoan ngan hang lien ket SePay
  GMAIL_USER=                               # Gmail gui ma OTP dang ky / quen MK
  GMAIL_APP_PASSWORD=                       # App Password 16 ky tu cua Gmail
  GOOGLE_SCRIPT_MAIL_URL=                   # Webhook Apps Script gui mail du phong

--- 5.2. Customer Frontend: `frontend/.env.local` ---
Copy tu `frontend/.env.example`:
  cp frontend/.env.example frontend/.env.local

Cac bien trong `frontend/.env.local`:
  NEXT_PUBLIC_API_URL=http://localhost:5000/api
  GEMINI_API_KEY=YOUR_GEMINI_API_KEY_HERE   # Tuy chon - lay tai aistudio.google.com
                                            # (neu de trong, AI Chat se bao chua cau hinh)
  GEMINI_MODEL=gemini-2.5-flash             # Hoac gemini-2.5-flash-lite / gemini-2.0-flash

--- 5.3. Partner Portal: `partner-frontend/.env.local` ---
Copy tu `partner-frontend/.env.example`:
  cp partner-frontend/.env.example partner-frontend/.env.local

Cac bien trong `partner-frontend/.env.local`:
  PARTNER_BACKEND_URL=http://127.0.0.1:5000
  NEXT_PUBLIC_ADMIN_ORIGIN=http://localhost:3002

--- 5.4. Admin Portal (Backend + Frontend): `EZ-Space-Admin/admin/.env.local` ---
Copy tu `EZ-Space-Admin/admin/.env.example`:
  cp EZ-Space-Admin/admin/.env.example EZ-Space-Admin/admin/.env.local

Cac bien trong `EZ-Space-Admin/admin/.env.local`:
  DB_HOST=127.0.0.1
  DB_PORT=5432
  DB_NAME=ez_space
  DB_USER=postgres
  DB_PASSWORD=postgres                      # Dien dung mat khau PostgreSQL cua ban
  ADMIN_PORT=8000
  JWT_SECRET=ezspace_jwt_secret_capstone_2026
  NEXT_PUBLIC_PARTNER_ORIGIN=http://localhost:3001


================================================================================
6. BUOC 4 - CAI DAT THU VIEN & CHAY CHUONG TRINH
================================================================================

--------------------------------------------------------------------------------
CACH 1: CHAY TRUC TIEP TREN MAY LOCAL (KHUYEN NGHI KHI DEMO / CHAM BAI)
--------------------------------------------------------------------------------

A. Cai dat dependencies (chi can chay 1 lan dau tien):
   (Luu y: Cac lenh dung `&&` ben duoi chay tren CMD, PowerShell 7 hoac Git Bash;
    neu dung Windows PowerShell 5.1, hay chay tung lenh tren tung dong rieng.)

   cd backend && npm install && cd ..
   cd frontend && npm install && cd ..
   cd partner-frontend && npm install && cd ..
   cd EZ-Space-Admin/admin && npm run install:all && cd ../..

B. Khoi dong toan bo 5 dich vu:

   - Cach nhanh tren Windows:
     Chay file `start-all.bat` tai thu muc goc (se tu mo 5 cua so terminal
     cho Core Backend, Admin Backend, Customer App, Partner Portal, Admin Portal).

   - Hoac chay thu cong tren 5 cua so terminal (Windows / macOS / Linux):
     Terminal 1 (Core Backend - Port 5000):
       cd backend && npm run dev

     Terminal 2 (Admin Backend - Port 8000):
       cd EZ-Space-Admin/admin && npm run dev:backend

     Terminal 3 (Customer App - Port 3000):
       cd frontend && npm run dev

     Terminal 4 (Partner Portal - Port 3001):
       cd partner-frontend && npm run dev

     Terminal 5 (Admin Portal - Port 3002):
       cd EZ-Space-Admin/admin && npm run dev:frontend

   (Hoac gop Terminal 2 & 5 bang 1 lenh: `cd EZ-Space-Admin/admin && npm run dev`)

C. Chay o che do Production (build truoc khi chay):
   - Backend:          cd backend && npm run build && npm start
   - Frontend:         cd frontend && npm run build && npm start
   - Partner Portal:   cd partner-frontend && npm run build && npm start
   - Admin Portal:     cd EZ-Space-Admin/admin && npm run build && npm start

--------------------------------------------------------------------------------
CACH 2: TRIEN KHAI BANG DOCKER COMPOSE
--------------------------------------------------------------------------------

Yeu cau: PostgreSQL 16 dang chay tren may chu (cong 5432) va da nap xong
`database/schema.sql` + `database/seed.sql`.

1. Tao file `.env` tai thu muc goc tu `.env.example`:
   cp .env.example .env
   (Cap nhat DB_USER, DB_PASSWORD, DB_NAME=ez_space va cac key tuy chon)

2. Build va khoi dong 4 container (backend, frontend, partner-frontend, admin):
   docker compose up -d --build

3. Kiem tra trang thai & logs:
   docker compose ps
   docker compose logs -f

4. Dung he thong:
   docker compose down

Chi tiet them xem tai file `DOCKER.md`.


================================================================================
7. TRUY CAP HE THONG & TAI KHOAN MAU
================================================================================

Sau khi khoi dong thanh cong, mo trinh duyet tai cac dia chi sau:

  - Customer App (Tai xe):         http://localhost:3000
    (Thiet ke mobile-first; tren PC co the bat F12 -> che do dien thoai)
  - Partner Portal (Chu bai xe):   http://localhost:3001
  - Admin & Partner SSO Portal:    http://localhost:3002
  - Core Backend Health Check:     http://localhost:5000/api/health
  - Admin Backend Health Check:    http://127.0.0.1:8000/api/health

Tai khoan mau tu `database/seed.sql` (mat khau chung: `password123`):

  Vai tro            | Email                  | Mat khau    | Cong truy cap
  -------------------+------------------------+-------------+--------------------
  Admin              | admin@ezspace.vn       | password123 | localhost:3002
  Partner (Manager)  | manager@ezspace.vn     | password123 | localhost:3001/3002
  Customer (Tai xe)  | customer@ezspace.vn    | password123 | localhost:3000
  Customer 2         | lethib@gmail.com       | password123 | localhost:3000


================================================================================
8. KIEM THU (TESTING & VERIFICATION)
================================================================================

1. Kiem thu tu dong (Unit / Integration Tests & Typecheck):
   - Core Backend:
       cd backend
       npm run build
       npm run test:partner:unit
       npm run test:partner      # Yeu cau PostgreSQL dang chay & da nap schema/seed
   - Admin Portal (Backend + Frontend):
       cd EZ-Space-Admin/admin
       npm run typecheck
       npm test
   - Partner Portal:
       cd partner-frontend
       npm test
       npm run typecheck
   - Customer Frontend:
       cd frontend
       npx tsc --noEmit

2. Kiem thu API bang Postman:
   Import 2 file trong thu muc `postman/`:
   - `postman/EZ-Space.postman_collection.json`
   - `postman/EZ-Space.postman_environment.json`
   (Huong dan chi tiet xem trong `postman/README.md`)


================================================================================
9. XU LY MOT SO LOI THUONG GAP
================================================================================

1. Loi ket noi PostgreSQL (ECONNREFUSED / password authentication failed):
   - Kiem tra dich vu PostgreSQL 16 da chay tren cong 5432.
   - Kiem tra lai `DB_USER`, `DB_PASSWORD`, `DB_NAME=ez_space` trong ca
     `backend/.env` va `EZ-Space-Admin/admin/.env.local`.

2. Loi trung cong (EADDRINUSE: port 3000 / 3001 / 3002 / 5000 / 8000):
   - Kiem tra tien trinh dang chiem cong tren Windows:
       netstat -ano | findstr :5000
       taskkill /PID <PID> /F

3. Dang nhap SSO tu Admin Portal (:3002) sang Partner Portal (:3001) bao loi:
   - Dam bao `JWT_SECRET` trong `backend/.env` va `EZ-Space-Admin/admin/.env.local`
     giong nhau hoan toan.
   - Dam bao ca 2 backend (:5000 va :8000) dang chay.

4. Tinh nang Tro ly AI bao loi API key:
   - Kiem tra `GEMINI_API_KEY` trong `frontend/.env.local` va khoi dong lai
     `frontend` (`npm run dev`).
================================================================================
