@echo off
title balBul Studio Sticker - Server
cd /d "%~dp0"
echo ==========================================
echo   balBul Studio Sticker - nyalain server
echo ==========================================
echo.

where node >nul 2>nul
if errorlevel 1 (
  echo [X] Node.js belum ada. Install dulu dari https://nodejs.org lalu jalankan file ini lagi.
  pause
  exit /b 1
)

set NEED_RESTART=0
where ffmpeg >nul 2>nul
if errorlevel 1 (
  echo [..] Install ffmpeg...
  winget install -e --id Gyan.FFmpeg --accept-source-agreements --accept-package-agreements
  set NEED_RESTART=1
)
where cloudflared >nul 2>nul
if errorlevel 1 (
  echo [..] Install cloudflared...
  winget install -e --id Cloudflare.cloudflared --accept-source-agreements --accept-package-agreements
  set NEED_RESTART=1
)
if "%NEED_RESTART%"=="1" (
  echo.
  echo [OK] Install selesai. TUTUP jendela ini, lalu klik dua kali start-windows.bat lagi.
  pause
  exit /b 0
)

if not exist node_modules (
  echo [..] Install paket server (sekali aja)...
  call npm install --omit=dev
)

echo [OK] Nyalain server di http://localhost:3000
start "balBul server" cmd /k "node server.js"
timeout /t 3 >nul

echo.
echo ==========================================================
echo  Sebentar lagi muncul alamat https://xxxx.trycloudflare.com
echo  Buka di HP:
echo  https://bulbule.github.io/balbul-sound-sticker-studio/?api=ALAMAT_ITU
echo  Jangan tutup jendela ini selama mau dipakai.
echo ==========================================================
echo.
cloudflared tunnel --url http://localhost:3000
pause
