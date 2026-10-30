@echo off
chcp 65001 >nul
set "APP_DIR=%~dp0"
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%APP_DIR%Cau-Hinh-MCP-Ngrok.ps1"
if errorlevel 1 (
  echo.
  echo Không lưu được cấu hình ngrok MCP.
  pause
)
