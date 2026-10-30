$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath $PSScriptRoot

if (-not (Test-Path -LiteralPath 'node_modules')) {
    & npm.cmd ci
    if ($LASTEXITCODE -ne 0) { throw 'Không cài được thư viện npm.' }
}

$gatewayDir = Join-Path $PSScriptRoot 'tools\gpt-web-gateway'
$gatewayPackage = Join-Path $gatewayDir 'package-lock.json'
$gatewayModules = Join-Path $gatewayDir 'node_modules'
if (Test-Path -LiteralPath $gatewayPackage) {
    if (-not (Test-Path -LiteralPath $gatewayModules)) {
        Write-Output 'Đang cài dependency cho ChatGPT gateway...'
        Push-Location $gatewayDir
        try {
            & npm.cmd ci
            if ($LASTEXITCODE -ne 0) { throw 'Không cài được thư viện npm cho ChatGPT gateway.' }
        } finally {
            Pop-Location
        }
    }
} else {
    Write-Output 'Không tìm thấy tools\gpt-web-gateway; bản portable sẽ chỉ chạy Gemini/app local, không có gateway ChatGPT.'
}

if (Test-Path -LiteralPath $gatewayPackage) {
    $env:PLAYWRIGHT_BROWSERS_PATH = Join-Path $PSScriptRoot 'runtime\browsers'
    $browserCli = Join-Path $gatewayModules 'patchright\cli.js'
    Write-Output 'Đang chuẩn bị Chromium portable cho Patchright...'
    & node.exe $browserCli install chromium --no-shell
    if ($LASTEXITCODE -ne 0) { throw 'Không tải được Chromium cho Patchright.' }
}

& npm.cmd run build
if ($LASTEXITCODE -ne 0) { throw 'Không build được ứng dụng.' }

Write-Output 'Đang chuẩn bị cache biểu thuế...'
& node.exe --input-type=module -e "import 'dotenv/config'; import { loadTariff } from './server/hs-tariff.js'; const tariff = await loadTariff(); if (!tariff.available) { console.log('Không có biểu thuế để tạo cache.'); } else { console.log('Đã chuẩn bị cache biểu thuế ' + tariff.entries.length + ' dòng.'); }"
if ($LASTEXITCODE -ne 0) { throw 'Không tạo được cache biểu thuế.' }

$nodeSource = (Get-Command node.exe).Source
$runtimeDir = Join-Path $PSScriptRoot 'runtime'
$runtimeNode = Join-Path $runtimeDir 'node.exe'
New-Item -ItemType Directory -Force -Path $runtimeDir | Out-Null
try {
    Copy-Item -LiteralPath $nodeSource -Destination $runtimeNode -Force
} catch {
    if (Test-Path -LiteralPath $runtimeNode) {
        Write-Output 'runtime\node.exe đang được sử dụng; giữ lại bản runtime hiện có.'
    } else {
        throw
    }
}

Write-Output 'Đã chuẩn bị bản portable.'
Write-Output 'Khi gửi máy khác, zip cả thư mục này. Người nhận giải nén và bấm Chay-To-Khai.bat.'
