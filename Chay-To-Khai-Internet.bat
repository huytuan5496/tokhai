@echo off
chcp 65001 >nul
set "APP_DIR=%~dp0"
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%APP_DIR%Chay-To-Khai-Internet.ps1"
if errorlevel 1 (
  echo.
  echo Không mở được chế độ internet. Xem log trong thư mục data.
  pause
)
