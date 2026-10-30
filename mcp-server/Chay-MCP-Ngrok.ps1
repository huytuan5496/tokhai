# Chạy MCP server local và mở ngrok tunnel.
# Nếu có file .ngrok-domain thì dùng URL cố định trong file đó.
# Nếu có file ngrok-mcp.yml thì dùng config riêng, không đụng config ngrok mặc định.
param(
    [string]$Root = "",
    [string]$Name = "tokhai-mcp",
    [int]$Port = 8848,
    [int]$NgrokWebPort = 4041
)

$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath $PSScriptRoot

$rootFile = Join-Path $PSScriptRoot '.mcp-root'
if (-not $Root.Trim()) {
    if (Test-Path -LiteralPath $rootFile) {
        $Root = (Get-Content -LiteralPath $rootFile -Raw -Encoding UTF8).Trim()
    } else {
        $Root = Split-Path -Parent $PSScriptRoot
    }
}
$Root = [System.IO.Path]::GetFullPath($Root)
if (-not (Test-Path -LiteralPath $Root -PathType Container)) {
    throw "Thư mục gốc MCP không tồn tại: $Root"
}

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

function Wait-Health {
    param([int]$TargetPort, [System.Diagnostics.Process]$Process)
    foreach ($i in 1..40) {
        Start-Sleep -Milliseconds 400
        try {
            Invoke-RestMethod -Uri "http://127.0.0.1:$TargetPort/health" -TimeoutSec 2 | Out-Null
            return $true
        } catch {
        }
        if ($Process -and $Process.HasExited) { return $false }
    }
    return $false
}

function Wait-NgrokUrl {
    param([int]$ApiPort, [System.Diagnostics.Process]$Process)
    foreach ($i in 1..50) {
        Start-Sleep -Milliseconds 500
        try {
            $tunnels = Invoke-RestMethod -Uri "http://127.0.0.1:$ApiPort/api/tunnels" -TimeoutSec 2
            $https = $tunnels.tunnels | Where-Object { $_.proto -eq 'https' } | Select-Object -First 1
            if ($https.public_url) { return $https.public_url }
        } catch {
        }
        if ($Process.HasExited) { return $null }
    }
    return $null
}

function Stop-OldMcpProcesses {
    param([int]$TargetPort)
    $escapedRoot = [regex]::Escape($PSScriptRoot)
    $domainText = ""
    $domainPath = Join-Path $PSScriptRoot '.ngrok-domain'
    if (Test-Path -LiteralPath $domainPath) {
        $domainText = (Get-Content -LiteralPath $domainPath -Raw -Encoding UTF8).Trim()
    }
    $escapedDomain = if ($domainText) { [regex]::Escape($domainText) } else { $null }
    $currentPid = $PID
    $parentPid = 0
    try {
        $parentPid = (Get-CimInstance Win32_Process -Filter "ProcessId = $PID").ParentProcessId
    } catch {}

    $targets = Get-CimInstance Win32_Process |
        Where-Object {
            $_.ProcessId -ne $currentPid -and $_.ProcessId -ne $parentPid -and (
                ($_.Name -match 'node' -and $_.CommandLine -match "server\.js.*--http") -or
                ($_.Name -match 'ngrok' -and ($_.CommandLine -match "http\s+$TargetPort" -or ($escapedDomain -and $_.CommandLine -match $escapedDomain)))
            )
        }
    foreach ($process in $targets) {
        try {
            Stop-Process -Id $process.ProcessId -Force -ErrorAction Stop
        } catch {
        }
    }
    if ($targets) {
        Start-Sleep -Milliseconds 800
    }
}

if (-not (Test-Path -LiteralPath (Join-Path $PSScriptRoot 'node_modules'))) {
    Write-Host 'Lần đầu chạy: đang cài thư viện MCP...'
    npm install --silent
}

