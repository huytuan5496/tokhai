param([switch]$NoBrowser)
$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath $PSScriptRoot
$serverFile = Join-Path $PSScriptRoot 'server\index.js'
$runtimeFile = Join-Path $PSScriptRoot 'data\runtime.json'
$running = $false
if (Test-Path -LiteralPath $runtimeFile) {
    $runtime = Get-Content -LiteralPath $runtimeFile -Raw -Encoding UTF8 | ConvertFrom-Json
    $existing = Get-CimInstance Win32_Process -Filter "ProcessId = $($runtime.pid)" -ErrorAction SilentlyContinue
    if ($existing -and $existing.CommandLine.Contains($serverFile)) {
        $running = $true
        $localUrl = "http://127.0.0.1:$($runtime.port)"
    }
}
if (-not $running) {
    if (-not (Test-Path -LiteralPath 'node_modules')) {
        & npm.cmd ci
        if ($LASTEXITCODE -ne 0) { throw 'Dependency installation failed.' }
    }
    & npm.cmd run build
    if ($LASTEXITCODE -ne 0) { throw 'Application build failed.' }
    New-Item -ItemType Directory -Force -Path (Join-Path $PSScriptRoot 'data') | Out-Null
    $nodePath = (Get-Command node.exe).Source
    $process = Start-Process -FilePath $nodePath -ArgumentList @('"' + $serverFile + '"') -WorkingDirectory $PSScriptRoot -WindowStyle Hidden -PassThru -RedirectStandardOutput (Join-Path $PSScriptRoot 'data\server.log') -RedirectStandardError (Join-Path $PSScriptRoot 'data\server-error.log')
    for ($attempt = 0; $attempt -lt 40; $attempt++) {
        Start-Sleep -Milliseconds 500
        if (Test-Path -LiteralPath $runtimeFile) {
            $runtime = Get-Content -LiteralPath $runtimeFile -Raw -Encoding UTF8 | ConvertFrom-Json
            if ($runtime.pid -eq $process.Id) { $localUrl = "http://127.0.0.1:$($runtime.port)"; break }
        }
        if ($process.HasExited) { throw 'Local server could not start. See data/server-error.log.' }
    }
    if (-not $localUrl) { throw 'Local server startup timed out.' }
}
Write-Output $localUrl
if (-not $NoBrowser) { Start-Process $localUrl }
