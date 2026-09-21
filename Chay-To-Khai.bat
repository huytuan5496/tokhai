@echo off
chcp 65001 >nul
set "APP_DIR=%~dp0"
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%APP_DIR%start-chatgpt-gateway.ps1"
if errorlevel 1 (
  echo.
  echo Không mở được ChatGPT gateway. Xem Docker Desktop hoặc chạy start-chatgpt-gateway.ps1 để xem lỗi.
  pause
  exit /b 1
)
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%APP_DIR%portable-start.ps1"
if errorlevel 1 (
  echo.
  echo Không mở được Tờ khai local. Xem log trong thư mục data.
  pause
)
