@echo off
setlocal
title balBul Studio Sticker - Server
cd /d "%~dp0"
echo ==========================================
echo   balBul Studio Sticker - nyalain server
echo ==========================================
echo.

rem Lokasi bawaan winget, biar nggak perlu buka ulang jendela
set "PATH=%PATH%;%LOCALAPPDATA%\Microsoft\WinGet\Links;%ProgramFiles(x86)%\cloudflared;%ProgramFiles%\cloudflared"

where node >nul 2>nul
if errorlevel 1 goto :nonode

where ffmpeg >nul 2>nul
if errorlevel 1 (
  echo [..] Install ffmpeg...
  winget install -e --id Gyan.FFmpeg --accept-source-agreements --accept-package-agreements
)
where cloudflared >nul 2>nul
if errorlevel 1 (
  echo [..] Install cloudflared...
  winget install -e --id Cloudflare.cloudflared --accept-source-agreements --accept-package-agreements
)

where ffmpeg >nul 2>nul
if errorlevel 1 goto :restart
where cloudflared >nul 2>nul
if errorlevel 1 goto :restart

if not exist "node_modules\@whiskeysockets\baileys" call :npminstall

echo.
echo [OK] Nyalain server di http://localhost:3000
start "balBul server - JANGAN DITUTUP" cmd /k "node server.js"
timeout /t 4 >nul

echo.
echo ==========================================================
echo  Sebentar lagi muncul alamat https://xxxx.trycloudflare.com
echo  Kirim alamat itu ke Claude, atau buka di HP:
echo  https://bulbule.github.io/balbul-sound-sticker-studio/?api=ALAMAT_ITU
echo  JANGAN tutup jendela ini selama mau dipakai.
echo ==========================================================
echo.
cloudflared tunnel --url http://localhost:3000
echo.
echo [!] cloudflared berhenti.
pause
exit /b 0

:npminstall
echo [..] Install paket server, sekali aja, tunggu 1-2 menit...
call npm install --omit=dev
if errorlevel 1 (
  echo [X] npm install gagal. Screenshot jendela ini kirim ke Claude.
  pause
  exit /b 1
)
exit /b 0

:nonode
echo [X] Node.js belum ada. Install dulu dari https://nodejs.org lalu jalankan file ini lagi.
pause
exit /b 1

:restart
echo.
echo [!] ffmpeg / cloudflared udah ke-install tapi belum kebaca.
echo     Tutup jendela ini, lalu klik dua kali start-windows.bat sekali lagi.
pause
exit /b 0
