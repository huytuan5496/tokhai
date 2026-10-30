import Decimal from "decimal.js";

export const fieldGroups = [
  [
    "Hồ sơ khai báo",
    [
      ["declarationGroup", "Nhóm loại hình"],
      ["declarationNo", "Số tờ khai"],
      ["declarationStt", "STT"],
      ["firstDeclarationNo", "Số tờ khai đầu tiên"],
      ["branchNo", "Số nhánh"],
      ["temporaryReExportDeclarationNo", "Số tờ khai tạm nhập tái xuất tương ứng"],
      ["declarationCode", "Mã loại hình"],
      ["declarationCodeName", "Tên loại hình"],
      ["cargoClassification", "Mã phân loại hàng hóa"],
      ["customsOffice", "Cơ quan Hải quan"],
      ["customsOfficeName", "Tên cơ quan Hải quan"],
      ["departmentCode", "Mã bộ phận xử lý tờ khai"],
      ["transportMethodCode", "Mã hiệu phương thức vận chuyển"],
      ["reImportDeadline", "Thời hạn tái nhập khẩu", "date"],
      ["warehouseCode", "Mã địa điểm lưu kho"],
    ],
  ],
  [
    "Người xuất khẩu",
    [
      ["exporterTaxId", "Mã số thuế"],
      ["exporterName", "Tên người xuất khẩu"],
      ["exporterPostalCode", "Mã bưu chính người xuất khẩu"],
      ["exporterAddress", "Địa chỉ người xuất khẩu"],
      ["exporterPhone", "Điện thoại"],
    ],
  ],
  [
    "Người ủy thác xuất khẩu",
    [
      ["entrustedExporterCode", "Mã người ủy thác xuất khẩu"],
      ["entrustedExporterName", "Tên người ủy thác xuất khẩu"],
    ],
  ],
  [
    "Người nhập khẩu",
    [
      ["importerCode", "Mã người nhập khẩu"],
      ["importerName", "Tên người nhập khẩu"],
      ["importerPostalCode", "Mã bưu chính người nhập khẩu"],
      ["importerAddress", "Địa chỉ người nhập khẩu"],
      ["importerCountry", "Mã nước người nhập khẩu"],
      ["importerCountryName", "Tên nước người nhập khẩu"],
      ["declarantCode", "Mã người khai Hải quan"],
    ],
  ],
  [
    "Hóa đơn và trị giá",
    [
      ["invoiceNo", "Số hóa đơn"],
      ["invoiceDate", "Ngày hóa đơn", "date"],
      ["contractNo", "Số hợp đồng"],
      ["incoterm", "Điều kiện giao hàng"],
      ["currency", "Đồng tiền"],
      ["invoiceTotal", "Trị giá hóa đơn", "number"],
      ["freight", "Cước vận chuyển", "number"],
      ["insurance", "Phí bảo hiểm", "number"],
      ["exchangeRate", "Tỷ giá khai báo", "number"],
      ["paymentTerm", "Phương thức thanh toán"],
    ],
  ],
  [
    "Vận chuyển",
    [
      ["bookingNo", "Số booking"],
      ["billNo", "Số vận đơn / số quản lý hàng hóa"],
      ["vessel", "Tàu / chuyến bay"],
      ["departureDate", "Ngày đi dự kiến", "date"],
      ["loadingPort", "Cảng xếp hàng"],
      ["loadingPortCode", "Mã cảng xếp"],
      ["dischargePort", "Cảng đích"],
      ["dischargePortCode", "Mã cảng đích"],
    ],
  ],
  [
    "Đóng gói",
    [
      ["packages", "Số kiện", "number"],
      ["packageUnit", "Đơn vị kiện"],
      ["grossWeight", "Trọng lượng cả bì (kg)", "number"],
      ["grossWeightUnit", "Đơn vị trọng lượng"],
      ["netWeight", "Trọng lượng tịnh (kg)", "number"],
      ["volume", "Thể tích (m³)", "number"],
      ["notes", "Ghi chú"],
    ],
  ],
];
export const fields = fieldGroups.flatMap(([, values]) => values);
export const labels = Object.fromEntries(
  fields.map(([key, label]) => [key, label]),
);
export const itemFields = [
  ["code", "Mã hàng"],
  ["description", "Mô tả hàng"],
  ["model", "Model"],
  ["hsCode", "Mã HS"],
  ["origin", "Xuất xứ"],
  ["quantity", "Số lượng", "number"],
  ["unit", "Đơn vị"],
  ["quantity2", "Số lượng 2", "number"],
  ["unit2", "Đơn vị 2"],
  ["unitPrice", "Đơn giá", "number"],
  ["amount", "Thành tiền", "number"],
  ["taxableAmount", "Trị giá tính thuế", "number"],
  ["tradeTaxCode", "Mã biểu thuế XK/NK"],
  ["exportTaxRate", "TS XK(%)", "number"],
  ["exportTaxAmount", "Tiền thuế XK", "number"],
  ["taxableUnitPrice", "Đơn giá tính thuế", "number"],
  ["specialTaxCode", "Mã biểu thuế TTĐB"],
  ["specialTaxRate", "Thuế suất TTĐB(%)", "number"],
  ["specialTaxAmount", "Tiền thuế TTĐB", "number"],
  ["environmentTaxCode", "Mã biểu thuế môi trường"],
  ["environmentTaxRate", "Thuế suất môi trường", "number"],
  ["environmentTaxAmount", "Tiền thuế môi trường", "number"],
  ["vatTaxCode", "Mã biểu thuế VAT"],
  ["vatTaxRate", "Thuế suất VAT(%)", "number"],
  ["vatTaxAmount", "Tiền thuế VAT", "number"],
];
export const emptyItem = () => ({
  code: "",
  description: "",
  primaryDescription: "",
  supplementalDescription: "",
  model: "",
  hsCode: "",
  hsReason: "",
  origin: "",
  quantity: null,
  unit: "",
  quantity2: null,
  unit2: "",
  unitPrice: null,
  amount: null,
  taxableAmount: null,
  tradeTaxCode: "",
  exportTaxRate: null,
  exportTaxAmount: null,
  taxableUnitPrice: null,
  specialTaxCode: "",
  specialTaxRate: null,
  specialTaxAmount: null,
  environmentTaxCode: "",
  environmentTaxRate: null,
  environmentTaxAmount: null,
  vatTaxCode: "",
  vatTaxRate: null,
  vatTaxAmount: null,
  source: "",
  reviewed: false,
});
export const emptyDraft = (type = "export") => ({
  type,
  transport: "sea-fcl",
  header: Object.fromEntries(
    fields.map(([key, , kind]) => [key, kind === "number" ? null : ""]),
  ),
  items: [],
  containers: [],
  evidence: [],
  warnings: [],
  mode: "manual",
});
export const fmt = (v, digits = 2) =>
  v === null || v === undefined || v === ""
    ? "Chưa có"
    : typeof v === "number"
      ? new Intl.NumberFormat("vi-VN", {
          maximumFractionDigits: digits,
        }).format(v)
      : String(v);
