import ExcelJS from "exceljs";
import { fieldGroups, labels, totals, validateDraft } from "../shared/model.js";
import { compare } from "./compare.js";
import { addTemplateSheet } from "./template.js";

const ink = "243432",
  teal = "12695E",
  light = "EAF3F0";
function setup(wb, name, widths) {
  const s = wb.addWorksheet(name, {
    pageSetup: {
      paperSize: 9,
      orientation: "portrait",
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
      margins: {
        left: 0.3,
        right: 0.3,
        top: 0.4,
        bottom: 0.4,
        header: 0.15,
        footer: 0.15,
      },
    },
  });
  s.columns = widths.map((width) => ({ width }));
  s.properties.defaultRowHeight = 24;
  s.headerFooter.oddFooter = "BẢN NHÁP - CHƯA TRUYỀN HẢI QUAN | Trang &P / &N";
  return s;
}
function style(s) {
  s.eachRow((row) =>
    row.eachCell((cell) => {
      cell.font = {
        name: "Arial",
        size: 10,
        color: { argb: ink },
        ...cell.font,
      };
      cell.alignment = {
        vertical: "middle",
        wrapText: true,
        ...cell.alignment,
      };
      cell.border = { bottom: { style: "hair", color: { argb: "D9E2DF" } } };
    }),
  );
}
function band(s, row, text, last = 4) {
  s.mergeCells(row, 1, row, last);
  const c = s.getCell(row, 1);
  c.value = text;
  c.font = { bold: true, color: { argb: teal }, size: 11 };
  c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: light } };
  s.getRow(row).height = 28;
}
export async function exportWorkbook(d, reference) {
  const wb = new ExcelJS.Workbook();
  wb.creator = "Tờ khai local";
  wb.created = new Date();
  addTemplateSheet(wb, d, reference?.layout);
  const s = setup(wb, "To khai", [30, 34, 30, 34]);
  s.mergeCells("A1:D1");
  s.getCell("A1").value =
    `TỜ KHAI HÀNG HÓA ${d.type === "export" ? "XUẤT KHẨU" : "NHẬP KHẨU"}`;
  s.getCell("A1").font = { size: 16, bold: true };
  s.getRow(1).height = 35;
  s.mergeCells("A2:D2");
  s.getCell("A2").value = "BẢN NHÁP ĐỂ ĐỐI CHIẾU - CHƯA TRUYỀN HẢI QUAN";
  s.getCell("A2").font = { bold: true, color: { argb: "A45010" } };
  s.mergeCells("A3:D3");
  s.getCell("A3").value =
    "Không phải tệp import ECUS đã được xác nhận. Chưa có số tờ khai hoặc kết quả thông quan.";
  let r = 5;
  const positions = {};
  for (const [title, fields] of fieldGroups) {
    band(s, r++, title);
    for (const [key, label] of fields) {
      s.getCell(r, 1).value = label;
      s.mergeCells(r, 2, r, 4);
      s.getCell(r, 2).value = d.header[key] ?? "";
      positions[key] = `B${r}`;
      if (typeof d.header[key] === "number")
        s.getCell(r, 2).numFmt = "#,##0.00";
      s.getRow(r).height =
        key.toLowerCase().includes("address") || key === "paymentTerm"
          ? 45
          : 28;
      r++;
    }
  }
  band(s, r++, "Trị giá tham khảo");
  const t = totals(d);
  s.getCell(r, 1).value = "Trị giá sau điều chỉnh";
  let formula = "";
  const val = positions.invoiceTotal,
    cost = `${positions.freight}+${positions.insurance}`;
  if (t.customs !== null) {
    formula =
      d.type === "export" && d.header.incoterm.toUpperCase() === "CIF"
        ? `${val}-(${cost})`
        : d.type === "import" && d.header.incoterm.toUpperCase() === "FOB"
          ? `${val}+${cost}`
          : val;
  }
  s.getCell(r, 2).value = formula
    ? { formula: `ROUND(${formula},2)`, result: t.customs }
    : null;
  s.getCell(r, 2).numFmt = "#,##0.00";
  const customsRow = r++;
  s.getCell(r, 1).value = "Quy đổi VND";
  s.getCell(r, 2).value =
    t.customsVnd === null
      ? null
      : {
          formula: `ROUND(B${customsRow}*${positions.exchangeRate},2)`,
          result: t.customsVnd,
        };
  s.getCell(r++, 2).numFmt = "#,##0.00";
  s.mergeCells(r, 1, r + 1, 4);
  s.getCell(r, 1).value =
    "CIF/FOB chỉ là phép tính tham khảo; chưa xử lý các khoản điều chỉnh, miễn giảm hoặc tính thuế. HS và tỷ giá cần kiểm tra trước khi khai.";
  s.getRow(r).height = 34;
  style(s);
  const goods = setup(
    wb,
    "Hang hoa",
    [6, 19, 52, 25, 14, 12, 14, 10, 18, 20, 20],
  );
  goods.pageSetup.orientation = "landscape";
  goods.addRow([
    "STT",
    "Mã hàng",
    "Mô tả hàng hóa",
    "Model",
    "Mã HS",
    "Xuất xứ",
    "Số lượng",
    "Đơn vị",
    "Đơn giá",
    "Thành tiền",
    "Đã soát",
  ]);
  d.items.forEach((i, index) => {
    const row = goods.addRow([
      index + 1,
      i.code,
      i.description,
      i.model,
      i.hsCode,
      i.origin,
      i.quantity,
      i.unit,
      i.unitPrice,
      i.amount,
      i.reviewed ? "Đã soát" : "Chưa soát",
    ]);
    row.height = 65;
    row.getCell(9).numFmt = "#,##0.000000";
    row.getCell(10).numFmt = "#,##0.00";
  });
  const end = goods.rowCount;
  const sum = goods.addRow([
    "",
    "TỔNG",
    "",
    "",
    "",
    "",
    "",
    "",
    "",
    d.items.length ? { formula: `SUM(J2:J${end})`, result: t.sum } : 0,
  ]);
  sum.font = { bold: true };
  sum.getCell(10).numFmt = "#,##0.00";
  goods.views = [{ state: "frozen", ySplit: 1 }];
  goods.autoFilter = { from: "A1", to: `K${Math.max(end, 1)}` };
  style(goods);
  const cont = setup(wb, "Container", [8, 25, 25, 70]);
  cont.addRow(["STT", "Số container", "Số seal", "Nguồn"]);
  d.containers.forEach((c, i) =>
    cont.addRow([i + 1, c.number, c.seal, c.source]),
  );
  if (!d.containers.length) cont.addRow(["", "Chưa khai container", "", ""]);
  style(cont);
  const checks = setup(wb, "Kiem tra", [12, 105]);
  checks.addRow(["Loại", "Nội dung cần soát"]);
  validateDraft(d).forEach((i) => {
    const row = checks.addRow([
      i.level === "error"
        ? "Sai lệch"
        : i.level === "missing"
          ? "Thiếu"
          : "Cần soát",
      i.message,
    ]);
    row.height = 44;
  });
  style(checks);
  const sources = setup(wb, "Nguon du lieu", [25, 70, 70]);
  sources.pageSetup.orientation = "landscape";
  sources.addRow(["Trường", "Chứng từ / vị trí", "Giá trị nguồn"]);
  d.evidence.forEach((e) => {
    const row = sources.addRow([labels[e.field] || e.field, e.source, e.quote]);
    row.height = 44;
  });
  d.items.forEach((i, index) =>
    sources.addRow([`Dòng hàng ${index + 1}`, i.source, i.hsReason]),
  );
  style(sources);
  if (reference) {
    const diff = setup(wb, "Doi chieu", [38, 52, 52, 16]);
    diff.pageSetup.orientation = "landscape";
    diff.addRow([
      "Trường",
      "Bản nháp hiện tại",
      `Tờ khai mẫu ${reference.number}`,
      "Kết quả",
    ]);
    compare(d, reference).forEach((c) => {
      const row = diff.addRow([
        c.label,
        c.actual,
        c.expected,
        c.status === "match"
          ? "Khớp"
          : c.status === "different"
            ? "Khác"
            : "Thiếu",
      ]);
      row.height = 40;
    });
    style(diff);
  }
  for (const sh of wb.worksheets.filter(
    (sh) => !["To khai", "TKX nhap"].includes(sh.name),
  )) {
    sh.getRow(1).font = {
      name: "Arial",
      size: 10,
      bold: true,
      color: { argb: "FFFFFF" },
    };
    sh.getRow(1).eachCell(
      (c) =>
        (c.fill = {
          type: "pattern",
          pattern: "solid",
          fgColor: { argb: teal },
        }),
    );
    sh.getRow(1).height = 30;
    sh.pageSetup.printTitlesRow = "1:1";
  }
  for (const sheet of wb.worksheets)
    sheet.eachRow((row) =>
      row.eachCell((cell) => {
        if (cell.value === "") cell.value = null;
        else if (typeof cell.value === "string") cell.numFmt = "@";
      }),
    );
  return wb.xlsx.writeBuffer();
}
