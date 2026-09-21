# MCP server local

MCP server tự viết, chạy trên máy bạn, cho phép model đọc/ghi file và chạy lệnh
trong một thư mục được chỉ định. Thay thế cho các dịch vụ tunnel MCP bên ngoài.

Hỗ trợ hai kiểu kết nối:

| Kiểu | Dùng cho | Cần tunnel |
| --- | --- | --- |
| stdio | Claude Code, Claude Desktop, Cursor — client chạy cùng máy | Không |
| Streamable HTTP | ChatGPT và các client ở xa | Có |

## Tool có sẵn

| Tool | Việc |
| --- | --- |
| `list_directory` | Liệt kê file/thư mục, bỏ qua `node_modules` và `.git` |
| `read_file` | Đọc file văn bản, phân trang theo dòng |
| `write_file` | Ghi đè hoặc tạo file, tự tạo thư mục cha |
| `search_files` | Tìm regex trong nội dung file |
| `run_command` | Chạy lệnh shell, có timeout và giới hạn output |

## Cấu hình

Đặt bằng biến môi trường:

| Biến | Mặc định | Ý nghĩa |
| --- | --- | --- |
| `MCP_ROOT` | thư mục hiện tại | **Thư mục gốc.** Mọi tool bị nhốt trong đây |
| `MCP_TOKEN` | *(trống)* | Token Bearer. **Bắt buộc ở chế độ HTTP** |
| `MCP_PORT` | `8848` | Cổng HTTP, chỉ lắng nghe `127.0.0.1` |
| `MCP_SHELL` | `allowlist` | `off` / `allowlist` / `full` |
| `MCP_ALLOWED_COMMANDS` | git, node, npm, npx, python, pip, dir, ls, cat, type, findstr, grep, where, echo, curl | Danh sách lệnh khi ở chế độ `allowlist` |
| `MCP_COMMAND_TIMEOUT_MS` | `60000` | Giới hạn thời gian mỗi lệnh |
| `MCP_MAX_OUTPUT_BYTES` | `200000` | Cắt output dài |
| `MCP_MAX_FILE_BYTES` | `2000000` | Từ chối file lớn hơn mức này |
| `MCP_DENY` | `.env,.git,data,output,node_modules,tools/gpt-web-gateway` | **Chặn ngay cả khi nằm trong thư mục gốc.** Đặt `MCP_DENY=""` để bỏ |

## Chạy với client local (stdio)

```powershell
$env:MCP_ROOT = "C:\duong\dan\thu\muc\lam\viec"
node server.js
```

Khai vào Claude Code:

```powershell
claude mcp add tokhai --env MCP_ROOT=C:\duong\dan -- node C:\...\mcp-server\server.js
```

## Nối với ChatGPT (Streamable HTTP + tunnel)

ChatGPT **không gọi được vào `localhost`** — máy chủ của OpenAI mới là bên đứng ra
kết nối, nên endpoint phải có URL HTTPS công khai. Đó chính là lý do các dịch vụ
MCP bên ngoài cấp cho bạn một "Tunnel ID". Ở đây ta tự dựng tunnel.

### Bước 1 — sinh token và chạy server

```powershell
$env:MCP_TOKEN = -join ((1..32) | ForEach-Object { '{0:x}' -f (Get-Random -Max 16) })
$env:MCP_ROOT  = "C:\duong\dan\thu\muc\lam\viec"
$env:MCP_SHELL = "allowlist"
Write-Host "Token: $env:MCP_TOKEN"
node server.js --http
```

Server từ chối khởi động nếu thiếu `MCP_TOKEN`.

### Bước 2 — mở tunnel

```powershell
winget install --id Cloudflare.cloudflared
cloudflared tunnel --url http://127.0.0.1:8848
```

Lệnh in ra một URL dạng `https://<ngẫu-nhiên>.trycloudflare.com`. URL này đổi mỗi
lần chạy lại; muốn cố định thì cần tài khoản Cloudflare và một domain.

### Bước 3 — khai connector trong ChatGPT

Bật Developer mode trong phần cài đặt ChatGPT, thêm MCP connector với:

- **URL**: `https://<ngẫu-nhiên>.trycloudflare.com/mcp`
- **Authentication**: Bearer token, dán giá trị `MCP_TOKEN`

Giao diện ChatGPT đổi khá thường xuyên nên tên mục có thể khác; tìm phần
Connectors / Developer mode trong Settings.

Muốn kiểm tra trước khi khai vào ChatGPT:

```powershell
curl https://<ngẫu-nhiên>.trycloudflare.com/health
```

## Bảo mật

Khi tunnel mở, endpoint này **nằm trên internet**. Cần hiểu rõ:

- **Token là ranh giới bảo mật duy nhất.** Ai có URL và token là chạy được mọi tool.
  Đổi token bằng cách khởi động lại server với giá trị mới.
- **`MCP_SHELL=full` là quyền thực thi code từ xa.** Danh sách cho phép chỉ là gờ
  giảm tốc, không phải tường: một lệnh như `node -e "..."` vẫn làm được mọi thứ nếu
  `node` nằm trong danh sách. Ranh giới thật vẫn là token.
- **`MCP_DENY` là lớp chặn thứ hai, bên trong thư mục gốc.** Dùng khi `MCP_ROOT`
  buộc phải bao trùm cả file nhạy cảm. Mặc định chặn `.env` (khóa API), `data/`
  (chứng từ thật), `output/` (bản đóng gói có chứa bản sao `.env`) và `.git/`.
  Lớp chặn áp dụng cho mọi tool, kể cả khi duyệt hoặc tìm kiếm đệ quy.
- **Chọn `MCP_ROOT` hẹp nhất có thể.** Tool chặn đường dẫn ra ngoài thư mục gốc,
  kể cả qua symlink. Bên trong thì chỉ còn `MCP_DENY` bảo vệ.
- **Tắt tunnel khi không dùng.** URL `trycloudflare.com` là công khai, không có
  xác thực ở tầng Cloudflare.

## Kiểm thử

```powershell
node test-stdio.mjs   # kiểm tra 5 tool và 3 rào an toàn qua stdio
node test-http.mjs    # kiểm tra kết nối Streamable HTTP (server phải đang chạy --http)
```
