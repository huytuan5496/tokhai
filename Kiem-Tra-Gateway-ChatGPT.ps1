$ErrorActionPreference = 'Stop'

$auth = [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes('api:tokhai-local-gateway'))
$body = @{
    messages = @(
        @{
            role = 'user'
            content = 'Trả lời đúng một chữ: OK'
        }
    )
    thinking_mode = 'instant'
} | ConvertTo-Json -Depth 5

$response = Invoke-RestMethod `
    -Uri 'http://localhost:3000/v1/chat/completions' `
    -Method Post `
    -Headers @{ Authorization = "Basic $auth" } `
    -ContentType 'application/json; charset=utf-8' `
    -Body $body `
    -TimeoutSec 420

$content = $response.choices[0].message.content
Write-Output "Gateway trả về: $content"
