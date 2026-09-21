import { totals } from "../shared/model.js";

// Copy only known labels and layout; transaction values and clearance results are excluded.
export function referenceLayout(sheet) {
  const addresses =
    `C4 K4 C5 C6 I6 P6 C7 P7 C8 P8 C9 C12 D13 D14 D16 D17 D19 C22 D23 D24 C28 D29 D30 D32 D33 D35 C37 W37 C39 C40 C41 C42 C43 C44 C45 C46 C47 C49 L49 L50 L51 L52 L53 L54 L55 L56 C57 K57 P57 X57 C58 P58 C59 O61 V61 C63 C64 C66 R66 C69 D70 D71 D72 D73 K74 M74 R74 D75 D78 C85 K85 C86 C87 I87 P87 C88 P88 C89 P89 C90 C93 C94 C95 C96 C97 C99 C112 D114 G114 M114 C148 K148 C149 C150 I150 P150 C151 P151 C152 P152 C153 C157 L157 C158 O161 O162 C163 O163 C164 D165 O165 D166 O166 D167 D168 D169 C170 C171 C172 E172 O172 R172 E173 R173 E174 R174 C175 C176`.split(
      " ",
    );
  return {
    labels: Object.fromEntries(
      addresses
        .filter((a) => typeof sheet[a]?.v === "string")
        .map((a) => [a, sheet[a].v]),
    ),
    columns: (sheet["!cols"] || []).slice(0, 27).map((c) => c?.width || 3),
    rows: (sheet["!rows"] || []).slice(0, 178).map((r) => r?.hpt || 11.1),
    merges: (sheet["!merges"] || []).filter((m) => m.e.c < 27 && m.e.r < 178),
    occupied: Object.keys(sheet).filter(
      (a) =>
        /^[A-Z]+\d+$/.test(a) &&
        sheet[a]?.v !== undefined &&
        sheet[a]?.v !== "",
    ),
  };
}
export function addTemplateSheet(wb, d, layout) {
  if (!layout || d.type !== "export" || d.items.length !== 1) return;
  const s = wb.addWorksheet("TKX nhap", {
    pageSetup: {
      paperSize: 9,
      orientation: "portrait",
      scale: 80,
      fitToPage: false,
      printArea: "C1:AA178",
      margins: {
        left: 0.25,
        right: 0.25,
        top: 0.3,
        bottom: 0.3,
        header: 0.1,
        footer: 0.15,
      },
    },
  });
  s.columns = layout.columns.map((width) => ({ width }));
  for (let r = 1; r <= 178; r++)
    s.getRow(r).height = layout.rows[r - 1] || 11.1;
  for (const m of layout.merges)
    s.mergeCells(m.s.r + 1, m.s.c + 1, m.e.r + 1, m.e.c + 1);
  for (const [address, label] of Object.entries(layout.labels)) {
    const cell = s.getCell(address);
    if (!cell.isMerged) {
      const boundaries = layout.occupied
        .map((a) => s.getCell(a))
        .filter((c) => c.row === cell.row && c.col > cell.col)
        .map((c) => c.col);
      for (const m of layout.merges)
        if (
          m.s.r + 1 <= cell.row &&
          m.e.r + 1 >= cell.row &&
          m.s.c + 1 > cell.col
        )
          boundaries.push(m.s.c + 1);
      const end = Math.min(28, ...boundaries) - 1;
      if (end > cell.col) s.mergeCells(cell.row, cell.col, cell.row, end);
    }
    cell.value = label;
    cell.alignment = { vertical: "middle", wrapText: false, shrinkToFit: true };
  }
  const h = d.header,
    t = totals(d),
    item = d.items[0];
  const set = (address, value) => {
    const c = s.getCell(address);
    c.value = value === "" ? null : (value ?? null);
    c.font = { name: "Arial", size: 8, bold: true };
    c.alignment = { vertical: "middle", wrapText: true, shrinkToFit: true };
    if (typeof value === "number") c.numFmt = "#,##0.00";
  };
  for (const [address, key] of Object.entries({
    F13: "exporterTaxId",
    F14: "exporterName",
    F17: "exporterAddress",
    F19: "exporterPhone",
    F30: "importerName",
    F33: "importerAddress",
    F35: "importerCountry",
    H39: "billNo",
    H40: "packages",
    M40: "packageUnit",
    H41: "grossWeight",
    I42: "warehouseCode",
    I43: "dischargePortCode",
    M43: "dischargePort",
    I44: "loadingPortCode",
    M44: "loadingPort",
    M45: "vessel",
    I46: "departureDate",
    R49: "invoiceNo",
    S51: "invoiceDate",
    S52: "paymentTerm",
    U53: "invoiceTotal",
    S54: "currency",
    Q55: "currency",
    S55: "exchangeRate",
    R56: "invoiceTotal",
    F64: "notes",
  }))
    set(address, h[key]);
  for (const range of ["F33:Q33", "R33:AA33", "F34:Q34", "R34:AA34"])
    s.unMergeCells(range);
  s.mergeCells("F33:AA34");
  set("F33", h.importerAddress);
  set("S52", /^[A-Z]{1,3}$/.test(h.paymentTerm) ? h.paymentTerm : null);
  for (const [address, key] of Object.entries({
    F157: "hsCode",
    Q161: "quantity",
    Q162: "quantity",
    Y161: "unit",
    Y162: "unit",
    F163: "amount",
    R163: "unitPrice",
    Y163: "unit",
  }))
    set(address, item[key]);
  set("M41", "KGM");
  set(
    "H47",
    `Cước: ${h.freight ?? "Chưa có"} ${h.currency}; bảo hiểm: ${h.insurance ?? "Chưa có"} ${h.currency}`,
  );
  set("Q53", `${h.incoterm} - ${h.currency}`);
  set("U54", t.customs);
  set("G165", t.customsVnd);
  set("L165", "VND");
  set("W163", h.currency);
  set(
    "F158",
    `${item.code ? item.code + " - " : ""}${item.description}; Model: ${item.model}; Xuất xứ: ${item.origin || "Chưa có"}`,
  );
  s.getCell("R163").numFmt = "#,##0.000000";
  s.getCell("H40").numFmt = "#,##0";
  s.getCell("Q161").numFmt = "#,##0";
  s.getCell("Q162").numFmt = "#,##0";
  set("T61", 3);
  set("Z61", d.items.length);
  s.getCell("T61").numFmt = "0";
  s.getCell("Z61").numFmt = "0";
  for (const offset of [0, 81, 144]) {
    set(`L${6 + offset}`, h.declarationCode);
    set(`J${7 + offset}`, h.customsOffice);
    set(`Y${7 + offset}`, h.departmentCode);
    set(`C${1 + offset}`, "<EXP>");
    set(
      `AA${1 + offset}`,
      offset === 0 ? "1/3" : offset === 81 ? "2/3" : "3/3",
    );
  }
  for (const title of ["E2", "C83", "C146"]) {
    set(title, "Tờ khai hàng hóa xuất khẩu (BẢN NHÁP)");
    s.getCell(title).font = {
      name: "Arial",
      size: 10,
      bold: true,
      color: { argb: "A45010" },
    };
  }
  set("C93", "Đóng hàng");
  const cols = ["E", "I", "N", "S", "X"];
  d.containers
    .slice(0, 50)
    .forEach((c, i) =>
      set(`${cols[i % 5]}${100 + Math.floor(i / 5)}`, c.number),
    );
  s.eachRow((row) =>
    row.eachCell((cell) => {
      cell.font = { name: "Arial", size: 8, ...cell.font };
      cell.alignment = {
        vertical: "middle",
        wrapText: true,
        shrinkToFit: true,
        ...cell.alignment,
      };
      if (cell.value === "") cell.value = null;
    }),
  );
  s.getRow(82).addPageBreak();
  s.getRow(145).addPageBreak();
  s.headerFooter.oddFooter =
    "BẢN NHÁP NỘI BỘ - CHƯA TRUYỀN HẢI QUAN - KHÔNG PHẢI TỆP IMPORT ECUS";
  s.views = [{ showGridLines: false }];
}
