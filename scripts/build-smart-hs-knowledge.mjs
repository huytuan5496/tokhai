import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import XLSX from "xlsx";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dataDir = path.join(root, "data");
const jsonFile = path.join(dataDir, "hs-knowledge.json");
const mdFile = path.join(dataDir, "hs-knowledge.md");

const clean = (s) => String(s || "").replace(/\s+/g, " ").trim();
const validHs = (s) => /^\d{8}$/.test(String(s || "").trim());

function canonicalPattern(desc) {
  let s = desc;
  s = s.replace(/^[.#&]+/, "");
  s = s.replace(/#&[A-Z0-9_-]+$/i, "");
  s = s.replace(/#&[0-9]+(?:\/[0-9]+)?/g, "");
  s = s.replace(/^[A-Z0-9_-]+#&/i, "");
  s = s.replace(/^[0-9]+#&/g, "");
  s = s.replace(/^[0-9]+\/\s*/g, "");

  s = s.replace(/\((?:đơn\s*giá|giá)[:\s]*[\d.,]+\s*(?:vnd|usd|cny)[^)]*\)/gi, "");
  s = s.replace(/,\s*\d+\s*(?:tấm|cái|chiếc|bộ|cuộn|pce|pcs|kg|kgm|m2|m3|hộp|thùng|bình|thanh|sợi|ống|pack|pkg|set)\b/gi, "");

  s = s.replace(/Dài\s*[\d.,]+m?\s*[*xX]\s*Rộng\s*[\d.,]+m?(?:\s*[*xX]\s*(?:Cao|Dày)?\s*[\d.,]+m?)?/gi, "");
  s = s.replace(/(?:KT|kích thước)[:\s]*L?[\d.,]+\s*[*xX]\s*W?[\d.,]+(?:\s*[*xX]\s*H?[\d.,]+)?\s*(?:mm|cm|m)?/gi, "");
  s = s.replace(/\b[\d.,]+\s*[*xX]\s*[\d.,]+(?:\s*[*xX]\s*[\d.,]+)?\s*(?:mm|cm|m)\b/gi, "");
  s = s.replace(/\bL[\d.,]+[*xX]W[\d.,]+(?:[*xX]H[\d.,]+)?(?:mm|cm|m)?\b/gi, "");
  s = s.replace(/\b\d+\s*[*xX]\s*\d+\s*(?:mm|cm|m)?\b/gi, "");

  s = s.replace(/\s*,\s*,\s*/g, ", ");
  s = s.replace(/\(\s*\)/g, "");
  s = s.replace(/\s+/g, " ").trim();
  s = s.replace(/^[,;.\s\-*]+|[,;.\s\-*]+$/g, "");
  return s;
}

const normalize = (value) =>
  String(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

const textOf = (item) =>
  [item?.code, item?.model, item?.description, item?.origin]
    .filter(Boolean)
    .join(" ");

const fingerprint = (item, hsCode) =>
  crypto
    .createHash("sha256")
    .update(`${normalize(textOf(item))}|${hsCode}`)
    .digest("hex")
    .slice(0, 20);

async function main() {
  console.log("=== Bắt đầu nạp TOÀN BỘ tri thức HS (bao gồm tất cả mặt hàng như Bảng trắng di động) ===");

  const reportFiles = [
    {
      path: process.env.BAOCAO_GRW_XLS || "",
      sourceName: "Báo cáo XNK GRW (0202177200)",
    },
    {
      path: process.env.BAOCAO_HANAM_XLS || "",
      sourceName: "Báo cáo XNK 2024 Hà Nam (0700828159)",
    },
    {
      path: process.env.BAOCAO_DKE_XLS || "",
      sourceName: "Báo cáo XNK DKE Phú Thọ (2601102916)",
    },
  ].filter((file) => file.path);

  // 1. Tải 92 mặt hàng chuẩn từ 3 bộ ARKWOOD, GROWATT, DKE
  const baseDir = path.join(root, "data", "historical-declarations");
  const finalMap = new Map();

  function recordTaxStats(item, tradeTaxCode, taxRate, vatRate) {
    if (!item._taxStats) {
      item._taxStats = {
        tradeCodes: new Map(),
        taxRates: new Map(),
        vatRates: new Map(),
      };
      if (item.tradeTaxCode) item._taxStats.tradeCodes.set(item.tradeTaxCode, 1);
      if (item.taxRate != null) item._taxStats.taxRates.set(item.taxRate, 1);
      if (item.vatRate != null) item._taxStats.vatRates.set(item.vatRate, 1);
    }
    if (tradeTaxCode) {
      item._taxStats.tradeCodes.set(tradeTaxCode, (item._taxStats.tradeCodes.get(tradeTaxCode) || 0) + 1);
    }
    if (taxRate != null) {
      item._taxStats.taxRates.set(taxRate, (item._taxStats.taxRates.get(taxRate) || 0) + 1);
    }
    if (vatRate != null) {
      item._taxStats.vatRates.set(vatRate, (item._taxStats.vatRates.get(vatRate) || 0) + 1);
    }
  }

  // ARKWOOD E31
  const arkwoodListPath = path.join(baseDir, "ARKWOOD_E31", "LÔ 7 E31", "DANH SACH HANG.xlsx");
  const arkwoodInvPath = path.join(baseDir, "ARKWOOD_E31", "LÔ 7 E31", "INV, PKL.xlsx");
  const arkwoodInvMap = new Map();
  if (fs.existsSync(arkwoodInvPath)) {
    const book = XLSX.read(fs.readFileSync(arkwoodInvPath));
    const sheet = book.Sheets["发票"] || book.Sheets[book.SheetNames[0]];
    const range = XLSX.utils.decode_range(sheet["!ref"]);
    for (let r = 12; r <= range.e.r; r++) {
      const name = sheet[XLSX.utils.encode_cell({ r, c: 1 })]?.v;
      const code = sheet[XLSX.utils.encode_cell({ r, c: 2 })]?.v;
      if (code && name) arkwoodInvMap.set(String(code).trim(), String(name).trim());
    }
  }
  if (fs.existsSync(arkwoodListPath)) {
    const book = XLSX.read(fs.readFileSync(arkwoodListPath));
    const sheet = book.Sheets["Sheet1"] || book.Sheets[book.SheetNames[0]];
    const range = XLSX.utils.decode_range(sheet["!ref"]);
    for (let r = 1; r <= range.e.r; r++) {
      const code = String(sheet[XLSX.utils.encode_cell({ r, c: 1 })]?.v || "").trim();
      const desc = String(sheet[XLSX.utils.encode_cell({ r, c: 2 })]?.v || "").trim();
      const hs = String(sheet[XLSX.utils.encode_cell({ r, c: 3 })]?.v || "").replace(/\D/g, "");
      const origin = String(sheet[XLSX.utils.encode_cell({ r, c: 4 })]?.v || "CN").trim();
      const rawTradeCode = clean(sheet[XLSX.utils.encode_cell({ r, c: 16 })]?.v);
      const rawTaxRate = sheet[XLSX.utils.encode_cell({ r, c: 17 })]?.v;
      const rawVatRate = sheet[XLSX.utils.encode_cell({ r, c: 36 })]?.v;
      const tradeTaxCode = rawTradeCode && rawTradeCode !== "." ? rawTradeCode : "";
      const taxRate = rawTaxRate !== undefined && rawTaxRate !== "" && !isNaN(Number(rawTaxRate)) ? Number(rawTaxRate) : null;
      const vatRate = rawVatRate !== undefined && rawVatRate !== "" && !isNaN(Number(rawVatRate)) ? Number(rawVatRate) : null;

      if (hs.length === 8 && (desc || code)) {
        const invName = arkwoodInvMap.get(code) || "";
        const item = {
          code,
          model: "",
          description: invName ? `${desc} [Invoice: ${invName}]` : desc,
          origin,
          hsCode: hs,
          rawSample: desc,
          tradeTaxCode,
          taxRate,
          vatRate,
          note: "Hồ sơ ARKWOOD E31 (TK 108439099640)",
          source: "ARKWOOD E31",
          uses: 5,
        };
        const id = fingerprint(item, hs);
        finalMap.set(id, { id, ...item, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() });
        recordTaxStats(finalMap.get(id), tradeTaxCode, taxRate, vatRate);
      }
    }
  }

  // GROWATT E11
  const grwListPath = path.join(baseDir, "GROWATT_E11", "NHẬP QTE ĐƯỜNG BỘ GRW", "Administrator_Book1.xls");
  if (fs.existsSync(grwListPath)) {
    const book = XLSX.read(fs.readFileSync(grwListPath));
    const sheet = book.Sheets["Sheet1"] || book.Sheets[book.SheetNames[0]];
    const range = XLSX.utils.decode_range(sheet["!ref"]);
    for (let r = 1; r <= range.e.r; r++) {
      const code = String(sheet[XLSX.utils.encode_cell({ r, c: 1 })]?.v || "").trim();
      const desc = String(sheet[XLSX.utils.encode_cell({ r, c: 2 })]?.v || "").trim();
      const hs = String(sheet[XLSX.utils.encode_cell({ r, c: 3 })]?.v || "").replace(/\D/g, "");
      const origin = String(sheet[XLSX.utils.encode_cell({ r, c: 4 })]?.v || "CN").trim();
      const rawTradeCode = clean(sheet[XLSX.utils.encode_cell({ r, c: 13 })]?.v);
      const rawTaxRate = sheet[XLSX.utils.encode_cell({ r, c: 14 })]?.v;
      const rawVatRate = sheet[XLSX.utils.encode_cell({ r, c: 29 })]?.v;
      const tradeTaxCode = rawTradeCode && rawTradeCode !== "." ? rawTradeCode : "";
      const taxRate = rawTaxRate !== undefined && rawTaxRate !== "" && !isNaN(Number(rawTaxRate)) ? Number(rawTaxRate) : null;
      const vatRate = rawVatRate !== undefined && rawVatRate !== "" && !isNaN(Number(rawVatRate)) ? Number(rawVatRate) : null;

      if (hs.length === 8 && (desc || code)) {
        const item = {
          code,
          model: "",
          description: desc,
          origin,
          hsCode: hs,
          rawSample: desc,
          tradeTaxCode,
          taxRate,
          vatRate,
          note: "Hồ sơ GROWATT E11 (TK 108587672320)",
          source: "GROWATT E11",
          uses: 5,
        };
        const id = fingerprint(item, hs);
        finalMap.set(id, { id, ...item, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() });
        recordTaxStats(finalMap.get(id), tradeTaxCode, taxRate, vatRate);
      }
    }
  }

  // DKE E15
  const dkeListPath = path.join(baseDir, "DKE_E15", "NHẬP TẠI CHỖ DKE", "ds hang (1).xls");
  if (fs.existsSync(dkeListPath)) {
    const book = XLSX.read(fs.readFileSync(dkeListPath));
    const sheet = book.Sheets["Sheet1"] || book.Sheets[book.SheetNames[0]];
    const range = XLSX.utils.decode_range(sheet["!ref"]);
    for (let r = 1; r <= range.e.r; r++) {
      const code = String(sheet[XLSX.utils.encode_cell({ r, c: 1 })]?.v || "").trim();
      const desc = String(sheet[XLSX.utils.encode_cell({ r, c: 2 })]?.v || "").trim();
      const hs = String(sheet[XLSX.utils.encode_cell({ r, c: 3 })]?.v || "").replace(/\D/g, "");
      const origin = String(sheet[XLSX.utils.encode_cell({ r, c: 4 })]?.v || "VN").trim();
      const rawTaxRate = sheet[XLSX.utils.encode_cell({ r, c: 15 })]?.v;
      const taxRate = rawTaxRate !== undefined && rawTaxRate !== "" && !isNaN(Number(rawTaxRate)) ? Number(rawTaxRate) : null;

      if (hs.length === 8 && (desc || code)) {
        const item = {
          code,
          model: "",
          description: desc,
          origin,
          hsCode: hs,
          rawSample: desc,
          tradeTaxCode: "",
          taxRate,
          vatRate: null,
          note: "Hồ sơ DKE E15 (TK 108503019330)",
          source: "DKE E15",
          uses: 5,
        };
        const id = fingerprint(item, hs);
        finalMap.set(id, { id, ...item, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() });
        recordTaxStats(finalMap.get(id), "", taxRate, null);
      }
    }
  }

  console.log(`- Đã nạp ${finalMap.size} mặt hàng ban đầu từ các bộ hồ sơ gốc.`);

  // 2. Quét TOÀN BỘ 3 file báo cáo chi tiết và gom nhóm các biến thể kích thước
  let totalRows = 0;
  for (const rep of reportFiles) {
    if (!fs.existsSync(rep.path)) continue;
    console.log(`\nĐang quét: ${path.basename(rep.path)}...`);
    const buf = fs.readFileSync(rep.path);
    const book = XLSX.read(buf);
    const sheet = book.Sheets["Sheet1"] || book.Sheets[book.SheetNames[0]];
    const range = XLSX.utils.decode_range(sheet["!ref"] || "A1:A1");

    for (let r = 10; r <= range.e.r; r++) {
      const hs = clean(sheet[XLSX.utils.encode_cell({ r, c: 21 })]?.v).replace(/\D/g, "");
      const rawDesc = clean(sheet[XLSX.utils.encode_cell({ r, c: 22 })]?.v);
      const rawCode = clean(sheet[XLSX.utils.encode_cell({ r, c: 20 })]?.v);
      const origin = clean(sheet[XLSX.utils.encode_cell({ r, c: 23 })]?.v);
      const toKhai = clean(sheet[XLSX.utils.encode_cell({ r, c: 1 })]?.v);
      const loaiHinh = clean(sheet[XLSX.utils.encode_cell({ r, c: 3 })]?.v);
      const rawTradeCode = clean(sheet[XLSX.utils.encode_cell({ r, c: 32 })]?.v);
      const rawTaxRate = sheet[XLSX.utils.encode_cell({ r, c: 33 })]?.v;
      const rawVatRate = sheet[XLSX.utils.encode_cell({ r, c: 44 })]?.v;

      const tradeTaxCode = rawTradeCode && rawTradeCode !== "." ? rawTradeCode : "";
      const taxRate = rawTaxRate !== undefined && rawTaxRate !== "" && !isNaN(Number(rawTaxRate)) ? Number(rawTaxRate) : null;
      const vatRate = rawVatRate !== undefined && rawVatRate !== "" && !isNaN(Number(rawVatRate)) ? Number(rawVatRate) : null;

      if (!validHs(hs) || !rawDesc) continue;
      totalRows++;

      const canonical = canonicalPattern(rawDesc);
      if (canonical.length < 3) continue;

      const code = rawCode === "." ? "" : rawCode;
      const item = {
        code,
        model: "",
        description: canonical,
        origin: origin || "CN",
        rawSample: rawDesc,
        tradeTaxCode,
        taxRate,
        vatRate,
        note: `Loại hình: ${loaiHinh || "XNK"} | TK: ${toKhai}`,
        source: rep.sourceName,
      };

      const id = fingerprint(item, hs);
      if (finalMap.has(id)) {
        const existing = finalMap.get(id);
        existing.uses++;
        if (!existing.rawSample) {
          existing.rawSample = rawDesc;
          existing.note = item.note;
        }
        recordTaxStats(existing, tradeTaxCode, taxRate, vatRate);
      } else {
        const newItem = {
          id,
          hsCode: hs,
          code,
          model: "",
          description: canonical,
          origin: origin || "CN",
          rawSample: rawDesc,
          tradeTaxCode,
          taxRate,
          vatRate,
          note: item.note,
          source: rep.sourceName,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
          uses: 1,
        };
        finalMap.set(id, newItem);
        recordTaxStats(newItem, tradeTaxCode, taxRate, vatRate);
      }
    }
  }

  // Phân giải mã biểu thuế và thuế suất tối ưu nhất cho từng mục
  const getTop = (map) => {
    if (!map || map.size === 0) return null;
    return [...map.entries()].sort((a, b) => b[1] - a[1])[0][0];
  };
  for (const entry of finalMap.values()) {
    if (entry._taxStats) {
      const topCode = getTop(entry._taxStats.tradeCodes);
      const topTaxRate = getTop(entry._taxStats.taxRates);
      const topVatRate = getTop(entry._taxStats.vatRates);
      if (topCode) entry.tradeTaxCode = topCode;
      if (topTaxRate != null) entry.taxRate = topTaxRate;
      if (topVatRate != null) entry.vatRate = topVatRate;
      delete entry._taxStats;
    }
  }

  console.log(`\nTổng số dòng đã duyệt: ${totalRows}`);
  console.log(`Tổng số mặt hàng cốt lõi sau khi gộp và nạp toàn diện: ${finalMap.size} mặt hàng.`);

  // Sắp xếp theo số lần dùng giảm dần
  const finalEntries = [...finalMap.values()].sort((a, b) => b.uses - a.uses);

  // Kiểm tra xem Bảng trắng di động có trong danh sách không
  const bangTrang = finalEntries.filter((e) => /bảng trắng/i.test(e.description));
  console.log(`Kiểm tra Bảng trắng di động: tìm thấy ${bangTrang.length} kết quả:`, bangTrang);

  // Lưu hs-knowledge.json
  const data = {
    updatedAt: new Date().toISOString(),
    note: "Kho HS nội bộ toàn diện: lưu trữ toàn bộ các mặt hàng thực tế đã được chuẩn hóa và gom nhóm.",
    entries: finalEntries,
  };

  console.log(`Đang ghi file: ${jsonFile}...`);
  await fs.promises.writeFile(jsonFile + ".tmp", JSON.stringify(data, null, 2), "utf8");
  await fs.promises.rename(jsonFile + ".tmp", jsonFile);

  console.log(`Đang ghi file Markdown: ${mdFile}...`);
  const mdEntries = finalEntries.slice(0, 3000);
  const md = [
    "# Kho HS nội bộ",
    "",
    `Dữ liệu tổng hợp toàn diện từ các bộ tờ khai và báo cáo chi tiết hàng hóa xuất nhập khẩu (Tổng cộng ${finalEntries.length.toLocaleString("vi-VN")} mặt hàng). Dưới đây hiển thị top ${mdEntries.length.toLocaleString("vi-VN")} mặt hàng phổ biến nhất.`,
    "",
    "| Mã HS | Mã hàng | Mô tả chuẩn hóa | Ví dụ full nguyên văn đã khai | Biểu thuế | Thuế XNK | VAT | Lần dùng | Nguồn |",
    "| --- | --- | --- | --- | --- | ---: | ---: | ---: | --- |",
    ...mdEntries.map((entry) =>
      [
        entry.hsCode,
        entry.code || "",
        (entry.description || "").slice(0, 70),
        (entry.rawSample || entry.description || "").slice(0, 80),
        entry.tradeTaxCode || "-",
        entry.taxRate != null ? `${entry.taxRate}%` : "-",
        entry.vatRate != null ? `${entry.vatRate}%` : "-",
        entry.uses || 1,
        entry.source || "",
      ]
        .map((cell) => String(cell).replace(/\|/g, "/"))
        .join(" | "),
    ),
    "",
  ].join("\n");

  await fs.promises.writeFile(mdFile + ".tmp", md, "utf8");
  await fs.promises.rename(mdFile + ".tmp", mdFile);

  console.log("===> Hoàn tất nạp tri thức HS toàn diện thành công!");
}

main().catch((err) => {
  console.error("Lỗi:", err);
  process.exit(1);
});
