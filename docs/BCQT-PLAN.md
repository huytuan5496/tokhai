# Kế hoạch module Báo cáo quyết toán (BCQT)

Cập nhật: 2026-09-21

## 1. Quyết định kiến trúc đã chốt

BCQT là **một module nghiệp vụ riêng nhưng vẫn nằm trong chính app hiện tại**.

- Không tách thành app riêng.
- Không chạy server/port riêng.
- Không tạo frontend độc lập.
- Trên menu chính chỉ có một mục: **Báo cáo quyết toán**.
- Routing dùng **một route gốc duy nhất** với `:step` để thể hiện từng bước của workflow.

Route dự kiến:

```text
/bao-cao-quyet-toan/:step
```

Các step dự kiến:

```text
/bao-cao-quyet-toan/khoi-tao
/bao-cao-quyet-toan/du-lieu
/bao-cao-quyet-toan/mapping
/bao-cao-quyet-toan/doi-chieu
/bao-cao-quyet-toan/dinh-muc
/bao-cao-quyet-toan/bao-cao
/bao-cao-quyet-toan/kiem-tra
/bao-cao-quyet-toan/xuat-file
```

State của một kỳ quyết toán được giữ xuyên suốt các step. Reload ở step nào phải quay lại đúng step đó.

Không ép wizard cứng: người dùng vẫn có thể chuyển step để xem dữ liệu, nhưng hệ thống phải báo rõ step nào còn thiếu hoặc chưa đủ điều kiện.

## 2. Mục tiêu nghiệp vụ

Không làm theo kiểu "AI tự tạo BCQT".

Luồng mục tiêu:

```text
Dữ liệu Hải quan
+ dữ liệu kho/kế toán
+ dữ liệu sản xuất
+ định mức/BOM
        ↓
Chuẩn hóa dữ liệu
        ↓
Mapping mã
        ↓
Đối chiếu / reconciliation
        ↓
Phát hiện chênh lệch
        ↓
Người dùng xác nhận / giải trình
        ↓
Sinh báo cáo quyết toán
```

Mỗi con số phải truy vết được về nguồn.

## 3. Phạm vi V1 dự kiến

Tập trung vào BCQT năm cho:

- Gia công
- Sản xuất xuất khẩu
- DNCX

Các đầu ra trọng tâm:

- Nguyên liệu, vật tư → Mẫu 15 / dữ liệu tương ứng
- Thành phẩm → Mẫu 15a / dữ liệu tương ứng
- Định mức thực tế → Mẫu 16 / dữ liệu tương ứng

Chưa đưa các trường hợp đặc thù khác vào V1 nếu chưa có nhu cầu thực tế.

## 4. Các nhóm dữ liệu cốt lõi

Thiết kế theo các lớp dữ liệu riêng:

1. Tờ khai Hải quan
2. Danh mục mã hàng
3. Giao dịch kho
4. Giao dịch sản xuất
5. BOM / định mức kỹ thuật
6. Định mức thực tế
7. Báo cáo quyết toán
8. Audit trail / giải trình chênh lệch

## 5. Mapping mã là chức năng cấp một

Một mã hàng có thể khác nhau giữa:

- Hải quan
- ERP
- Kho
- Kế toán
- BOM

Ví dụ:

```text
Hải quan: 010.0029200
ERP:      IGBT-01
Kho:      MAT00042
```

Người dùng xác nhận các mã tương đương một lần và hệ thống lưu lại cho các kỳ sau.

Không tự động hợp nhất mã chỉ dựa trên AI.

## 6. Engine tính toán phải deterministic

Các phép tính tồn kho, phát sinh, định mức thực tế và số liệu báo cáo không giao cho AI.

Dùng phép tính số chính xác, ưu tiên `decimal.js`.

Ví dụ nguyên tắc:

```text
Tồn cuối
= Tồn đầu
+ Nhập trong kỳ
- Tái xuất
- Chuyển mục đích / tiêu thụ nội địa / tiêu hủy
- Xuất sản xuất
- Xuất khác
```

Nếu số sổ kế toán và số tính từ giao dịch không khớp, hệ thống phải báo phần chênh lệch cụ thể.

## 7. Màn hình / workflow dự kiến

### Bước 1 - Khởi tạo kỳ
- Doanh nghiệp
- MST
- Năm tài chính
- Loại hình
- Cơ sở sản xuất
- Cơ quan Hải quan quản lý

### Bước 2 - Dữ liệu
- Import dữ liệu tờ khai
- Import kho/kế toán
- Import dữ liệu sản xuất
- Import BOM/định mức

### Bước 3 - Mapping
- Mapping mã Hải quan ↔ ERP ↔ kho ↔ kế toán
- Mapping đơn vị tính
- Mapping tên hàng
- Lưu mapping tái sử dụng

### Bước 4 - Đối chiếu
- Nhập
- Xuất
- Tồn
- Sản xuất
- Thành phẩm
- Tái xuất
- Tiêu hủy
- Chuyển mục đích
- Các giao dịch khác

### Bước 5 - Định mức
- BOM / định mức kỹ thuật
- Mức sử dụng thực tế
- Sản lượng thực thu
- Phế liệu / phế phẩm
- WIP nếu cần

