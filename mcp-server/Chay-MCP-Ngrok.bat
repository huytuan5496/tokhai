@echo off
chcp 65001 >nul
set "APP_DIR=%~dp0"
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%APP_DIR%Chay-MCP-Ngrok.ps1"
if errorlevel 1 (
  echo.
  echo Không mở được MCP qua ngrok. Xem log trong thư mục .logs.
  pause
)
