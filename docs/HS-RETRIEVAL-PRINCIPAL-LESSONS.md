# HS Retrieval + Principal Function — Kinh nghiệm tối ưu

Cập nhật: 2026-09-23

Mục đích của tài liệu này là lưu lại các bài học đã rút ra trong quá trình tối ưu thuật toán gợi ý HS, để lần sau tiếp tục không lặp lại các thử sai cũ. Đây là **kinh nghiệm thiết kế + regression knowledge**, không phải cache câu trả lời AI và không được coi là nguồn pháp lý để kết luận HS.

## Nguyên tắc đã chốt

1. **Retrieval score không phải xác suất đúng.**
   - UI phải gọi là "Điểm xếp hạng".
   - Điểm cao chỉ cho biết ứng viên được retrieval ưu tiên.
   - AI/người dùng vẫn phải kiểm tra chức năng chính, cấu tạo, vật liệu và điều kiện phân nhóm.

2. **Không được biến suy đoán của planner thành sự thật.**
   - Feature dùng cho principal-function reasoning chỉ lấy từ dữ liệu người dùng/catalogue.
   - Query, synonym, chapter hint do AI planner sinh ra chỉ dùng để mở rộng tìm kiếm.
   - Planner không được tự thêm chức năng như "làm lạnh", "khuấy", "MES" rồi engine coi đó là facts.

3. **Không neo vào tên thương mại hoặc hình dạng.**
   - "tủ", "cabinet", "storage" không đồng nghĩa với 8418.
   - Phải tách hình dạng khỏi chức năng thực tế của thiết bị.

4. **Giữ nhiều heading cạnh tranh.**
   - Nếu hàng đa chức năng hoặc thiếu fact quyết định, retrieval phải mở ít nhất các heading hợp lý cạnh tranh.
   - Không chọn chapter quá sớm rồi loại các hướng khác.

5. **Không boost cả heading một cách mù quáng.**
   - Ví dụ giả thuyết 8479 không có nghĩa mọi mã 8479 đều tốt.
   - Phải tiếp tục phân biệt chức năng con ở cấp subheading/8 số.

6. **Thông số định lượng là tín hiệu mạnh khi nomenclature phụ thuộc ngưỡng.**
   - Điện áp, công suất, dung tích, mức tiêu tán... phải được dùng ở cấp phân nhóm khi có liên quan.
   - Nếu thiếu thông số quyết định thì engine phải hỏi/báo thiếu thay vì tự suy ra.

7. **Mã nội bộ ngắn không được match với từ tự nhiên.**
   - Bug đã gặp: code lịch sử "AP" bị match với chữ "áp" trong "điện áp".
   - Mã rất ngắn chỉ đáng tin nếu còn có model/mô tả hỗ trợ.

8. **Kho HS nội bộ chỉ là ưu tiên khi match mạnh.**
   - Exact model / exact code đáng tin / mô tả tương đồng mạnh.
   - Không còn fallback lịch sử ngưỡng thấp kiểu 12%.

9. **Principal-only candidate không được auto-fill.**
   - Candidate được mở ra nhờ giả thuyết chức năng có thể có score retrieval cao.
   - Nếu `retrievalOnly=true`, app không được tự điền chỉ vì điểm cao.

10. **Ứng viên sai bản chất phải bị phạt mạnh.**
    - "Thiết bị làm lạnh đồ uống" không phù hợp với tủ quản lý kem hàn nếu không có công dụng đồ uống.
    - "Quầy/tủ trưng bày" không phù hợp chỉ vì đều có chữ tủ.
    - Biến thể "không hoạt động bằng điện" phải bị loại khi hàng có điện áp/công suất.

## Các regression case đang giữ

File máy đọc được:

`tests/fixtures/hs-retrieval-cases.json`

Test:

`tests/hs-retrieval-regression.test.js`

Các case hiện có:

- SM-SE300P solder paste storage cabinet
  - phải mở hướng 8479
  - 84798969 phải lên trên 84186910/84181091
  - không tự kết luận nếu thiếu fact chức năng chính

- Solar inverter
  - heading 8504
  - trong heading phải ưu tiên 85044040, không để transformer/charger đứng ngang inverter