### Bước 6 - Báo cáo
- Mẫu 15
- Mẫu 15a
- Mẫu 16
- Các bảng tổng hợp liên quan

### Bước 7 - Kiểm tra
- Sai lệch
- Thiếu mapping
- Âm kho
- Tồn bất thường
- Chênh định mức
- Dòng chưa giải trình
- Dòng chưa xác nhận

### Bước 8 - Xuất file
- Excel
- File kiểm tra nội bộ
- Snapshot dữ liệu kỳ

## 8. Audit trail bắt buộc

Mỗi số tổng hợp phải drill-down được về giao dịch nguồn.

Ví dụ:

```text
Mã NVL: MAT001
Nhập trong kỳ: 125,000 PCE

Nguồn:
- Tờ khai A: 20,000
- Tờ khai B: 50,000
- Phiếu nhập C: 30,000
- Phiếu nhập D: 25,000
-------------------------
Tổng: 125,000
```

Người dùng phải xem được:
- nguồn dữ liệu
- file nguồn
- dòng/cột nếu xác định được
- thời điểm import
- mapping nào được áp dụng
- ai/người dùng đã xác nhận gì

## 9. Vai trò của AI

AI chỉ hỗ trợ:

- Nhận dạng cấu trúc file Excel lạ
- Gợi ý cột
- Gợi ý mapping mã/tên gần giống
- Giải thích chênh lệch
- Hỏi đáp nghiệp vụ
- Gợi ý nguyên nhân sai lệch

AI không được:

- Tự sửa số
- Tự cân kho cho khớp
- Tự xác nhận mapping
- Tự quyết định tồn đầu/cuối
- Tự quyết định định mức thực tế
- Tự đánh dấu báo cáo là đúng

## 10. Định hướng lưu dữ liệu

Module BCQT không nên phụ thuộc hoàn toàn vào JSON draft hiện tại.

Dự kiến cân nhắc database local riêng, ví dụ:

```text
data/settlement.db
```

Các bảng dự kiến:

```text
settlement_period
customs_declaration
customs_item

material_master
product_master
code_mapping
unit_conversion

inventory_transaction
production_transaction
production_order

bom
actual_consumption

settlement_material
settlement_product
settlement_norm

reconciliation_issue
settlement_version
```

Trước khi chọn SQLite package phải kiểm tra khả năng đóng gói portable trên Windows.

## 11. Cấu trúc code dự kiến

Frontend:

```text
src/
  settlement/
    SettlementPage.jsx
    SettlementStepper.jsx
    steps/
      SetupStep.jsx
      DataStep.jsx
      MappingStep.jsx
      ReconcileStep.jsx
      NormStep.jsx
      ReportStep.jsx
      ReviewStep.jsx
      ExportStep.jsx
```

Backend:

```text
server/
  settlement/
    model.js
    import.js
    mapping.js
    reconciliation.js
    norms.js
    reports.js
    validation.js
```

Tách module về code nhưng vẫn dùng chung app, server, auth local và UI shell hiện tại.

## 12. API dự kiến

Giữ namespace riêng trong cùng server hiện tại:

```text
/api/settlement/periods
/api/settlement/import
/api/settlement/mappings
/api/settlement/reconcile
/api/settlement/norms
/api/settlement/reports
/api/settlement/validate
/api/settlement/export
```

API chi tiết sẽ chốt sau khi có bộ dữ liệu BCQT thật.

## 13. Nguyên tắc version / chốt kỳ

Khi kỳ đã chốt:
- Không âm thầm cập nhật lại số liệu.
- Mọi thay đổi phải tạo version mới.
- Giữ lịch sử trước/sau.
- Cho phép so sánh các version.
- Ghi rõ thời điểm, người xác nhận và lý do sửa.

## 14. Chưa được chốt ở thời điểm này

Chưa khóa các phần sau cho đến khi có bộ BCQT thật:

- Field chi tiết của từng mẫu
- Mapping chính xác từng cột file nguồn
- Công thức nghiệp vụ đặc thù
- Cách xử lý WIP
- Phế liệu/phế phẩm
- Nguyên liệu mua trong nước
- Tái nhập / tái chế / sửa chữa
- Gia công lại / thuê ngoài
- Quy tắc quy đổi đơn vị
- Cách nhập dữ liệu ECUS thực tế
- Cấu trúc file đầu ra cuối cùng

## 15. Dữ liệu cần người dùng cung cấp sau

Khi tiếp tục dự án, ưu tiên có:

1. Một bộ BCQT thật đã hoàn thành
2. File tờ khai xuất/nhập trong kỳ
3. File nhập-xuất-tồn kho
4. File dữ liệu sản xuất
5. File BOM/định mức
6. Nếu có: file mapping mã nội bộ

Có thể che thông tin doanh nghiệp nhạy cảm.

Sau khi có dữ liệu thật:
1. Reverse-engineer quy trình
2. Chốt data model
3. Chốt công thức
4. Chốt validation
5. Viết test plan
6. Chỉ sau đó mới code tính năng

---

Trạng thái hiện tại: **ĐÃ CHỐT KIẾN TRÚC SƠ BỘ, CHƯA CODE MODULE BCQT.**
