@echo off
echo ============================================================
echo   EZ-Space Smart Parking - Khoi dong TOAN BO HE THONG
echo ============================================================
echo.
echo Dang khoi dong 5 dich vu:
echo   1. Core Backend API - Client ^& Partner (Port 5000)
echo   2. Admin Backend Service (Port 8000)
echo   3. Client Frontend - Khach hang (Port 3000)
echo   4. Partner Portal - Quan ly bai xe (Port 3001)
echo   5. Admin ^& Partner SSO Portal (Port 3002)
echo.

start "EZ-Space Core Backend (5000)" cmd /k "cd /d %~dp0backend && npm run dev"
timeout /t 2 /nobreak > nul
start "EZ-Space Admin Backend (8000)" cmd /k "cd /d %~dp0EZ-Space-Admin\admin\backend && npm run dev"
timeout /t 2 /nobreak > nul
start "EZ-Space Client Frontend (3000)" cmd /k "cd /d %~dp0frontend && npm run dev"
timeout /t 2 /nobreak > nul
start "EZ-Space Partner Frontend (3001)" cmd /k "cd /d %~dp0partner-frontend && npm run dev"
timeout /t 2 /nobreak > nul
start "EZ-Space Admin Portal (3002)" cmd /k "cd /d %~dp0EZ-Space-Admin\admin\frontend && npm run dev"

echo.
echo ============================================================
echo   Core Backend API:         http://localhost:5000/api/health
echo   Admin Backend API:        http://localhost:8000/api/health
echo   Client App (Khach hang):  http://localhost:3000
echo   Partner Portal (Chu bai): http://localhost:3001
echo   Admin ^& Partner Login:    http://localhost:3002
echo ============================================================
echo.
pause
