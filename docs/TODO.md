# TODO suy nghĩ tiếp

## AI trong luồng tạo tờ khai

- AI không phải bước thay thế người khai, mà là lớp hỗ trợ sau khi code đã đọc local trước.
- Tác dụng chính của AI hiện tại:
  - Gợi ý mã HS Việt Nam 8 chữ số cho từng dòng hàng.
  - Đọc PDF/ảnh hoặc chứng từ có bố cục lạ mà parser local chưa xử lý được.
  - Bổ sung dữ liệu thiếu như container, seal, thông tin booking/vận đơn khi chứng từ không đọc được bằng rule.
  - Đối chiếu mâu thuẫn giữa Invoice/Packing List/Booking/Arrival Notice và nêu rõ phần cần người dùng soát.
- AI phải trả kèm lý do, nguồn chứng từ và mức cần kiểm tra; không tự coi gợi ý HS là kết luận pháp lý.
- Dữ liệu do AI sinh ra cần sửa được ngay trên giao diện Copy ECUS trước khi copy sang ECUS.

## Ngữ cảnh trước khi gọi AI

- Không gọi AI trần ngay khi có file. Cần cung cấp ngữ cảnh nghiệp vụ trước để AI hiểu hồ sơ.
- Ngữ cảnh nên gồm:
  - Doanh nghiệp thường khai loại hình nào.
  - Mặt hàng hay gặp, model, công dụng, vật liệu, catalogue nếu có.
  - HS đã dùng trước đây và lý do phân loại.
  - Cơ quan Hải quan, mã kho/cảng, mã nước, điều kiện giao hàng, phương thức vận tải hay dùng.
  - Quy tắc nội bộ: trường nào được tự điền, trường nào chỉ gợi ý.
- Sau mỗi lượt AI, lưu trace Markdown để làm giàu tài liệu. Chỉ chuyển trace thành rule local sau khi người dùng duyệt và có test.

## Cách import file

- Nên quy định import theo loại chứng từ, không ném tất cả vào một nhóm chung.
- Các nhóm import nên cân nhắc:
  - Hóa đơn / Packing List: invoice, packing list, bảng hàng, trị giá, số lượng, trọng lượng.
  - Booking / Vận đơn / Arrival Notice: booking, B/L, tàu/chuyến, cảng, ETA/ETD, kiện, trọng lượng đối chiếu.
  - Container / Seal: ảnh container, ảnh seal.
  - Catalogue / C/O / chứng từ chuyên ngành: hỗ trợ HS, xuất xứ, chính sách mặt hàng.
  - Khác: tài liệu bổ sung, chỉ gửi AI khi cần.
- Khi người dùng import bằng button riêng, app gắn role ngay từ đầu để AI và parser hiểu đúng ngữ cảnh.
- Vẫn cho phép sửa role nếu người dùng import nhầm.

## Thứ tự xử lý mong muốn

1. Người dùng import chứng từ theo loại.
2. Code parse local trước:
   - Excel đọc sheet, tiêu đề cột, dòng hàng, tổng tiền, trọng lượng.
   - PDF có text thì bóc text trước.
   - Ảnh hoặc PDF scan thì đánh dấu cần AI/OCR.
3. Code điền các trường chắc chắn và lập danh sách thiếu/nghi ngờ.
4. AI chỉ xử lý phần còn thiếu hoặc phần parser local chưa đủ chắc.
5. Người dùng sửa dữ liệu trên giao diện Copy ECUS.
6. Người dùng copy/paste sang ECUS.

## Câu hỏi cần quyết định sau

- Có cần làm màn cấu hình ngữ cảnh nghiệp vụ trong app, hay tạm thời đọc từ file Markdown/JSON local?
- Danh sách button import nên cố định bao nhiêu loại để vừa dễ dùng vừa không quá nhiều nút?
- Có cần thư viện HS nội bộ riêng để ưu tiên trước khi gọi AI không?
- Có cần lưu lại bộ chứng từ đã duyệt thành mẫu parser mới để lần sau không gọi AI nữa không?
- Có cần tách rõ chế độ "Đọc local", "Đọc AI bổ sung", và "Đọc AI toàn bộ" trong UI không?
