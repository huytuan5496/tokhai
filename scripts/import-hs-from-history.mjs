import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import XLSX from "xlsx";
import { rememberHs } from "../server/hs-knowledge.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const baseDir = path.join(root, "data", "historical-declarations");

async function main() {
  console.log("=== Bắt đầu nạp tri thức HS từ các bộ tờ khai lịch sử ===");
  if (!fs.existsSync(baseDir)) {
    console.error("Không tìm thấy thư mục:", baseDir);
    process.exit(1);
  }

  let totalImported = 0;

  // ----------------------------------------------------
  // 1. ARKWOOD E31
  // ----------------------------------------------------
  const arkwoodDir = path.join(baseDir, "ARKWOOD_E31", "LÔ 7 E31");
  const arkwoodInvMap = new Map();

  // Đọc hóa đơn để lấy mô tả tiếng Anh/Trung theo mã hàng
  for (const invFile of ["INV, PKL.xlsx", "INVOICE CHOT.xlsx"]) {
    const invPath = path.join(arkwoodDir, invFile);
    if (fs.existsSync(invPath)) {
      const book = XLSX.read(fs.readFileSync(invPath));
      for (const sname of ["发票", book.SheetNames[0]]) {
        const sheet = book.Sheets[sname];
        if (!sheet || !sheet["!ref"]) continue;
        const range = XLSX.utils.decode_range(sheet["!ref"]);
        for (let r = 1; r <= range.e.r; r++) {
          const name = sheet[XLSX.utils.encode_cell({ r, c: 1 })]?.v;
          const code = sheet[XLSX.utils.encode_cell({ r, c: 2 })]?.v;
          if (code && name && !arkwoodInvMap.has(String(code).trim())) {
            arkwoodInvMap.set(String(code).trim(), String(name).trim());
          }
        }
      }
    }
  }

  // Đọc danh sách hàng ARKWOOD
  const arkwoodListPath = path.join(arkwoodDir, "DANH SACH HANG.xlsx");
  if (fs.existsSync(arkwoodListPath)) {
    const book = XLSX.read(fs.readFileSync(arkwoodListPath));
    const sheet = book.Sheets["Sheet1"] || book.Sheets[book.SheetNames[0]];
    const range = XLSX.utils.decode_range(sheet["!ref"]);
    for (let r = 1; r <= range.e.r; r++) {
      const code = String(sheet[XLSX.utils.encode_cell({ r, c: 1 })]?.v || "").trim();
      const desc = String(sheet[XLSX.utils.encode_cell({ r, c: 2 })]?.v || "").trim();
      const hs = String(sheet[XLSX.utils.encode_cell({ r, c: 3 })]?.v || "").replace(/\D/g, "");
      const origin = String(sheet[XLSX.utils.encode_cell({ r, c: 4 })]?.v || "CN").trim();
      const tradeTax = String(sheet[XLSX.utils.encode_cell({ r, c: 16 })]?.v || "").trim();
      const vatTax = String(sheet[XLSX.utils.encode_cell({ r, c: 23 })]?.v || "").trim();

      if (hs.length === 8 && (desc || code)) {
        const invName = arkwoodInvMap.get(code) || "";
        const fullDesc = invName ? `${desc} [Invoice: ${invName}]` : desc;
        await rememberHs(
          {
            code,
            description: fullDesc,
            origin: origin || "CN",
            hsCode: hs,
          },
          {
            source: "ARKWOOD E31 (TK 108439099640)",
            note: `Biểu thuế: ${tradeTax || "B01"}, VAT: ${vatTax || "VK120"} | TK 108439099640`,
          },
        );
        totalImported++;
      }
    }
    console.log(`- Đã nạp xong bộ ARKWOOD E31.`);
  }

  // ----------------------------------------------------
  // 2. GROWATT E11
  // ----------------------------------------------------
  const grwDir = path.join(baseDir, "GROWATT_E11", "NHẬP QTE ĐƯỜNG BỘ GRW");
  const grwInvMap = new Map();

  const grwInvPath = path.join(grwDir, "陆运PL&IV清关资料-6580015322-20260828002B-深古.xlsx");
  if (fs.existsSync(grwInvPath)) {
    const book = XLSX.read(fs.readFileSync(grwInvPath));
    for (const sname of ["INV", "INV+深古", book.SheetNames[0]]) {
      const sheet = book.Sheets[sname];
      if (!sheet || !sheet["!ref"]) continue;
      const range = XLSX.utils.decode_range(sheet["!ref"]);
      for (let r = 1; r <= range.e.r; r++) {
        const matNo = sheet[XLSX.utils.encode_cell({ r, c: 1 })]?.v;
        const engName = sheet[XLSX.utils.encode_cell({ r, c: 8 })]?.v;
        if (matNo && engName && !grwInvMap.has(String(matNo).trim())) {
          grwInvMap.set(String(matNo).trim(), String(engName).trim());
        }
      }
    }
  }

  const grwListFiles = ["Administrator_Book1.xls", "TÊN HÀNG.xlsx"];
  for (const listFile of grwListFiles) {
    const listPath = path.join(grwDir, listFile);
    if (!fs.existsSync(listPath)) continue;
    const book = XLSX.read(fs.readFileSync(listPath));
    const sheet = book.Sheets["Sheet1"] || book.Sheets[book.SheetNames[0]];
    const range = XLSX.utils.decode_range(sheet["!ref"]);
    for (let r = 1; r <= range.e.r; r++) {
      const code = String(sheet[XLSX.utils.encode_cell({ r, c: 1 })]?.v || "").trim();
      const desc = String(sheet[XLSX.utils.encode_cell({ r, c: 2 })]?.v || "").trim();
      const hs = String(sheet[XLSX.utils.encode_cell({ r, c: 3 })]?.v || "").replace(/\D/g, "");
      const origin = String(sheet[XLSX.utils.encode_cell({ r, c: 4 })]?.v || "CN").trim();
      const tradeTax = String(sheet[XLSX.utils.encode_cell({ r, c: 13 })]?.v || "").trim();
      const vatTax = String(sheet[XLSX.utils.encode_cell({ r, c: 28 })]?.v || "").trim();

      if (hs.length === 8 && (desc || code)) {
        let extra = "";
        for (const [matNo, engName] of grwInvMap) {
          if (desc.includes(matNo) || code.includes(matNo)) {
            extra = `[Invoice: ${matNo} - ${engName}]`;
            break;
          }
        }
        const fullDesc = extra ? `${desc} ${extra}` : desc;
        await rememberHs(
          {
            code,
            description: fullDesc,
            origin: origin || "CN",
            hsCode: hs,
          },
          {
            source: "GROWATT E11 (TK 108587672320)",
            note: `Biểu thuế: ${tradeTax || "B30"}, VAT: ${vatTax || "VK130"} | TK 108587672320`,
          },
        );
        totalImported++;
      }
    }
  }
  console.log(`- Đã nạp xong bộ GROWATT E11.`);

  // ----------------------------------------------------
  // 3. DKE E15
  // ----------------------------------------------------
  const dkeDir = path.join(baseDir, "DKE_E15", "NHẬP TẠI CHỖ DKE");
  const dkeListFiles = ["ds hang (1).xls", "DKE_Book1.xls"];
  for (const listFile of dkeListFiles) {
    const listPath = path.join(dkeDir, listFile);
    if (!fs.existsSync(listPath)) continue;
    const book = XLSX.read(fs.readFileSync(listPath));
    const sheet = book.Sheets["Sheet1"] || book.Sheets[book.SheetNames[0]];
    const range = XLSX.utils.decode_range(sheet["!ref"]);
    for (let r = 1; r <= range.e.r; r++) {
      const code = String(sheet[XLSX.utils.encode_cell({ r, c: 1 })]?.v || "").trim();
      const desc = String(sheet[XLSX.utils.encode_cell({ r, c: 2 })]?.v || "").trim();
      const hs = String(sheet[XLSX.utils.encode_cell({ r, c: 3 })]?.v || "").replace(/\D/g, "");
      const origin = String(sheet[XLSX.utils.encode_cell({ r, c: 4 })]?.v || "VN").trim();

      if (hs.length === 8 && (desc || code)) {
        await rememberHs(
          {
            code,
            description: desc,
            origin: origin || "VN",
            hsCode: hs,
          },
          {
            source: "DKE E15 (TK 108503019330)",
            note: `TK 108503019330 / 308816729710`,
          },
        );
        totalImported++;
      }
    }
  }
  console.log(`- Đã nạp xong bộ DKE E15.`);

  console.log(`\n===> Hoàn tất nạp dữ liệu! Tổng số lượt lưu/cập nhật: ${totalImported}`);
}

main().catch((err) => {
  console.error("Lỗi:", err);
  process.exit(1);
});