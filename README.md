# Tờ khai local

Tóm tắt mã nguồn cho người sửa code: `docs/ARCHITECTURE.md`.

Demo nhận chứng từ, lập bản nháp xuất/nhập khẩu, chỉnh sửa và xuất Excel để đối chiếu. Chạy trên máy qua `127.0.0.1`, không truyền VNACCS.

## Mở ứng dụng

Yêu cầu Node.js 20.19+ (máy hiện tại đã có Node.js).

```powershell
./start-local.ps1
```

Script cài thư viện khi thiếu, build, chạy máy chủ ẩn và mở trình duyệt. Cổng mặc định 4173; nếu bận, máy chủ chọn cổng tiếp theo và in URL thực tế. Để dừng: `./stop-local.ps1`. Để chạy trong terminal: `npm run build`, sau đó `npm start`.

## Đóng gói portable

Trên máy đóng gói, chạy một lần:

```powershell
./prepare-portable.ps1
```

Script này build sẵn frontend và copy `node.exe` vào `runtime/`. Sau đó có thể zip nguyên thư mục project và gửi sang máy khác. Máy nhận không cần cài Node.js, npm hoặc VS Code; giải nén rồi bấm:

```text
Chay-To-Khai.bat
```

Để tắt máy chủ local:

```text
Tat-To-Khai.bat
```

Khi gửi ra ngoài, cân nhắc xóa `data/ai-traces/`, `output/` và thay API key trong `.env` bằng key riêng của người dùng nhận file.

## Cấu hình

`.env` dùng `AI_PROVIDER=gemini`, `GEMINI_API_KEY`, `GEMINI_MODEL=gemini-3.6-flash`, `PORT` và `SAMPLE_DIR`. Có thể chọn lại `AI_PROVIDER=openai` cùng `OPENAI_API_KEY` / `OPENAI_MODEL`. Không tự chuyển nhà cung cấp khi API lỗi. Key chỉ đọc ở backend, không đưa vào frontend hoặc Git. Sau khi thay key cần dừng và mở lại máy chủ. `.env.example` chỉ là mẫu cấu hình. Key từng gửi trong chat nên được thu hồi và thay bằng key mới nhập trực tiếp vào `.env`.

## Bộ mẫu GRW

Chọn **Nạp bộ mẫu GRW** để đọc dữ liệu local, hoặc tải các chứng từ khác lên. Chọn đúng vai trò và sheet trước khi đọc. **Đọc tự động** thử local trước rồi gọi AI khi cần; **Đọc bằng AI** gọi nhà cung cấp cấu hình trong `.env`, hiện là Google Gemini. API có hạn mức và billing riêng. Gemini nhận sheet Excel đã chọn dưới dạng văn bản ô, PDF/ảnh dạng inline và trả JSON được kiểm tra bằng Zod. Trước khi gửi chứng từ nhạy cảm, kiểm tra billing và chính sách dữ liệu Google. Mỗi lượt gọi có nhật ký Markdown trong `data/ai-traces/`; xem `docs/READING-RULES.md`.

- `2335536680.pdf`: booking, chứa tàu/chuyến và ngày đi dự kiến.
- `GIN01426E192 INV&PL - 副本.xls`: chọn sheet `客户INV ` và `客户PL` của GIN01426E192. Các sheet cũ đi Malaysia không thuộc lô này.
- `CONT.jpg`, `SEAL.jpg`: ảnh nguồn cho số container/seal. Đọc local không OCR ảnh; đọc AI hoặc nhập tay.
- File `ToKhai...xls[x]` trong thư mục mẫu không còn được nạp mặc định. Bộ mẫu GRW chỉ dùng chứng từ đầu vào để bóc dữ liệu và copy sang ECUS.

Booking ghi Cinnamon, 22.000 kg, còn Invoice/PL ghi biến tần, 13.250 kg. Đây là sai lệch thật trong bộ mẫu, cần xác nhận với người cung cấp booking. Invoice là 217.344 USD, cước 3.300 USD, bảo hiểm 35,86 USD. Phép tính CIF xuất khẩu tham khảo cho ra 214.008,14 USD. Đơn giá nguồn 123,420784 được giữ nguyên; không dùng đơn giá hiển thị đã rút gọn của tờ khai mẫu để nhân lại.

Mã nghiệp vụ, cơ quan Hải quan, mã địa điểm, mã nước, tỷ giá và HS cần lấy từ cấu hình nghiệp vụ, dữ liệu đã học hoặc AI gợi ý rồi người khai soát lại. Không sao chép số tờ khai, số vận đơn hoặc trạng thái thông quan từ tờ khai cũ.

## Giới hạn đầu ra

File `.xlsx` là bản nháp gồm tờ khai, hàng hóa, container, cảnh báo và nguồn dữ liệu. Không phải định dạng import ECUS đã được kiểm chứng. Luồng thao tác chính hiện tại là bóc dữ liệu, sửa ngay trên giao diện copy ECUS, rồi copy/paste sang phần mềm ECUS. Bản in/PDF là bản nháp nội bộ, không phải chứng nhận thông quan.

Phạm vi tính trị giá hiện tại: xuất CIF trừ cước/bảo hiểm, xuất FOB giữ nguyên; nhập FOB cộng cước/bảo hiểm, nhập CIF giữ nguyên. Chưa xử lý các khoản điều chỉnh trị giá khác, thuế, C/O, chính sách/giấy phép hoặc quy tắc của mọi loại hình. Chi phí thiếu giữ `null`, không coi là 0. Không dùng gợi ý HS từ AI làm kết luận pháp lý; người khai cần kiểm tra catalogue, biểu thuế và chính sách áp dụng.

Đọc local nhận diện bố cục Invoice/PL của bộ mẫu và booking OOCL. Với bố cục khác dùng AI và soát lại. Một hồ sơ hiện hỗ trợ một hóa đơn, tối đa 12 tệp đầu vào, 12 MB/tệp. Tổng bộ nhớ tệp của một lần chạy tối đa 80 MB. Tệp tải lên chỉ giữ trong bộ nhớ; bản nháp được lưu trên máy trong `data/` khi bấm lưu, ghi file tạm rồi đổi tên. Lưu thêm tạo phiên bản mới. Khởi động lại cần nạp lại chứng từ để xem nguồn/đối chiếu. Không có MongoDB.

## Chạy song song nhiều tab

Tra HS cho phép tối đa 4 request chạy song song mặc định (cấu hình bằng HS_MAX_CONCURRENT). Hỏi đáp tài liệu chỉ cho một request tại một thời điểm vì dùng chung một ChatGPT conversation. Đọc chứng từ cũng giữ khóa riêng một lượt để tránh trộn trạng thái hồ sơ.

## Kiểm tra

Lượt OpenAI trước đây trả `credit_balance_exhausted` (HTTP 429). Cấu hình đã chuyển sang Gemini. `node scripts/verify-gemini.mjs` là kiểm tra API thật bằng hóa đơn giả lập không có dữ liệu doanh nghiệp, có thể tính phí; không chạy tự động trong `npm test`. Kiểm thử thành công trên dữ liệu giả lập không chứng minh tờ khai từ bộ thật đã chính xác.

```powershell
npm test
npm run build
```

Kiểm thử dùng bộ chứng từ thật tại `SAMPLE_DIR`, kiểm tra số liệu, chọn sheet, phát hiện sai lệch và đọc lại Excel tiếng Việt. Kết quả thử local lưu tại `output/To_khai_nhap_GRW_local.xlsx`. Tài liệu nghiệp vụ được giữ ngoài Git. Không commit `.env`, `data/`, `output/`.
