import pypdf
import re
import json
import os
import time

PDF_PATH = r"C:\Users\VuTQ\Downloads\Chú giải HS code - Quảng Ninh Customs NEW.pdf"
OUTPUT_JSON = os.path.join(os.path.dirname(__file__), "..", "data", "hs-explanatory-notes.json")

# VAT Appendix excluded chapters under ND 44/2023/ND-CP (chemicals, metals, mining, IT, telecom)
ND44_EXCLUDED_CHAPTERS = {
    # Phụ lục I - Hóa chất, kim loại, khai khoáng, than cốc, dầu mỏ
    "25": "Khoáng sản thuộc Phụ lục I NĐ 44/2023/NĐ-CP (áp dụng 10%, không giảm VAT 8%)",
    "26": "Quặng, xỉ thuộc Phụ lục I NĐ 44/2023/NĐ-CP (áp dụng 10%, không giảm VAT 8%)",
    "27": "Than, dầu mỏ, khoáng sản tinh chế thuộc Phụ lục I NĐ 44/2023/NĐ-CP (10%)",
    "28": "Hóa chất vô cơ thuộc Phụ lục I NĐ 44/2023/NĐ-CP (áp dụng 10%)",
    "29": "Hóa chất hữu cơ thuộc Phụ lục I NĐ 44/2023/NĐ-CP (áp dụng 10%)",
    "31": "Phân bón (chịu thuế suất riêng theo luật VAT)",
    "38": "Sản phẩm hóa chất thuộc Phụ lục I NĐ 44/2023/NĐ-CP (áp dụng 10%)",
    "72": "Sắt thép thuộc Phụ lục I NĐ 44/2023/NĐ-CP (áp dụng 10%, không giảm VAT)",
    "73": "Sản phẩm bằng sắt thép thuộc Phụ lục I NĐ 44/2023/NĐ-CP (áp dụng 10%)",
    "74": "Đồng và sản phẩm bằng đồng thuộc Phụ lục I NĐ 44/2023/NĐ-CP (áp dụng 10%)",
    "75": "Niken thuộc Phụ lục I NĐ 44/2023/NĐ-CP (áp dụng 10%)",
    "76": "Nhôm và sản phẩm bằng nhôm thuộc Phụ lục I NĐ 44/2023/NĐ-CP (áp dụng 10%)",
    "78": "Chì và sản phẩm bằng chì thuộc Phụ lục I NĐ 44/2023/NĐ-CP (áp dụng 10%)",
    "79": "Kẽm và sản phẩm bằng kẽm thuộc Phụ lục I NĐ 44/2023/NĐ-CP (áp dụng 10%)",
    "80": "Thiếc thuộc Phụ lục I NĐ 44/2023/NĐ-CP (áp dụng 10%)",
    "81": "Kim loại cơ bản khác thuộc Phụ lục I NĐ 44/2023/NĐ-CP (áp dụng 10%)",
    # Phụ lục III - CNTT và Viễn thông
    "84": "Thiết bị xử lý dữ liệu tự động / CNTT thuộc Phụ lục III NĐ 44/2023/NĐ-CP (áp dụng 10% nếu là thiết bị CNTT; các máy khác áp dụng 8% nếu không nằm trong phụ lục loại trừ)",
    "85": "Thiết bị điện tử, viễn thông, linh kiện bán dẫn thuộc Phụ lục III NĐ 44/2023/NĐ-CP (áp dụng 10% nếu thuộc danh mục CNTT; hàng điện gia dụng/công nghiệp thông thường áp dụng 8%)",
}

def clean_page_text(text):
    lines = []
    for l in text.splitlines():
        trimmed = l.strip()
        if not trimmed:
            continue
        if re.match(r'^\d{1,4}$', trimmed):
            continue
        lines.append(trimmed)
    return "\n".join(lines)