const isHsIssueMessage = (message) => /\bHS\b|mã\s*HS/i.test(String(message || ""));
export function totals(draft) {
  const { header: h, items } = draft;
  const sum = items.reduce((s, i) => s.plus(i.amount ?? 0), new Decimal(0));
  const base = h.invoiceTotal == null ? null : new Decimal(h.invoiceTotal);
  // Only adjust the two explicit demo cases; other Incoterms need a reviewed valuation rule.
  let customs = null;
  if (base && draft.type === "export" && h.incoterm.toUpperCase() === "FOB")
    customs = base;
  if (base && draft.type === "import" && h.incoterm.toUpperCase() === "CIF")
    customs = base;
  if (base && h.freight != null && h.insurance != null) {
    const costs = new Decimal(h.freight).plus(h.insurance);
    if (draft.type === "export" && h.incoterm.toUpperCase() === "CIF")
      customs = base.minus(costs);
    if (draft.type === "import" && h.incoterm.toUpperCase() === "FOB")
      customs = base.plus(costs);
  }
  return {
    sum: sum.toDecimalPlaces(2).toNumber(),
    quantity: items
      .reduce((s, i) => s.plus(i.quantity ?? 0), new Decimal(0))
      .toNumber(),
    customs: customs?.toDecimalPlaces(2).toNumber() ?? null,
    customsVnd:
      customs && h.exchangeRate
        ? customs
            .toDecimalPlaces(2)
            .mul(h.exchangeRate)
            .toDecimalPlaces(2)
            .toNumber()
        : null,
  };
}
export function validateDraft(d) {
  const issues = d.warnings
    .filter((message) => !isHsIssueMessage(message))
    .map((message) => ({ level: "warning", message }));
  for (const key of [
    "exporterName",
    "importerName",
    "exporterTaxId",
    "invoiceNo",
    "invoiceDate",
    "currency",
    "incoterm",
    "invoiceTotal",
    "declarationCode",
    "customsOffice",
    "billNo",
  ]) {
    if (d.header[key] === null || d.header[key] === "")
      issues.push({
        level: "missing",
        message: `Thiếu ${labels[key].toLowerCase()}.`,
      });
  }
  if (!d.items.length)
    issues.push({ level: "missing", message: "Chưa có dòng hàng." });
  const t = totals(d);
  if (
    d.header.invoiceTotal !== null &&
    Math.abs(t.sum - d.header.invoiceTotal) > 0.01
  )
    issues.push({
      level: "error",
      message: `Tổng dòng hàng ${fmt(t.sum)} khác trị giá hóa đơn ${fmt(d.header.invoiceTotal)}.`,
    });
  if (t.customs === null)
    issues.push({
      level: "missing",
      message:
        "Chưa tính trị giá tham khảo: kiểm tra Incoterm, cước và bảo hiểm. Demo chỉ tính CIF/FOB, chưa bao gồm các khoản điều chỉnh khác.",
    });
  if (t.customs !== null && t.customs < 0)
    issues.push({
      level: "error",
      message: "Trị giá sau điều chỉnh âm. Kiểm tra cước và bảo hiểm.",
    });
  if (
    d.header.grossWeight !== null &&
    d.header.netWeight !== null &&
    d.header.netWeight > d.header.grossWeight
  )
    issues.push({
      level: "error",
      message: "Trọng lượng tịnh lớn hơn trọng lượng cả bì.",
    });
  for (const [key, label, kind] of fields)
    if (
      kind === "number" &&
      d.header[key] !== null &&
      (!Number.isFinite(d.header[key]) || d.header[key] < 0)
    )
      issues.push({ level: "error", message: `${label} phải là số không âm.` });
  d.items.forEach((i, index) => {
    const prefix = `Dòng ${index + 1}: `;
    if (!i.reviewed)
      issues.push({
        level: "warning",
        message: prefix + "chưa xác nhận mô tả và xuất xứ.",
      });
    if (
      !(i.quantity > 0) ||
      i.unitPrice === null ||
      i.amount === null ||
      !i.unit ||
      !i.description
    )
      issues.push({
        level: "missing",
        message: prefix + "thiếu mô tả, số lượng, đơn vị hoặc trị giá.",
      });
    if (
      i.quantity !== null &&
      i.unitPrice !== null &&
      i.amount !== null &&
      new Decimal(i.quantity).mul(i.unitPrice).minus(i.amount).abs().gt(0.01)
    )
      issues.push({
        level: "error",
        message: prefix + "số lượng × đơn giá khác thành tiền.",
      });
  });
  if (d.transport === "sea-fcl") {
    if (!d.containers.length)
      issues.push({
        level: "missing",
        message: "Hàng nguyên container: chưa có số container và seal.",
      });
    d.containers.forEach((c) => {
      if (!/^[A-Z]{4}\d{7}$/.test(c.number))
        issues.push({
          level: "missing",
          message: "Số container chưa đúng định dạng 4 chữ và 7 số.",
        });
      if (!c.seal)
        issues.push({
          level: "missing",
          message: `Container ${c.number || "chưa có số"}: thiếu số seal.`,
        });
    });
  }
  return issues;
}