- IGBT power transistor
  - heading 8541
  - trong heading phải ưu tiên nhánh transistor 85412; với mô tả power IGBT thì 85412900 phải nổi lên

- Beverage cooler
  - khi "làm lạnh đồ uống" được nêu trực tiếp, 84186910 phải được ưu tiên

- Electric mixer
  - 84798210 phải vượt biến thể không hoạt động bằng điện

- Insulated cable 6kV
  - điện áp > 1.000 V phải mở/ưu tiên nhánh 854460

## Case SM-SE300P — bài học cụ thể

Input tối thiểu:

```text
Tủ lưu trữ kem hàn thông minh
model SM-SE300P
AC 220V/50Hz
2,2kW
```

Không được tự coi:
- "tủ" = refrigerator;
- "lưu trữ" = 8418;
- AI planner nói có mixing/cooling = fact thật.

Phân tích đúng ở mức dữ liệu hiện có:
- observed: kem hàn, lưu trữ, thông minh, hoạt động bằng điện;
- giả thuyết cạnh tranh:
  - 8479: máy chuyên dụng có chức năng riêng biệt;
  - 8418: chỉ khi xác nhận thiết bị thực sự tạo lạnh và làm lạnh là chức năng chính;
- facts còn thiếu:
  - có tạo lạnh chủ động không;
  - có hồi nhiệt không;
  - có khuấy/trộn không;
  - có cấp phát tự động không;
  - có FIFO/MES/truy xuất không.

Mục tiêu retrieval là **đưa đúng các hướng cạnh tranh cho AI/người dùng so sánh**, không phải tự biến 84798969 thành kết luận pháp lý.

## Cách tiếp tục tối ưu

Mỗi khi phát hiện một failure mode mới:

1. Viết lại nguyên nhân sai ở tài liệu này.
2. Tạo một fixture tối thiểu tái hiện lỗi.
3. Thêm expectation ở regression test.
4. Sau đó mới sửa ranking/feature rules.
5. Chạy toàn bộ regression để bảo đảm sửa case mới không làm hỏng case cũ.

Không ghi một kết luận HS mới vào rule chỉ vì một AI bên ngoài trả như vậy. Chỉ ghi các **quy tắc reasoning có thể kiểm thử** và các **case regression**.

## Bài học bổ sung từ vòng tối ưu 2026-09-23

11. **Không để score bị bão hòa ở 1.0.**
    - Nếu cộng nhiều boost rồi clamp thẳng 0..1, nhiều mã trong cùng heading cùng thành 100% và mất thứ tự.
    - Score hiện được chuẩn hóa bằng hàm đơn điệu để giữ khoảng cách xếp hạng; vẫn chỉ là ranking score.

12. **Đúng heading chưa đủ — phải reasoning tiếp xuống subheading.**
    - Inverter: 8504 đúng nhưng phải đưa 85044040 lên trên transformer/charger/rectifier.
    - IGBT/transistor: 8541 đúng nhưng phải ưu tiên nhánh transistor 85412.
    - Mixer điện: phải phân biệt 84798210 với biến thể không hoạt động bằng điện.
    - Cáp >1.000 V: thông số điện áp phải đưa retrieval sang 854460.

13. **AI planner chỉ được boost mềm.**
    - Heading/chapter do planner gợi ý không được tạo penalty lớn cho các chapter khác.
    - Prefix từ mô tả người dùng và principal-function deterministic đáng tin hơn planner hints.

14. **Regression phải chạy được khi mạng/Gemini/GPT chết.**
    - Bộ test retrieval + principal function dùng tariff cache local, không phụ thuộc AI/network.
    - Nhờ vậy lần sau có Stop, timeout hoặc quota lỗi vẫn biết chính xác thuật toán deterministic đã đạt đến đâu.

15. **Kinh nghiệm tối ưu được lưu dưới dạng test, không lưu câu trả lời AI làm chân lý.**
    - Một kết quả AI bên ngoài chỉ được dùng để phát hiện failure mode.
    - Khi đã hiểu failure mode, chuyển nó thành rule tổng quát + fixture regression.


## Failure mode: mô tả bổ sung làm đổi bản chất retrieval

Case phát hiện:

```text
Tên sản phẩm: Bảng trắng di động
Mô tả bổ sung: có bánh xe
```