def main():
    print(f"Bắt đầu trích xuất chú giải HS từ: {PDF_PATH}")
    if not os.path.exists(PDF_PATH):
        print("Lỗi: Không tìm thấy file PDF!")
        return

    t0 = time.time()
    reader = pypdf.PdfReader(PDF_PATH)
    total_pages = len(reader.pages)
    print(f"Tổng số trang: {total_pages}. Đang xử lý từng trang...")

    heading_pattern = re.compile(r'(?:^|\n)\s*(\d{2}\.\d{2})\s*[-–]\s*([^\n\r]+)')
    subheading_pattern = re.compile(r'(?:^|\n)\s*(\d{4}\.\d{2}|\d{6})\s*[-–]\s*([^\n\r]+)')

    headings_dict = {}
    current_heading = None
    accumulated_lines = []
    current_page = 8

    for page_idx in range(7, total_pages):
        page_num = page_idx + 1
        raw_text = reader.pages[page_idx].extract_text() or ""
        cleaned = clean_page_text(raw_text)

        matches = list(heading_pattern.finditer(cleaned))
        
        if not matches:
            if current_heading:
                accumulated_lines.append(cleaned)
            continue

        last_pos = 0
        for m in matches:
            h_code = m.group(1).replace(".", "")
            h_title = m.group(2).strip()
            start_pos = m.start()

            if current_heading:
                preceding = cleaned[last_pos:start_pos].strip()
                if preceding:
                    accumulated_lines.append(preceding)
                
                full_excerpt = "\n".join(accumulated_lines).strip()
                if len(full_excerpt) > 4500:
                    excerpt_trimmed = full_excerpt[:4500] + "...\n[Xem tiếp nguyên văn trong tài liệu gốc]"
                else:
                    excerpt_trimmed = full_excerpt

                headings_dict[current_heading]["excerpt"] = excerpt_trimmed
                subs = {}
                for sm in subheading_pattern.finditer(full_excerpt):
                    sub_code = sm.group(1).replace(".", "")
                    sub_title = sm.group(2).strip()
                    if sub_code not in subs:
                        subs[sub_code] = sub_title
                headings_dict[current_heading]["subheadings"] = subs

            chapter = h_code[:2]
            vat_note = ND44_EXCLUDED_CHAPTERS.get(chapter, "Mặt hàng áp dụng thuế suất thuế GTGT 8% nếu không thuộc danh mục loại trừ tại các Phụ lục I, II, III Nghị định 44/2023/NĐ-CP (hoặc văn bản giảm VAT tương ứng).")
            
            current_heading = h_code
            current_page = page_num
            accumulated_lines = [f"{m.group(1)} - {h_title}"]
            last_pos = m.end()

            headings_dict[h_code] = {
                "heading": f"{h_code[:2]}.{h_code[2:]}",
                "headingCode": h_code,
                "chapter": chapter,
                "title": h_title,
                "page": current_page,
                "sourceFile": "Chú giải HS code - Quảng Ninh Customs NEW.pdf",
                "officialDispatch": "Công văn 1810/TCHQ-TXNK Chú giải chi tiết HS 2022 (Tổng cục Hải quan)",
                "vatReference": "NĐ 44_2023_ND-CP_30062023-giảm VAT_signed.pdf",
                "vatNote": vat_note,
                "excerpt": "",
                "subheadings": {}
            }

        if last_pos < len(cleaned) and current_heading:
            accumulated_lines.append(cleaned[last_pos:].strip())

    if current_heading and accumulated_lines:
        headings_dict[current_heading]["excerpt"] = "\n".join(accumulated_lines).strip()[:4500]

    print(f"Đã bóc tách thành công: {len(headings_dict)} nhóm HS 4 số từ 97 chương.")
    print(f"Thời gian bóc tách PDF: {(time.time() - t0):.1f} giây.")

    os.makedirs(os.path.dirname(OUTPUT_JSON), exist_ok=True)
    with open(OUTPUT_JSON, "w", encoding="utf-8") as f:
        json.dump({
            "updatedAt": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
            "totalHeadings": len(headings_dict),
            "source": "Chú giải HS code - Quảng Ninh Customs NEW.pdf (Cục Hải quan tỉnh Quảng Ninh)",
            "officialReferences": [
                "Công văn 1810/TCHQ-TXNK ngày 26/04/2024 của Tổng cục Hải quan về Chú giải chi tiết HS 2022 & Chú giải SEN",
                "Nghị định 44/2023/NĐ-CP ngày 30/06/2023 của Chính phủ về giảm thuế giá trị gia tăng"
            ],
            "headings": headings_dict
        }, f, ensure_ascii=False, indent=2)

    print(f"Đã ghi cơ sở dữ liệu chú giải HS ra: {OUTPUT_JSON}")
    sample_9610 = headings_dict.get("9610")
    if sample_9610:
        print("\n--- Kiểm tra nhóm 9610 (Bảng viết/vẽ): ---")
        print("Title:", sample_9610["title"])
        print("Page:", sample_9610["page"])
        print("Excerpt:", sample_9610["excerpt"][:250], "...")

if __name__ == "__main__":
    main()
