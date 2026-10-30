# Lưu thư mục gốc cho MCP. Lần sau chạy Chay-MCP-Ngrok.bat sẽ tự dùng thư mục này.
$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath $PSScriptRoot

$currentFile = Join-Path $PSScriptRoot '.mcp-root'
$current = ""
if (Test-Path -LiteralPath $currentFile) {
    $current = (Get-Content -LiteralPath $currentFile -Raw -Encoding UTF8).Trim()
}
if (-not $current) {
    $current = Split-Path -Parent $PSScriptRoot
}

Write-Host "Thư mục gốc MCP hiện tại: $current"
$inputPath = Read-Host 'Dán đường dẫn thư mục cha muốn cho MCP truy cập'

if (-not $inputPath.Trim()) {
    throw 'Bạn chưa nhập đường dẫn thư mục.'
}

$resolved = [System.IO.Path]::GetFullPath($inputPath.Trim().Trim('"'))
if (-not (Test-Path -LiteralPath $resolved -PathType Container)) {
    throw "Thư mục không tồn tại: $resolved"
}

Set-Content -LiteralPath $currentFile -Value $resolved -NoNewline -Encoding UTF8

Write-Host ''
Write-Host 'Đã lưu thư mục gốc MCP.' -ForegroundColor Green
Write-Host "MCP root: $resolved"
Write-Host ''
Write-Host 'Đang khởi động lại MCP để áp dụng thư mục mới...'
Write-Host ''
& (Join-Path $PSScriptRoot 'Chay-MCP-Ngrok.ps1')
