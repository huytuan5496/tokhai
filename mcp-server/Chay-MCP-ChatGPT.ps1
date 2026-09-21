# Chạy MCP server + mở tunnel Cloudflare, in ra URL và token để dán vào ChatGPT.
# Dừng bằng Ctrl + C. Script tự tắt cả hai tiến trình khi thoát.
param(
    [string]$Root = (Split-Path -Parent $PSScriptRoot),
    [int]$Port = 8848,
    [ValidateSet('off', 'allowlist', 'full')][string]$Shell = 'allowlist'
)
$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath $PSScriptRoot

$tokenFile = Join-Path $PSScriptRoot '.mcp-token'
if (Test-Path -LiteralPath $tokenFile) {
    $token = (Get-Content -LiteralPath $tokenFile -Raw).Trim()
} else {
    $bytes = New-Object byte[] 24
    [System.Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
    $token = -join ($bytes | ForEach-Object { '{0:x2}' -f $_ })
    Set-Content -LiteralPath $tokenFile -Value $token -NoNewline -Encoding ascii
}

$cloudflared = Get-Command cloudflared -ErrorAction SilentlyContinue
if (-not $cloudflared) {
    $guess = 'C:\Program Files (x86)\cloudflared\cloudflared.exe'
    if (Test-Path -LiteralPath $guess) { $cloudflared = @{ Source = $guess } }
    else { throw 'Thiếu cloudflared. Chạy: winget install --id Cloudflare.cloudflared' }
}

$logDir = Join-Path $PSScriptRoot '.logs'
New-Item -ItemType Directory -Force -Path $logDir | Out-Null
$serverLog = Join-Path $logDir 'server.log'
$tunnelLog = Join-Path $logDir 'tunnel.log'

$env:MCP_TOKEN = $token
$env:MCP_ROOT = $Root
$env:MCP_PORT = "$Port"
$env:MCP_SHELL = $Shell

Write-Host "Thư mục gốc : $Root"
Write-Host "Chạy lệnh   : $Shell"
Write-Host 'Đang khởi động MCP server...'

$server = Start-Process -FilePath 'node' -ArgumentList 'server.js', '--http' `
    -WorkingDirectory $PSScriptRoot -PassThru -WindowStyle Hidden `
    -RedirectStandardOutput $serverLog -RedirectStandardError "$serverLog.err"

$ready = $false
foreach ($i in 1..30) {
    Start-Sleep -Milliseconds 400
    try {
        Invoke-RestMethod -Uri "http://127.0.0.1:$Port/health" -TimeoutSec 2 | Out-Null
        $ready = $true; break
    } catch { }
    if ($server.HasExited) { break }
}
if (-not $ready) {
    Write-Host "MCP server không lên được. Xem $serverLog.err" -ForegroundColor Red
    if (-not $server.HasExited) { Stop-Process -Id $server.Id -Force }
    exit 1
}

Write-Host 'Đang mở tunnel Cloudflare...'
$tunnel = Start-Process -FilePath $cloudflared.Source `
    -ArgumentList 'tunnel', '--url', "http://127.0.0.1:$Port", '--no-autoupdate' `
    -PassThru -WindowStyle Hidden -RedirectStandardOutput $tunnelLog -RedirectStandardError "$tunnelLog.err"

$publicUrl = $null
foreach ($i in 1..60) {
    Start-Sleep -Milliseconds 700
    $text = (Get-Content -LiteralPath "$tunnelLog.err", $tunnelLog -Raw -ErrorAction SilentlyContinue)
    $match = [regex]::Match([string]$text, 'https://[a-z0-9-]+\.trycloudflare\.com')
    if ($match.Success) { $publicUrl = $match.Value; break }
    if ($tunnel.HasExited) { break }
}

if (-not $publicUrl) {
    Write-Host "Không lấy được URL tunnel. Xem $tunnelLog.err" -ForegroundColor Red
} else {
    Write-Host ''
    Write-Host '=== DÁN HAI GIÁ TRỊ NÀY VÀO CHATGPT ===' -ForegroundColor Green
    Write-Host ''
    Write-Host "  URL   : $publicUrl/mcp"
    Write-Host "  Token : $token"
    Write-Host ''
    Write-Host '  ChatGPT > Settings > Connectors > Developer mode > thêm MCP server'
    Write-Host '  Authentication chọn Bearer token.'
    Write-Host ''
    Write-Host "  Kiểm tra nhanh: curl $publicUrl/health"
    Write-Host ''
    Write-Host 'Giữ cửa sổ này mở. Ctrl + C để tắt cả server lẫn tunnel.' -ForegroundColor Yellow
}

try {
    while (-not $server.HasExited -and -not $tunnel.HasExited) { Start-Sleep -Seconds 1 }
} finally {
    foreach ($p in @($tunnel, $server)) {
        if ($p -and -not $p.HasExited) { Stop-Process -Id $p.Id -Force -ErrorAction SilentlyContinue }
    }
    Write-Host 'Đã tắt MCP server và tunnel.'
}
