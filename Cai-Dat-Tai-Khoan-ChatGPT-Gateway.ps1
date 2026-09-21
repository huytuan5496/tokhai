$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath $PSScriptRoot

$gatewayEnv = Join-Path $PSScriptRoot 'tools\gpt-web-gateway\.env'
if (-not (Test-Path -LiteralPath $gatewayEnv)) {
    throw 'Thiếu tools\gpt-web-gateway\.env. Chạy lại bước cài gateway trước.'
}

function Read-SecretPlainText($prompt) {
    $secure = Read-Host -AsSecureString $prompt
    $ptr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
    try {
        return [Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr)
    } finally {
        [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr)
    }
}

function Set-EnvValue($lines, $key, $value) {
    $escaped = "$key=$value"
    $found = $false
    $next = foreach ($line in $lines) {
        if ($line -match "^\s*#?\s*$([Regex]::Escape($key))=") {
            $found = $true
            $escaped
        } else {
            $line
        }
    }
    if (-not $found) {
        $next += $escaped
    }
    return $next
}

$email = Read-Host 'Nhập email ChatGPT'
$password = Read-SecretPlainText 'Nhập mật khẩu ChatGPT'
$totp = Read-SecretPlainText 'Nhập TOTP secret 2FA, không phải mã 6 số'

$lines = Get-Content -LiteralPath $gatewayEnv -Encoding UTF8
$lines = Set-EnvValue $lines 'CHATGPT_EMAIL' $email
$lines = Set-EnvValue $lines 'CHATGPT_PASSWORD' $password
$lines = Set-EnvValue $lines 'CHATGPT_TOTP_SECRET' $totp
$lines | Set-Content -LiteralPath $gatewayEnv -Encoding UTF8

Write-Output 'Đã lưu cấu hình auto-login vào tools\gpt-web-gateway\.env.'
Write-Output 'Chạy lại Chay-To-Khai.bat để gateway đọc cấu hình mới.'
