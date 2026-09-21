# MCP server local

Một file `server.js`. Cho model đọc, ghi file và chạy lệnh trong một thư mục trên máy.

**Thư mục gốc mặc định là thư mục cha của thư mục này.** Bỏ nguyên thư mục
`mcp-server` vào đâu thì nó phục vụ chỗ đó, không phải cấu hình gì.

```
C:\du-an\
├─ src\            ← đọc ghi được
├─ tai-lieu\       ← đọc ghi được
└─ mcp-server\     ← thả vào đây
```

## Tool

`list_directory` · `read_file` · `write_file` · `search_files` · `run_command`

Mọi đường dẫn bị chặn ra ngoài thư mục gốc, kể cả qua symlink. `node_modules`
và `.git` bị bỏ khi liệt kê và tìm kiếm.

## Dùng với ChatGPT

```text
Chay-MCP-ChatGPT.bat
```

Script tự cài thư viện lần đầu, sinh token, chạy server, mở tunnel Cloudflare
rồi in ra URL và token. Dán hai giá trị đó vào ChatGPT:
Settings → Connectors → Developer mode → thêm MCP server, xác thực Bearer token.

Nếu ChatGPT chỉ cho chọn OAuth hoặc Không xác thực thì chọn Không xác thực và
dùng URL có kèm token — script in sẵn dạng này.

Cần cài `cloudflared` một lần:

```powershell
winget install --id Cloudflare.cloudflared
```

ChatGPT Free không khai được MCP server tự tạo, phải từ Plus trở lên.

## Dùng với client chạy cùng máy

Claude Desktop, VS Code, Cursor nối qua stdio, **không cần tunnel, không cần token**:

```powershell
node server.js
```

## Biến môi trường

Đều có mặc định hợp lý, thường không phải đặt.

| Biến | Mặc định | Ý nghĩa |
| --- | --- | --- |
| `MCP_ROOT` | thư mục cha | Thư mục gốc |
| `MCP_NAME` | `mcp-local` | Tên server. Đặt khác nhau nếu một tài khoản ChatGPT nối nhiều máy |
| `MCP_TOKEN` | *(trống)* | Bắt buộc ở chế độ `--http` |
| `MCP_PORT` | `8848` | Cổng, chỉ nghe `127.0.0.1` |

## Gửi cho người khác

Copy nguyên thư mục `mcp-server` (bỏ `node_modules`, `.mcp-token`, `.logs`) vào
thư mục họ muốn dùng, rồi bảo họ chạy `Chay-MCP-ChatGPT.bat`. Script tự cài thư
viện và sinh token riêng. Máy họ cần có Node.js.

## Bảo mật

Khi tunnel mở, server nằm trên internet và **token là ranh giới duy nhất**. Ai
có URL và token thì đọc ghi file và chạy lệnh được như ngồi trước máy.

`run_command` chạy shell thật, nên nó **không bị giới hạn trong thư mục gốc** —
`node -e` hay `python -c` đọc ghi được mọi nơi trên ổ đĩa. Giới hạn thư mục chỉ
áp cho bốn tool file. Muốn chặn hẳn thì xoá khối `registerTool("run_command"...)`
trong `server.js`.

Tắt cửa sổ script khi không dùng. URL `trycloudflare.com` đổi mỗi lần chạy lại.

## Kiểm thử

```powershell
node test.mjs
```

Chạy 5 tool trong `sandbox/` và thử ba đường thoát ra ngoài thư mục gốc.