$tokenFile = Join-Path $PSScriptRoot '.mcp-token'
if (Test-Path -LiteralPath $tokenFile) {
    $token = (Get-Content -LiteralPath $tokenFile -Raw -Encoding ascii).Trim()
} else {
    $bytes = New-Object byte[] 24
    [System.Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
    $token = -join ($bytes | ForEach-Object { '{0:x2}' -f $_ })
    Set-Content -LiteralPath $tokenFile -Value $token -NoNewline -Encoding ascii
}

$logDir = Join-Path $PSScriptRoot '.logs'
New-Item -ItemType Directory -Force -Path $logDir | Out-Null
$serverLog = Join-Path $logDir 'mcp-ngrok-server.log'
$ngrokLog = Join-Path $logDir 'mcp-ngrok.log'
$ngrokErr = Join-Path $logDir 'mcp-ngrok-error.log'

$env:MCP_TOKEN = $token
$env:MCP_ROOT = $Root
$env:MCP_NAME = $Name
$env:MCP_PORT = "$Port"

Write-Host 'Đang tắt phiên MCP/ngrok cũ nếu có...'
Stop-OldMcpProcesses -TargetPort $Port

Write-Host "Thư mục gốc : $Root"
Write-Host "MCP local   : http://127.0.0.1:$Port/mcp"
Write-Host 'Đang khởi động MCP...'

$server = $null
$alreadyRunning = $false
try {
    Invoke-RestMethod -Uri "http://127.0.0.1:$Port/health" -TimeoutSec 1 | Out-Null
    $alreadyRunning = $true
} catch {
    $alreadyRunning = $false
}
if (-not $alreadyRunning) {
    $server = Start-Process -FilePath 'node' -ArgumentList 'server.js', '--http' `
        -WorkingDirectory $PSScriptRoot -PassThru -WindowStyle Hidden `
        -RedirectStandardOutput $serverLog -RedirectStandardError "$serverLog.err"
    if (-not (Wait-Health -TargetPort $Port -Process $server)) {
        if (-not $server.HasExited) { Stop-Process -Id $server.Id -Force -ErrorAction SilentlyContinue }
        throw "MCP server không lên được. Xem $serverLog.err"
    }
}

$ngrok = Resolve-Ngrok
$domainFile = Join-Path $PSScriptRoot '.ngrok-domain'
$domain = $null
if (Test-Path -LiteralPath $domainFile) {
    $domain = (Get-Content -LiteralPath $domainFile -Raw -Encoding UTF8).Trim()
}

$configFile = Join-Path $PSScriptRoot 'ngrok-mcp.yml'
$ngrokArgs = @('http', "$Port")
if (Test-Path -LiteralPath $configFile) {
    $ngrokArgs += @('--config', $configFile)
}
if ($domain) {
    $ngrokArgs += @('--url', $domain)
}

Write-Host 'Đang mở ngrok tunnel cho MCP...'
$ngrokArgumentLine = ($ngrokArgs | ForEach-Object {
    $arg = [string]$_
    if ($arg -match '[\s"]') {
        '"' + ($arg -replace '"', '\"') + '"'
    } else {
        $arg
    }
}) -join ' '
$tunnel = Start-Process -FilePath $ngrok -ArgumentList $ngrokArgumentLine -PassThru -WindowStyle Hidden `
    -RedirectStandardOutput $ngrokLog -RedirectStandardError $ngrokErr

$publicUrl = $null
if ($domain) {
    Start-Sleep -Seconds 3
    if (-not $tunnel.HasExited) {
        $publicUrl = $domain
    }
} else {
    $publicUrl = Wait-NgrokUrl -ApiPort $NgrokWebPort -Process $tunnel
}
if (-not $publicUrl) {
    if (-not $tunnel.HasExited) { Stop-Process -Id $tunnel.Id -Force -ErrorAction SilentlyContinue }
    if ($server -and -not $server.HasExited) { Stop-Process -Id $server.Id -Force -ErrorAction SilentlyContinue }
    throw "Không lấy được URL ngrok cho MCP. Xem $ngrokErr"
}

Write-Host ''
Write-Host '=== MCP ĐANG CHẠY QUA NGROK ===' -ForegroundColor Green
Write-Host ''
Write-Host "URL   : $publicUrl/mcp"
Write-Host ''
Write-Host 'Trong ChatGPT MCP app/plugin, chỉ cần dán URL trên (không cần Token).'
Write-Host 'Giữ cửa sổ này mở. Ctrl + C để tắt MCP.' -ForegroundColor Yellow

try {
    while (-not $tunnel.HasExited -and (-not $server -or -not $server.HasExited)) {
        Start-Sleep -Seconds 1
    }
} finally {
    foreach ($p in @($tunnel, $server)) {
        if ($p -and -not $p.HasExited) {
            Stop-Process -Id $p.Id -Force -ErrorAction SilentlyContinue
        }
    }
    Write-Host 'Đã tắt MCP ngrok.'
}
