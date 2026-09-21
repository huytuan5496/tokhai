import XLSX from "xlsx";
import pdf from "pdf-parse/lib/pdf-parse.js";
import { emptyDraft, emptyItem } from "../shared/model.js";
import { referenceLayout } from "./template.js";
import { tableMetadata, readMaterialTable } from "./table-reader.js";

export const readBook = (buffer) =>
  XLSX.read(buffer, { cellDates: false, cellStyles: true });
const v = (s, a) => s[a]?.v ?? "";
const n = (s, a) => (typeof v(s, a) === "number" ? v(s, a) : null);
const clean = (value) =>
  String(value ?? "")
    .replace(/\s+/g, " ")
    .trim();
function date(value) {
  if (typeof value === "number") {
    const d = XLSX.SSF.parse_date_code(value);
    return d
      ? `${d.y}-${String(d.m).padStart(2, "0")}-${String(d.d).padStart(2, "0")}`
      : "";
  }
  return "";
}
export function sheetInfo(book) {
  return book.SheetNames.map((name) => {
    const s = book.Sheets[name];
    const metadata = tableMetadata(s);
    const title = clean(v(s, "A5")).toUpperCase();
    const kind =
      title === "INVOICE"
        ? "invoice"
        : title === "PACKING LIST"
          ? "packing"
          : title === "SALES CONTRACT"
            ? "contract"
            : "other";
    return {
      name,
      kind: metadata?.kind || kind,
      invoice: metadata?.invoice || clean(v(s, "F7")),
      invoiceCell: metadata?.invoiceCell || "F7",
      dateCell: metadata?.dateCell || "F8",
      date: metadata?.date || date(v(s, "F8")),
      seller: clean(v(s, "A2")),
      selected: false,
    };
  });
}
export function inspectFile(file) {
  const result = {
    id: file.id,
    name: file.name,
    size: file.buffer.length,
    role:
      file.role ||
      (/tokhai/i.test(file.name)
        ? "reference"
        : /\.(xls|xlsx)$/i.test(file.name)
          ? "invoice"
          : /\.pdf$/i.test(file.name)
            ? "booking"
            : /seal/i.test(file.name)
              ? "seal"
              : "container"),
    sheets: [],
  };
  if (/\.xlsx?$/i.test(file.name)) {
    result.sheets = sheetInfo(readBook(file.buffer));
    const invoices = result.sheets
      .filter((s) => s.kind === "invoice")
      .sort((a, b) => b.date.localeCompare(a.date));
    const chosen = invoices[0];
    result.sheets.forEach(
      (s) =>
        (s.selected =
          !!chosen &&
          s.invoice === chosen.invoice &&
          ["invoice", "packing"].includes(s.kind)),
    );
  }
  return result;
}
export function sheetText(book, selected) {
  return selected
    .map((name) => {
      if (!book.Sheets[name]) throw new Error("Sheet đã chọn không tồn tại.");
      const s = book.Sheets[name];
      return (
        `SHEET ${name}\n` +
        Object.entries(s)
          .filter(
            ([a, c]) => !a.startsWith("!") && c.v !== undefined && c.v !== "",
          )
          .map(
            ([a, c]) =>
              `${a}: ${typeof c.v === "number" ? c.v : (c.w ?? c.v)}${typeof c.v === "number" && c.w ? ` (hiển thị: ${c.w})` : ""}`,
          )
          .join("\n")
      );
    })
    .join("\n\n");
}
export async function extractLocal(files, type, transport) {
  const d = emptyDraft(type);
  d.transport = transport;
  d.mode = "local";
  let invoiceFound = false;
  function set(key, value, source, quote = "") {
    if (value === "" || value === null || value === undefined) return;
    if (
      d.header[key] !== "" &&
      d.header[key] !== null &&
      d.header[key] !== value
    ) {
      d.warnings.push(
        `Chứng từ có giá trị khác nhau cho ${key}: ${d.header[key]} / ${value}.`,
      );
      return;
    }
    d.header[key] = value;
    d.evidence.push({ field: key, source, quote: String(quote || value) });
  }
  for (const file of files.filter((f) => /\.xlsx?$/i.test(f.name))) {
    const book = readBook(file.buffer);
    const selected = file.sheets || [];
    const info = sheetInfo(book);
    const inv = info.filter(
      (s) => selected.includes(s.name) && s.kind === "invoice",
    );
    if (inv.length > 1)
      throw new Error(
        "Có nhiều sheet Invoice được chọn. Chọn một Invoice đúng lô hàng.",
      );
    for (const { name } of inv) {
      if (invoiceFound)
        throw new Error("Bản demo hiện hỗ trợ một hóa đơn mỗi hồ sơ.");
      invoiceFound = true;
      const s = book.Sheets[name];
      const src = (a) => `${file.name} / ${name}!${a}`;
      if (readMaterialTable(s, sheetInfo(book).find((i) => i.name === name), src, d, set)) continue;
      if (!/quantit/i.test(clean(v(s, "C14"))) || !/unit price/i.test(clean(v(s, "E14"))) || !/amount/i.test(clean(v(s, "F14")))) {
        d.warnings.push(`Mẫu Invoice ${name} chưa có bộ đọc được nhận diện; cần AI.`);
        continue;
      }
      for (const [key, cell] of Object.entries({
        exporterName: "A2",
        exporterAddress: "A3",
        importerName: "B6",
        importerAddress: "B7",
        invoiceNo: "F7",
        contractNo: "F6",
        loadingPort: "B12",
        dischargePort: "F12",
      }))
        set(key, clean(v(s, cell)).replace(/^ADD:\s*/i, ""), src(cell));
      set("invoiceDate", date(v(s, "F8")), src("F8"));
      for (
        let r = 14;
        r < Math.min(XLSX.utils.decode_range(s["!ref"]).e.r + 2, 10000);
        r++
      ) {
        const label = clean(v(s, `A${r}`));
        if (/TOTAL/i.test(label) && n(s, `F${r}`) !== null)
          set("invoiceTotal", Number(n(s, `F${r}`).toFixed(2)), src(`F${r}`));
        if (/Ocean Freight/i.test(label))
          set("freight", n(s, `B${r}`), src(`B${r}`));
        if (/Insurance Fee/i.test(label))
          set("insurance", n(s, `B${r}`), src(`B${r}`));
        if (/Total (CIF|FOB)/i.test(label))
          set("currency", clean(v(s, `C${r}`)), src(`C${r}`));
        if (/Payment Term/i.test(label))
          set("paymentTerm", clean(v(s, `B${r}`)), src(`B${r}`));
        if (/Delivery Term/i.test(label))
          set("incoterm", clean(v(s, `B${r}`)).split(" ")[0], src(`B${r}`));
        if (
          !/TOTAL/i.test(label) &&
          n(s, `C${r}`) > 0 &&
          n(s, `E${r}`) !== null &&
          n(s, `F${r}`) !== null &&
          typeof v(s, `D${r}`) === "string" &&
          /PCS|PCE|KGM|KGS|SET/i.test(v(s, `D${r}`))
        ) {
          d.items.push({
            ...emptyItem(),
            code: label,
            description: clean(v(s, `A${r - 1}`)),
            model: clean(v(s, `B${r}`) || v(s, `B${r + 1}`)),
            quantity: n(s, `C${r}`),
            unit: clean(v(s, `D${r}`)) === "PCS" ? "PCE" : clean(v(s, `D${r}`)),
            unitPrice: n(s, `E${r}`),
            amount: Number(n(s, `F${r}`).toFixed(2)),
            source: src(`A${r}:F${r}`),
          });
        }
      }
      const origin = Object.values(s).some(
        (c) => c && /MADE IN VIETNAM/i.test(String(c.v)),
      );
      if (origin) d.items.forEach((i) => (i.origin = "VN"));
      d.warnings.push(
        "Mã HS, mã loại hình, mã địa điểm và tỷ giá chưa được xác minh từ chứng từ thương mại.",
      );
      if (info.some((i) => i.kind === "invoice" && !selected.includes(i.name)))
        d.warnings.push(
          "Workbook có Invoice của lô khác. Chỉ đọc các sheet đã chọn; các sheet cũ đã được bỏ qua.",
        );
    }
    for (const { name, invoice } of info.filter(
      (s) => selected.includes(s.name) && s.kind === "packing",
    )) {
      if (d.header.invoiceNo && invoice !== d.header.invoiceNo) {
        d.warnings.push(
          `Packing List ${name} có số hóa đơn khác Invoice đang chọn.`,
        );
        continue;
      }
      const s = book.Sheets[name];
      if (/part no/i.test(clean(v(s, "B13"))) && /NW/i.test(clean(v(s, "G13"))) && /GW/i.test(clean(v(s, "H13")))) {
        const rows = Object.entries(s).filter(([a, c]) => /^A\d+$/.test(a) && /^TOTAL\s*:?$/i.test(clean(c.v)));
        if (rows.length === 1) {
          const r = rows[0][0].slice(1);
          for (const [key, col] of [["netWeight", "G"], ["grossWeight", "H"], ["packages", "I"]])
            set(key, n(s, `${col}${r}`), `${file.name} / ${name}!${col}${r}`);
          const quantity = n(s, `F${r}`);
          if (quantity !== d.items.reduce((sum, i) => sum + i.quantity, 0)) d.warnings.push("Tổng số lượng Packing List không khớp Invoice.");
        }
        continue;
      }
      for (
        let r = 14;
        r <= Math.min(XLSX.utils.decode_range(s["!ref"]).e.r + 1, 10000);
        r++
      )
        if (/^TOTAL:?$/i.test(clean(v(s, `A${r}`)))) {
          for (const [key, col] of [
            ["packages", "D"],
            ["netWeight", "E"],
            ["grossWeight", "F"],
            ["volume", "G"],
          ])
            set(key, n(s, `${col}${r}`), `${file.name} / ${name}!${col}${r}`);
          set("packageUnit", "CT", `${file.name} / ${name} (CTNS)`);
          const q = n(s, `C${r}`);
          if (
            q !== null &&
            d.items.length &&
            q !== d.items.reduce((a, i) => a + i.quantity, 0)
          )
            d.warnings.push("Tổng số lượng Packing List không khớp Invoice.");
        }
    }
  }
  for (const file of files.filter((f) => /\.pdf$/i.test(f.name))) {
    let text = "";
    try {
      text = (await pdf(file.buffer)).text;
    } catch {
      d.warnings.push(
        `Không đọc được lớp chữ của ${file.name}; cần đọc bằng AI.`,
      );
      continue;
    }
    const get = (re) => clean(text.match(re)?.[1]);
    set("bookingNo", get(/BOOKING NUMBER:\s*([^\n]+)/), file.name);
    set(
      "vessel",
      get(/(?:^|\n)INTENDED VESSEL\/VOYAGE:\s*([^\n]*?)(?:ETD:|\n)/),
      file.name,
    );
    const depart = get(/INTENDED VESSEL\/VOYAGE:[^\n]*ETD:\s*([^\n]+)/);
    if (depart) {
      const dt = new Date(depart + " 12:00:00 GMT");
      if (!isNaN(dt))
        set("departureDate", dt.toISOString().slice(0, 10), file.name);
    }
    const cargo = get(/CARGO DESCRIPTION:\s*([^\n]+)/);
    if (cargo)
      d.evidence.push({
        field: "bookingCargo",
        source: file.name,
        quote: cargo,
      });
    if (
      cargo &&
      d.items.length &&
      !d.items.some((i) =>
        (i.description + " " + i.model)
          .toLowerCase()
          .includes(cargo.toLowerCase()),
      )
    )
      d.warnings.push(
        `Booking ghi hàng “${cargo}”, khác mô tả hàng Invoice. Cần xác nhận booking đúng lô.`,
      );
    const weight = Number(get(/CARGO WEIGHT:\s*([\d,.]+)/).replace(/,/g, ""));
    if (
      weight &&
      d.header.grossWeight !== null &&
      weight !== d.header.grossWeight
    )
      d.warnings.push(
        `Booking ghi ${weight.toLocaleString("vi-VN")} kg; Packing List ghi ${d.header.grossWeight.toLocaleString("vi-VN")} kg.`,
      );
  }
  if (!invoiceFound)
    d.warnings.push(
      "Chưa nhận diện được cấu trúc Invoice cho chế độ đọc local. Chọn sheet hoặc dùng AI cho mẫu khác.",
    );
  if (files.some((f) => /\.(jpg|jpeg|png|webp)$/i.test(f.name)))
    d.warnings.push(
      "Chế độ local chưa OCR ảnh: dùng AI hoặc điền số container và seal từ ảnh.",
    );
  return d;
}

