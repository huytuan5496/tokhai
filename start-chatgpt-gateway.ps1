param(
    [switch]$OpenLogin
)
$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath $PSScriptRoot

$gatewayDir = Join-Path $PSScriptRoot 'tools\gpt-web-gateway'
$serverFile = Join-Path $gatewayDir 'src\server.js'
$nodeModules = Join-Path $gatewayDir 'node_modules'
$portableNode = Join-Path $PSScriptRoot 'runtime\node.exe'
$portableBrowsers = Join-Path $PSScriptRoot 'runtime\browsers'
if (Test-Path -LiteralPath $portableBrowsers) {
    $env:PLAYWRIGHT_BROWSERS_PATH = $portableBrowsers
    $env:BROWSER_ENGINE = 'patchright'
    $env:CHROMIUM_CHANNEL = 'chromium'
    $env:BROWSER_MODE = 'default'
}
$dataDir = Join-Path $PSScriptRoot 'data'
$runtimeFile = Join-Path $dataDir 'gateway-runtime.json'
$outLog = Join-Path $dataDir 'gateway.log'
$errLog = Join-Path $dataDir 'gateway-error.log'
$port = 3000
$loginUrl = "http://api:tokhai-local-gateway@localhost:$port/login"

if (-not (Test-Path -LiteralPath $serverFile)) {
    throw 'Thiếu tools\gpt-web-gateway. Clone lại gpt-web-gateway trước khi chạy.'
}

$node = $null
if (Test-Path -LiteralPath $portableNode) {
    $node = @{ Source = $portableNode }
} else {
    $node = Get-Command node -ErrorAction SilentlyContinue
}
if (-not $node) {
    throw 'Thiếu runtime\node.exe. Chạy prepare-portable.ps1 trên máy đóng gói trước khi zip.'
}

New-Item -ItemType Directory -Force -Path $dataDir | Out-Null

function Test-GatewayReady {
    try {
        Invoke-RestMethod -Uri "http://localhost:$port/health" -TimeoutSec 2 | Out-Null
        return $true
    } catch {
        return $false
    }
}

if (Test-GatewayReady) {
    Write-Output "ChatGPT gateway đang chạy tại http://localhost:$port"
    if ($OpenLogin) {
        Start-Process $loginUrl
    }
    exit 0
}

if (-not (Test-Path -LiteralPath $nodeModules)) {
    $npm = Get-Command npm -ErrorAction SilentlyContinue
    if (-not $npm) {
        throw 'Thiếu tools\gpt-web-gateway\node_modules và máy không có npm để cài. Chạy prepare-portable.ps1 trên máy đóng gói rồi zip lại cả thư mục.'
    }
    Write-Output 'Đang cài dependency cho ChatGPT gateway. Lần đầu có thể mất vài phút...'
    Push-Location $gatewayDir
    try {
        & npm ci
        if ($LASTEXITCODE -ne 0) {
            throw 'npm ci cho gpt-web-gateway thất bại.'
        }
    } finally {
        Pop-Location
    }
}

$existing = $null
if (Test-Path -LiteralPath $runtimeFile) {
    try {
        $runtime = Get-Content -LiteralPath $runtimeFile -Raw -Encoding UTF8 | ConvertFrom-Json
        $existing = Get-CimInstance Win32_Process -Filter "ProcessId = $($runtime.pid)" -ErrorAction SilentlyContinue
        if ($existing -and (-not $existing.CommandLine -or -not $existing.CommandLine.Contains($serverFile))) {
            $existing = $null
        }
    } catch {
        $existing = $null
    }
}

if (-not $existing) {
    $process = Start-Process `
        -FilePath $node.Source `
        -ArgumentList @('"' + $serverFile + '"') `
        -WorkingDirectory $gatewayDir `
        -WindowStyle Hidden `
        -PassThru `
        -RedirectStandardOutput $outLog `
        -RedirectStandardError $errLog
    @{
        pid = $process.Id
        port = $port
        startedAt = (Get-Date).ToString('o')
    } | ConvertTo-Json | Set-Content -LiteralPath $runtimeFile -Encoding UTF8
}

for ($attempt = 0; $attempt -lt 60; $attempt++) {
    if (Test-GatewayReady) {
        Write-Output "ChatGPT gateway đang chạy tại http://localhost:$port"
        if ($OpenLogin) {
            Start-Process $loginUrl
        }
        exit 0
    }
    Start-Sleep -Seconds 1
}

throw 'Gateway đã được chạy nhưng chưa phản hồi /health. Xem data\gateway-error.log.'