Lỗi cũ:
- Tên + mô tả bổ sung bị ghép thành một bag-of-words duy nhất.
- "bánh xe" làm retrieval kéo sang xe, bánh răng, khung nâng, thiết bị vận chuyển.
- Core match lịch sử "Bảng trắng di động" từ 86% tụt xuống ~43% và mất strongMatch.

Quy tắc mới:
1. Tách `primaryDescription` (bản chất/tên hàng) khỏi `supplementalDescription` (thuộc tính bổ sung).
2. Core identity luôn có trọng số cao hơn.
3. Mô tả bổ sung chỉ được ảnh hưởng mạnh khi nêu:
   - chức năng chính;
   - vật liệu/cấu tạo;
   - model;
   - thông số kỹ thuật/điều kiện phân nhóm.
4. Thuộc tính phụ như bánh xe, màu sắc, khung, tay cầm có trọng số rất thấp.
5. Mô tả bổ sung không được làm giảm điểm của core match lịch sử; nó chỉ có thể hỗ trợ thêm.
6. Nếu có strong history anchor >= 80%, UI chỉ hiển thị:
   - lịch sử mạnh;
   - mã cùng heading;
   - hoặc ứng viên có principal-function fit thực sự mạnh.
7. "Bảng trắng / whiteboard" được nhận diện deterministic là domain `writing-board`, mở heading 9610 và ưu tiên 96100090 nếu không phải school slate.

Regression:
- `mobile-whiteboard` -> 96100090
- `mobile-whiteboard-with-wheels` -> vẫn 96100090
- thêm "có bánh xe" không được đổi core match lịch sử 96100090.


## Failure mode: kết quả đúng nhưng chỉ show 1 mã + lookup không mô tả bị chậm

Phát hiện 2026-09-23:

- Khi có strong history anchor (ví dụ `Bảng trắng di động -> 96100090`), UI trước đó lọc quá gắt nên chỉ còn 1 mã.
- Người dùng vẫn cần xem các mã sát cấu trúc để đối chiếu điều kiện phân nhóm 8 số.
- Với lookup đơn lẻ đã có lịch sử khớp mạnh, gọi thêm AI retrieval planner là dư thừa và làm chậm đáng kể.

### Quy tắc mới về mã tham khảo

1. Mã chính vẫn được ưu tiên theo lịch sử/principal reasoning.
2. Luôn bổ sung tối đa một số mã **cùng phân nhóm 6 số** nếu tồn tại.
3. Các mã này phải được gắn nhãn rõ là `referenceAlternative`, không có score giả tạo.
4. Lý do hiển thị: cùng phân nhóm 6 số, dùng để soát điều kiện phân nhóm 8 số.
5. Không quay lại show hàng loạt lexical candidate rác chỉ để đủ số lượng.

Ví dụ:

```text
96100090  <- mã chính
96100010  <- tham khảo cùng phân nhóm 961000
```

### Quy tắc mới về tốc độ

Nếu lookup là 1 mặt hàng và kho HS nội bộ có match mạnh:
- score >= 0.82;
- exact model/code, hoặc description-phrase được principal-function deterministic xác nhận cùng heading;

thì dùng **strong-history fast path**:
- không gọi AI retrieval planner;
- không gọi Gemini chỉ để xác nhận lại một lịch sử đã đủ mạnh;
- dùng local history + tariff cache + principal reasoning;
- vẫn show sibling alternatives để người dùng soát.

Case đo thực tế:
- trước tối ưu: lookup `Bảng trắng di động` từng mất khoảng 21-33 giây do:
  - Gemini retrieval planner;
  - 1 key trả 503 rồi xoay key;
  - thêm 1 lượt Gemini chọn HS.
- sau fast path:
  - lượt đầu khoảng 3-4 giây (chủ yếu load tariff/cache);
  - các lượt sau có cache khoảng 1-2 giây trên môi trường hiện tại.

### Lưu ý testing/cache

`skipCache=true` phải bỏ qua **cả đọc và ghi cache**. Self-test/fake AI không được làm nóng hoặc làm bẩn cache production, vì sẽ tạo cảm giác một biến thể input nhanh hơn biến thể khác một cách giả tạo.
