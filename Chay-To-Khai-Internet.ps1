param(
    [switch]$TestOnce
)

$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath $PSScriptRoot

function Resolve-Ngrok {
    $command = Get-Command ngrok -ErrorAction SilentlyContinue
    if ($command) { return $command.Source }

    $candidates = @(
        (Join-Path $env:LOCALAPPDATA 'Microsoft\WinGet\Links\ngrok.exe'),
        (Join-Path $env:LOCALAPPDATA 'Microsoft\WindowsApps\ngrok.exe')
    )

    $wingetPackages = Join-Path $env:LOCALAPPDATA 'Microsoft\WinGet\Packages'
    if (Test-Path -LiteralPath $wingetPackages) {
        $found = Get-ChildItem -LiteralPath $wingetPackages -Recurse -Filter ngrok.exe -ErrorAction SilentlyContinue |
            Select-Object -First 1
        if ($found) { $candidates += $found.FullName }
    }

    foreach ($candidate in $candidates) {
        if ($candidate -and (Test-Path -LiteralPath $candidate)) { return $candidate }
    }

    throw 'Chưa cài ngrok. Chạy: winget install --id Ngrok.Ngrok --exact'
}

function Get-NgrokPublicUrl {
    for ($attempt = 0; $attempt -lt 40; $attempt++) {
        Start-Sleep -Milliseconds 500
        try {
            $tunnels = Invoke-RestMethod -Uri 'http://127.0.0.1:4040/api/tunnels' -TimeoutSec 2
            $https = $tunnels.tunnels | Where-Object { $_.proto -eq 'https' } | Select-Object -First 1
            if ($https.public_url) { return $https.public_url }
        } catch {
        }
    }
    return $null
}

$dataDir = Join-Path $PSScriptRoot 'data'
New-Item -ItemType Directory -Force -Path $dataDir | Out-Null
$env:TOKHAI_ALLOW_PUBLIC_TUNNEL = '1'

try {
    & (Join-Path $PSScriptRoot 'start-chatgpt-gateway.ps1')
} catch {
    Write-Host "Gateway chưa khởi động được. Ứng dụng vẫn sẽ mở. Chi tiết: $($_.Exception.Message)" -ForegroundColor Yellow
}

try {
    & (Join-Path $PSScriptRoot 'portable-stop.ps1') | Out-Null
} catch {
}

$localUrl = (& (Join-Path $PSScriptRoot 'portable-start.ps1') | Select-Object -First 1).Trim()
if (-not $localUrl) {
    throw 'Không lấy được URL local của ứng dụng.'
}

$localUri = [Uri]$localUrl
$port = $localUri.Port
$ngrok = Resolve-Ngrok

$domainFile = Join-Path $dataDir 'ngrok-domain.txt'
$domain = $null
if (Test-Path -LiteralPath $domainFile) {
    $domain = (Get-Content -LiteralPath $domainFile -Raw -Encoding UTF8).Trim()
}

$ngrokArgs = @('http', "$port")
if ($domain) {
    $ngrokArgs = @('http', "--domain=$domain", "$port")
}

$ngrokLog = Join-Path $dataDir 'ngrok.log'
$ngrokErr = Join-Path $dataDir 'ngrok-error.log'
$process = Start-Process -FilePath $ngrok -ArgumentList $ngrokArgs -PassThru -WindowStyle Hidden `
    -RedirectStandardOutput $ngrokLog -RedirectStandardError $ngrokErr

$publicUrl = Get-NgrokPublicUrl
if (-not $publicUrl) {
    if (-not $process.HasExited) {
        Stop-Process -Id $process.Id -Force -ErrorAction SilentlyContinue
    }
    throw "Không lấy được URL ngrok. Xem $ngrokErr"
}

Write-Host ''
Write-Host '=== TỜ KHAI ĐANG MỞ RA INTERNET ===' -ForegroundColor Green
Write-Host ''
Write-Host "Local : $localUrl"
Write-Host "Public: $publicUrl"
Write-Host ''
Write-Host 'Mở Public URL trên máy khác để dùng app.'

if ($TestOnce) {
    Stop-Process -Id $process.Id -Force -ErrorAction SilentlyContinue
    exit 0
}

Write-Host 'Giữ cửa sổ này mở. Ctrl + C để tắt ngrok.' -ForegroundColor Yellow
try {
    Start-Process $publicUrl
    while (-not $process.HasExited) {
        Start-Sleep -Seconds 1
    }
} finally {
    if (-not $process.HasExited) {
        Stop-Process -Id $process.Id -Force -ErrorAction SilentlyContinue
    }
    Write-Host 'Đã tắt ngrok.'
}
