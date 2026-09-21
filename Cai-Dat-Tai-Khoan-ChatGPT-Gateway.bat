@echo off
chcp 65001 >nul
set "APP_DIR=%~dp0"
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%APP_DIR%Cai-Dat-Tai-Khoan-ChatGPT-Gateway.ps1"
if errorlevel 1 (
  echo.
  echo Không lưu được cấu hình tài khoản ChatGPT gateway.
  pause
)
