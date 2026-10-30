# Lưu cấu hình ngrok riêng cho MCP để không đụng tài khoản/domain ngrok của app.
$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath $PSScriptRoot

$token = Read-Host 'Dán authtoken ngrok của tài khoản dùng riêng cho MCP'
$domain = Read-Host 'Dán domain ngrok cố định cho MCP, ví dụ https://abc.ngrok-free.app'

if (-not $token.Trim()) {
    throw 'Thiếu authtoken ngrok.'
}
if ($domain -notmatch '^https://[a-zA-Z0-9.-]+$') {
    throw 'Domain phải có dạng https://ten-domain.ngrok-free.app hoặc https://ten-domain.ngrok-free.dev'
}

$config = @"
version: "3"
agent:
  authtoken: "$($token.Trim())"
"@

$configPath = Join-Path $PSScriptRoot 'ngrok-mcp.yml'
$domainPath = Join-Path $PSScriptRoot '.ngrok-domain'

Set-Content -LiteralPath $configPath -Value $config -Encoding UTF8
Set-Content -LiteralPath $domainPath -Value $domain.Trim() -NoNewline -Encoding UTF8

Write-Host ''
Write-Host 'Đã lưu cấu hình MCP ngrok riêng.' -ForegroundColor Green
Write-Host "Domain MCP cố định: $($domain.Trim())"
Write-Host ''
Write-Host 'Từ giờ chỉ cần chạy Chay-MCP-Ngrok.bat để bật lại MCP.'
