import "dotenv/config";
import assert from "node:assert/strict";
import XLSX from "xlsx";
import { runPipeline } from "../server/pipeline.js";

// Fictional, non-confidential fixture for a real API smoke test. Never runs in npm test.
const book = XLSX.utils.book_new();
XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet([
  ["COMMERCIAL INVOICE - DỮ LIỆU GIẢ LẬP KIỂM THỬ"],
  ["Invoice No", "TEST-GEMINI-001"],
  ["Invoice Date", "2026-09-11"],
  ["Seller", "Nhà cung cấp thử nghiệm"],
  ["Buyer", "Đơn vị nhập khẩu thử nghiệm"],
  ["Currency", "USD"],
  ["Incoterm", "CIF"],
  ["Code", "Description", "Quantity", "Unit", "Unit price USD", "Amount USD", "Origin"],
  ["SP-001", "Ốc vít thép", 10, "PCS", 2.5, 25, "Made in China"],
  ["SP-002", "Túi nhựa", 5, "PCS", 1.2, 6, "Made in China"],
  ["Invoice total USD", 31],
]), "Invoice");
const file = { id: "gemini-smoke", name: "hoa-don-gia-lap.xlsx", role: "invoice", sheets: ["Invoice"], buffer: XLSX.write(book, { type: "buffer", bookType: "xlsx" }) };
const result = await runPipeline([file], "import", "air", { mode: "auto" });
console.log(JSON.stringify({ route: result.processing.route, status: result.processing.status, trace: result.processing.trace, invoice: result.draft.header.invoiceNo, rows: result.draft.items.length, total: result.draft.header.invoiceTotal }));
assert.equal(result.processing.route, "ai");
assert.equal(result.draft.header.invoiceNo, "TEST-GEMINI-001");
assert.equal(result.draft.items.length, 2);
assert.equal(result.draft.header.invoiceTotal, 31);
assert.equal(result.draft.items.find((i) => i.code === "SP-001").quantity, 10);
assert.equal(result.draft.items.find((i) => i.code === "SP-002").amount, 6);
assert.ok(result.draft.items.every((i) => i.reviewed === false));
assert.ok(result.draft.items.every((i) => /^\d{8}$/.test(i.hsCode)), "AI phải gợi ý HS cho hai mặt hàng giả lập có mô tả rõ.");
assert.ok(result.draft.items.every((i) => i.hsReason.includes("chưa xác nhận")));
console.log("Đã kiểm tra gợi ý HS và lý do cho 2 dòng; chưa xác minh phân loại pháp lý.");
