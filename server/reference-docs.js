import fs from "node:fs/promises";
import fsSync from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function formatBytes(bytes) {
  if (!bytes || bytes <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB"];
  const i = Math.floor(Math.log(bytes) / Math.log(1024));
  return `${(bytes / Math.pow(1024, i)).toFixed(i === 0 ? 0 : 1)} ${units[i]}`;
}

const REFERENCE_DOCS = [
  // 1. Chú giải HS
  {
    id: "chu-giai-hs-quang-ninh",
    name: "Chú giải HS code - Quảng Ninh Customs NEW.pdf",
    category: "chu_giai",
    type: "pdf",
    sourcePaths: [
      path.join(root, "data", "reference-materials", "Chú giải HS code - Quảng Ninh Customs NEW.pdf"),
      path.join("C:\\Users\\VuTQ\\Downloads", "Chú giải HS code - Quảng Ninh Customs NEW.pdf"),
    ],
    title: "Chú giải chi tiết HS Code 2022 (Hải quan Quảng Ninh)",
    role: "Nguồn chú giải chi tiết 97 chương HS code. Dùng để trích dẫn nguyên văn cho 1.200 nhóm HS 4 số (Headings).",
    citation: "Tài liệu số hóa 1.756 trang. Trích dẫn nguyên văn câu mô tả, định nghĩa, phạm vi áp dụng và trường hợp loại trừ.",
    badge: "Chú giải HS · 1.756 trang",
  },
  {
    id: "hs-explanatory-notes-json",
    name: "data/hs-explanatory-notes.json",
    category: "chu_giai",
    type: "json",
    sourcePaths: [path.join(root, "data", "hs-explanatory-notes.json")],
    title: "Cơ sở tri thức Chú giải 1.200 nhóm HS (Đã số hóa)",
    role: "Dữ liệu tri thức 1.200 nhóm HS 4 số được bóc tách và tích hợp vào biểu thuế 19k để AI tra cứu tên sản phẩm vắn tắt.",
    citation: "Tự động kích hoạt khi người dùng xem chi tiết nguyên văn chú giải tại cột Ghi chú.",
    badge: "Dữ liệu chú giải · 1.200 nhóm",
  },

  // 2. Công văn & Nghị định
  {
    id: "cv-1810-tchq-chu-giai-sen",
    name: "Cong van 1810_TCHQ_TXNK_Chu giai sen 2022 moi nhat (1).pdf",
    category: "cong_van",
    type: "pdf",
    sourcePaths: [
      path.join(root, "data", "reference-materials", "Cong van 1810_TCHQ_TXNK_Chu giai sen 2022 moi nhat (1).pdf"),
      path.join("C:\\Users\\VuTQ\\Downloads", "Cong van 1810_TCHQ_TXNK_Chu giai sen 2022 moi nhat (1).pdf"),
    ],
    title: "Công văn 1810/TCHQ-TXNK - Chú giải SEN 2022 mới nhất",
    role: "Văn bản pháp lý của Tổng cục Hải quan ban hành Bản Chú giải chi tiết Hệ thống Hài hòa mô tả và mã hóa hàng hóa (HS 2022).",
    citation: "3.279 trang Chú giải SEN chính thức có dấu chữ ký của Tổng cục Hải quan.",
    badge: "Công văn TCHQ · 3.279 trang",
  },
  {
    id: "nd-44-giam-vat-signed",
    name: "NĐ 44_2023_ND-CP_30062023-giảm VAT_signed.pdf",
    category: "cong_van",
    type: "pdf",
    sourcePaths: [
      path.join(root, "data", "reference-materials", "NĐ 44_2023_ND-CP_30062023-giảm VAT_signed.pdf"),
      path.join("C:\\Users\\VuTQ\\Downloads", "NĐ 44_2023_ND-CP_30062023-giảm VAT_signed.pdf"),
    ],
    title: "Nghị định 44/2023/NĐ-CP - Chính sách giảm thuế GTGT (VAT)",
    role: "Quy định chi tiết chính sách giảm thuế GTGT (VAT) từ 10% xuống 8% và danh mục các mặt hàng không được giảm.",
    citation: "105 trang bản ký chính thức; kèm Phụ lục I, II, III phân loại hàng hóa phục vụ AI gợi ý và cảnh báo thuế VAT.",
    badge: "Nghị định Chính phủ · Giảm VAT",
  },

  // 3. Biểu thuế
  {
    id: "bieu-thue-xnk-2026",
    name: "BIEU THUE XNK 2026.04.05.xlsx",
    category: "bieu_thue",
    type: "xlsx",
    sourcePaths: [
      path.join(root, "data", "reference-materials", "BIEU THUE XNK 2026.04.05.xlsx"),
      path.join("C:\\Users\\VuTQ\\Downloads", "BIEU THUE XNK 2026.04.05.xlsx"),
    ],
    title: "Biểu thuế Xuất nhập khẩu Việt Nam 2026 (Full 19.000 dòng HS)",
    role: "Biểu thuế XNK chính thức chứa hơn 19.000 dòng mã HS 8 số, thuế NK thông thường, NK ưu đãi, thuế VAT và thuế XK.",
    citation: "Bao gồm Sheet BT2026 (19.000+ mã HS) và Sheet XK (thuế suất xuất khẩu).",
    badge: "Biểu thuế 2026 · 19.000 dòng HS",
  },
  {
    id: "tariff-cache-json",
    name: "data/tariff-cache.json",
    category: "bieu_thue",
    type: "json",
    sourcePaths: [path.join(root, "data", "tariff-cache.json")],
    title: "Bộ nhớ đệm Biểu thuế 19.000 dòng kết hợp Chú giải HS",
    role: "Cơ sở dữ liệu biểu thuế đã nén và đồng bộ từ khóa chú giải để tra cứu offline siêu tốc (dưới 10ms).",
    citation: "Được nạp sẵn trong hệ thống phục vụ luồng tra cứu Ưu tiên 2.",
    badge: "Cache Biểu thuế · Tra cứu tức thì",
  },

  // 4. Tài liệu kỹ thuật phần mềm
  {
    id: "readme-md",
    name: "README.md",
    category: "system_manual",
    type: "md",
    sourcePaths: [path.join(root, "README.md")],
    title: "Hướng dẫn cài đặt & Vận hành phần mềm",
    role: "Tài liệu hướng dẫn chạy ứng dụng trên máy local, cấu hình cổng mạng, bảo mật API key và kiến trúc các tầng xử lý.",
    citation: "Tài liệu kỹ thuật chính thức của dự án Tờ Khai Local.",
    badge: "Hướng dẫn kỹ thuật",
  },
  {
    id: "reading-rules-md",
    name: "docs/READING-RULES.md",
    category: "system_manual",
    type: "md",
    sourcePaths: [path.join(root, "docs", "READING-RULES.md")],
    title: "Quy tắc đọc chứng từ & Logic trích xuất AI",
    role: "Quy chuẩn bóc tách hóa đơn thương mại (Invoice), bảng kê đóng gói (Packing List), đối chiếu tờ khai và cơ chế tự động khớp.",
    citation: "Quy chuẩn nghiệp vụ hải quan tích hợp trong bộ đọc local và prompt AI.",
    badge: "Quy tắc nghiệp vụ",
  },
  {
    id: "todo-md",
    name: "docs/TODO.md",
    category: "system_manual",
    type: "md",
    sourcePaths: [path.join(root, "docs", "TODO.md")],
    title: "Kế hoạch nâng cấp & Định hướng tính năng",
    role: "Danh mục các tính năng đang phát triển, tối ưu hóa tốc độ, nâng cao độ chính xác và mở rộng bộ đọc.",
    citation: "Lộ trình phát triển phần mềm.",
    badge: "Lộ trình phát triển",
  },
];

function resolveFilePath(doc) {
  for (const p of doc.sourcePaths || []) {
    if (fsSync.existsSync(p)) return p;
  }
  return null;
}

export function getAllReferenceDocs() {
  const all = [];
  for (const item of REFERENCE_DOCS) {
    const resolved = resolveFilePath(item);
    let size = 0;
    let exists = false;
    if (resolved) {
      exists = true;
      try {
        const stat = fsSync.statSync(resolved);
        size = stat.size;
      } catch {}
    }
    all.push({
      id: item.id,
      name: item.name,
      category: item.category,
      type: item.type,
      title: item.title,
      role: item.role,
      citation: item.citation,
      badge: item.badge,
      exists,
      fullPath: resolved || item.sourcePaths[0],
      size,
      formattedSize: formatBytes(size),
      canView: ["pdf", "md", "json", "xlsx", "xls"].includes(item.type),
      canDownload: true,
      downloadUrl: `/api/reference-docs/download?id=${encodeURIComponent(item.id)}`,
      viewUrl: `/api/reference-docs/view?id=${encodeURIComponent(item.id)}`,
    });
  }
  return all;
}

export function findDocById(id) {
  const all = getAllReferenceDocs();
  return all.find((d) => d.id === id) || null;
}
