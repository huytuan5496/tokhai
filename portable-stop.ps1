$ErrorActionPreference = 'Stop'
$runtimeFile = Join-Path $PSScriptRoot 'data\runtime.json'
if (-not (Test-Path -LiteralPath $runtimeFile)) {
    Write-Output 'Chưa có máy chủ local đang chạy.'
    return
}

$runtime = Get-Content -LiteralPath $runtimeFile -Raw -Encoding UTF8 | ConvertFrom-Json
$serverFile = Join-Path $PSScriptRoot 'server\index.js'
$existing = Get-CimInstance Win32_Process -Filter "ProcessId = $($runtime.pid)" -ErrorAction SilentlyContinue
if ($existing -and $existing.CommandLine.Contains($serverFile)) {
    Stop-Process -Id $runtime.pid
    Write-Output 'Đã tắt Tờ khai local.'
} else {
    Write-Output 'Không tìm thấy máy chủ local đang chạy.'
}
