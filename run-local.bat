@echo off
echo ===================================================
echo   Starting MediCore Solutions on Localhost
echo ===================================================

echo [1/4] Starting PostgreSQL database via Docker (port 5433)...
docker compose up -d

echo [2/4] Checking backend dependencies ^& database schema...
cd /d "%~dp0server"
if not exist "node_modules" (
  echo Installing server dependencies...
  call npm install
)
call npx prisma generate
call npx prisma db push
call npm run seed

echo [3/4] Checking frontend dependencies...
cd /d "%~dp0client"
if not exist "node_modules" (
  echo Installing client dependencies...
  call npm install
)

echo [4/4] Starting Backend (http://localhost:4000) and Frontend (http://localhost:5173)...
cd /d "%~dp0"
start "MediCore Backend (Port 4000)" cmd /k "cd /d "%~dp0server" && npm run dev"
start "MediCore Frontend (Port 5173)" cmd /k "cd /d "%~dp0client" && npm run dev"

echo.
echo ===================================================
echo   Backend API : http://localhost:4000
echo   Frontend UI : http://localhost:5173
echo   Admin Login : 8101421053 (OTP shown in UI/console)
echo ===================================================
pause
