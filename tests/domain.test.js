import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import ExcelJS from "exceljs";
import "dotenv/config";
import {
  emptyDraft,
  emptyItem,
  totals,
  validateDraft,
} from "../shared/model.js";
import {
  inspectFile,
  extractLocal,
} from "../server/documents.js";
import { exportWorkbook } from "../server/export.js";
import { draftSchema } from "../server/ai.js";

test("trị giá xuất CIF: trừ cước/bảo hiểm và làm tròn trước quy đổi", () => {
  const d = emptyDraft();
  Object.assign(d.header, {
    invoiceTotal: 217344,
    incoterm: "CIF",
    freight: 3300,
    insurance: 35.86,
    exchangeRate: 25930,
  });
  assert.equal(totals(d).customs, 214008.14);
  assert.equal(totals(d).customsVnd, 5549231070.2);
  d.header.insurance = null;
  assert.equal(totals(d).customs, null);
});
test("không mặc định chi phí thiếu thành 0; nhập FOB cộng chi phí", () => {
  const d = emptyDraft("import");
  Object.assign(d.header, {
    invoiceTotal: 100,
    incoterm: "FOB",
    freight: 10,
    insurance: 2,
  });
  assert.equal(totals(d).customs, 112);
  d.header.incoterm = "EXW";
  assert.equal(totals(d).customs, null);
});
test("bắt lệch thành tiền nhưng không đưa HS vào mục cần kiểm tra", () => {
  const d = emptyDraft();
  d.items = [
    {
      ...emptyItem(),
      description: "Thiết bị điện",
      quantity: 3,
      unitPrice: 12.4,
      amount: 40,
      unit: "PCE",
      hsCode: "8504403090",
    },
  ];
  assert.ok(
    validateDraft(d).some((i) => i.message.includes("khác thành tiền")),
  );
  assert.ok(!validateDraft(d).some((i) => /HS|mã HS/i.test(i.message)));
  d.transport = "air";
  assert.ok(
    !validateDraft(d).some((i) => i.message.includes("chưa có số container")),
  );
});
test("bộ GRW: chỉ chọn Invoice/PL cùng lô và Excel Unicode", async () => {
  const dir = process.env.SAMPLE_DIR;
  assert.ok(dir, "Cần SAMPLE_DIR cho kiểm thử bộ chứng từ thật.");
  const files = [];
  for (const name of await fs.readdir(dir)) {
    const file = {
      id: name,
      name,
      buffer: await fs.readFile(path.join(dir, name)),
    };
    const meta = inspectFile(file);
    if (meta.role !== "reference")
      files.push({
        ...file,
        role: meta.role,
        sheets: meta.sheets.filter((s) => s.selected).map((s) => s.name),
      });
  }
  const d = await extractLocal(files, "export", "sea-fcl");
  draftSchema.parse(d);
  assert.equal(d.header.invoiceNo, "GIN01426E192");
  assert.equal(d.header.invoiceDate, "2026-08-28");
  assert.equal(d.items.length, 1);
  assert.equal(d.items[0].quantity, 1761);
  assert.equal(d.header.grossWeight, 13250);
  assert.equal(d.header.invoiceTotal, 217344);
  assert.equal(d.header.freight, 3300);
  assert.equal(d.header.insurance, 35.86);
  assert.equal(d.header.bookingNo, "2335536680");
  assert.equal(d.header.vessel, "AS ANNE 023S");
  assert.equal(d.header.departureDate, "2026-09-03");
  assert.equal(d.header.billNo, "");
  assert.equal(d.items[0].hsCode, "");
  assert.ok(d.warnings.some((w) => w.includes("Cinnamon")));
  assert.ok(d.warnings.some((w) => w.includes("22.000")));
  const buffer = await exportWorkbook(d);
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buffer);
  assert.equal(wb.getWorksheet("Hang hoa").getCell("J2").value, 217344);
  assert.equal(wb.getWorksheet("Hang hoa").getCell("J3").value.result, 217344);
  assert.ok(
    wb.getWorksheet("To khai").getCell("A1").value.includes("XUẤT KHẨU"),
  );
  assert.equal(wb.getWorksheet("Hang hoa").getCell("E2").value, null);
  assert.equal(wb.getWorksheet("TKX nhap"), undefined);
  await fs.mkdir("output", { recursive: true });
  await fs.writeFile("output/To_khai_nhap_GRW_local.xlsx", buffer);
});