export function vietnamNumber(value) {
  if (typeof value === "number") return value;
  const normalized = String(value ?? "")
    .replace(/\./g, "")
    .replace(",", ".")
    .trim();
  return normalized !== "" && Number.isFinite(Number(normalized))
    ? Number(normalized)
    : null;
}
export function readReference(file) {
  const book = readBook(file.buffer);
  const s = book.Sheets.TKX;
  if (!s || !String(v(s, "E2")).includes("Tờ khai"))
    throw new Error(
      "Chưa hỗ trợ mẫu đối chiếu này. Cần tờ khai Excel có sheet TKX như bộ GRW.",
    );
  const map = {
    invoiceNo: "R49",
    exporterTaxId: "F13",
    importerName: "F30",
    importerCountry: "F35",
    billNo: "H39",
    vessel: "M45",
    loadingPortCode: "I44",
    dischargePortCode: "I43",
    warehouseCode: "I42",
    customsOffice: "J7",
    departmentCode: "Y7",
  };
  const header = Object.fromEntries(
    Object.entries(map).map(([k, a]) => [k, clean(v(s, a))]),
  );
  for (const [k, a] of Object.entries({
    invoiceTotal: "U53",
    packages: "H40",
    grossWeight: "H41",
  }))
    header[k] = vietnamNumber(v(s, a));
  header.declarationCode = clean(v(s, "L6")).split(" ")[0];
  header.incoterm = clean(v(s, "Q53")).split(" - ")[0];
  header.currency = clean(v(s, "S54"));
  header.exchangeRate = vietnamNumber(clean(v(s, "S55")).replace(/^-\s*/, ""));
  for (const [k, a] of [
    ["invoiceDate", "S51"],
    ["departureDate", "I46"],
  ]) {
    const parts = clean(v(s, a)).split("/");
    header[k] = parts.length === 3 ? parts.reverse().join("-") : "";
  }
  const costs = clean(v(s, "H47"));
  header.freight = Number(costs.match(/FREIGHT:\s*([\d.]+)/)?.[1]) || null;
  header.insurance =
    Number(costs.match(/INSURANCE FEE:\s*([\d.]+)/)?.[1]) || null;
  const description = clean(v(s, "F158"));
  return {
    name: file.name,
    layout: referenceLayout(s),
    number: String(v(s, "E4")),
    header,
    container: clean(v(s, "E100")),
    customs: vietnamNumber(v(s, "U54")),
    customsVnd: vietnamNumber(v(s, "G165")),
    item: {
      hsCode: clean(v(s, "F157")),
      description,
      model: description.match(/Model:\s*([^.]*)\./)?.[1] || "",
      quantity: vietnamNumber(v(s, "Q161")),
      unit: clean(v(s, "Y161")),
      unitPrice: vietnamNumber(v(s, "R163")),
      amount: vietnamNumber(v(s, "F163")),
    },
  };
}
