@echo off
chcp 65001 >nul
set "APP_DIR=%~dp0"
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%APP_DIR%Cau-Hinh-Thu-Muc-MCP.ps1"
if errorlevel 1 (
  echo.
  echo Không lưu được thư mục gốc MCP.
  pause
)
