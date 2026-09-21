$ErrorActionPreference = 'Stop'

$runtimeFile = Join-Path $PSScriptRoot 'data\gateway-runtime.json'
if (-not (Test-Path -LiteralPath $runtimeFile)) {
    Write-Output 'Chưa có ChatGPT gateway đang chạy.'
    return
}

$runtime = Get-Content -LiteralPath $runtimeFile -Raw -Encoding UTF8 | ConvertFrom-Json
$serverFile = Join-Path $PSScriptRoot 'tools\gpt-web-gateway\src\server.js'
$existing = Get-CimInstance Win32_Process -Filter "ProcessId = $($runtime.pid)" -ErrorAction SilentlyContinue
if ($existing -and $existing.CommandLine.Contains($serverFile)) {
    Stop-Process -Id $runtime.pid
    Write-Output 'Đã tắt ChatGPT gateway.'
} else {
    Write-Output 'Không tìm thấy ChatGPT gateway đang chạy.'
}
