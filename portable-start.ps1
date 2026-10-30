$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath $PSScriptRoot

$nodePath = Join-Path $PSScriptRoot 'runtime\node.exe'
$serverFile = Join-Path $PSScriptRoot 'server\index.js'
$runtimeFile = Join-Path $PSScriptRoot 'data\runtime.json'
$distIndex = Join-Path $PSScriptRoot 'dist\index.html'
$nodeModules = Join-Path $PSScriptRoot 'node_modules'

if (-not (Test-Path -LiteralPath $nodePath)) {
    throw 'Thiếu runtime\node.exe. Chạy prepare-portable.ps1 trên máy đóng gói trước khi zip.'
}
if (-not (Test-Path -LiteralPath $distIndex)) {
    throw 'Thiếu dist\index.html. Chạy prepare-portable.ps1 trên máy đóng gói trước khi zip.'
}
if (-not (Test-Path -LiteralPath $nodeModules)) {
    throw 'Thiếu node_modules. Chạy prepare-portable.ps1 trên máy đóng gói trước khi zip.'
}

New-Item -ItemType Directory -Force -Path (Join-Path $PSScriptRoot 'data') | Out-Null

$running = $false
$localUrl = $null
if (Test-Path -LiteralPath $runtimeFile) {
    try {
        $runtime = Get-Content -LiteralPath $runtimeFile -Raw -Encoding UTF8 | ConvertFrom-Json
        $existing = Get-CimInstance Win32_Process -Filter "ProcessId = $($runtime.pid)" -ErrorAction SilentlyContinue
        if ($existing -and $existing.CommandLine.Contains($serverFile)) {
            $running = $true
            $localUrl = "http://127.0.0.1:$($runtime.port)"
        }
    } catch {
        $running = $false
    }
}

if (-not $running) {
    $outLog = Join-Path $PSScriptRoot 'data\server.log'
    $errLog = Join-Path $PSScriptRoot 'data\server-error.log'
    $process = Start-Process -FilePath $nodePath -ArgumentList @('"' + $serverFile + '"') -WorkingDirectory $PSScriptRoot -WindowStyle Hidden -PassThru -RedirectStandardOutput $outLog -RedirectStandardError $errLog
    for ($attempt = 0; $attempt -lt 40; $attempt++) {
        Start-Sleep -Milliseconds 500
        if (Test-Path -LiteralPath $runtimeFile) {
            $runtime = Get-Content -LiteralPath $runtimeFile -Raw -Encoding UTF8 | ConvertFrom-Json
            if ($runtime.pid -eq $process.Id) {
                $localUrl = "http://127.0.0.1:$($runtime.port)"
                break
            }
        }
        if ($process.HasExited) {
            throw 'Máy chủ local không khởi động được. Xem data\server-error.log.'
        }
    }
    if (-not $localUrl) {
        throw 'Quá thời gian chờ khởi động máy chủ local.'
    }
}

Write-Output $localUrl
$chromePaths = @(
    (Join-Path $env:ProgramFiles 'Google\Chrome\Application\chrome.exe'),
    (Join-Path ${env:ProgramFiles(x86)} 'Google\Chrome\Application\chrome.exe'),
    (Join-Path $env:LOCALAPPDATA 'Google\Chrome\Application\chrome.exe')
)
$chrome = $chromePaths | Where-Object { Test-Path -LiteralPath $_ } | Select-Object -First 1
if ($chrome) {
    Start-Process -FilePath $chrome -ArgumentList $localUrl
} else {
    Start-Process $localUrl
}
