@echo off
chcp 65001 >nul
set "APP_DIR=%~dp0"
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%APP_DIR%portable-stop.ps1"
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%APP_DIR%stop-chatgpt-gateway.ps1"
if errorlevel 1 (
  echo.
  echo Không tắt được Tờ khai local. Có thể đóng trình duyệt và thử lại.
  pause
)
