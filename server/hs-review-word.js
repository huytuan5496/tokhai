import {
  AlignmentType,
  BorderStyle,
  Document,
  ExternalHyperlink,
  HeadingLevel,
  PageOrientation,
  Packer,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableLayoutType,
  TableRow,
  TextRun,
  VerticalAlign,
  WidthType,
} from "docx";

const blue = "17365D";
const paleBlue = "EAF2F8";
const border = { style: BorderStyle.SINGLE, size: 4, color: "D9D9D9" };
const borders = { top: border, bottom: border, left: border, right: border, insideHorizontal: border, insideVertical: border };
const cellMargins = { top: 70, bottom: 70, left: 85, right: 85 };
const text = (value, options = {}) => new TextRun({
  text: String(value || ""),
  font: "Arial",
  size: options.size || 15,
  bold: Boolean(options.bold),
  color: options.color || "000000",
});
const paragraph = (children, options = {}) => new Paragraph({
  children: Array.isArray(children) ? children : [text(children, options)],
  alignment: options.alignment || AlignmentType.LEFT,
  spacing: { before: options.before || 0, after: options.after ?? 35, line: options.line || 220 },
  keepNext: Boolean(options.keepNext),
});
const cell = (children, width, options = {}) => new TableCell({
  children: Array.isArray(children) ? children : [paragraph(children)],
  width: { size: width, type: WidthType.PERCENTAGE },
  margins: cellMargins,
  verticalAlign: options.verticalAlign || VerticalAlign.CENTER,
  shading: options.fill ? { type: ShadingType.CLEAR, color: "auto", fill: options.fill } : undefined,
  borders: { top: border, bottom: border, left: border, right: border },
});

const sourceParagraph = (sources = []) => {
  if (!sources.length) return paragraph([text("Nguồn: chưa có đường dẫn kèm theo.", { size: 14, color: "666666" })]);
  const children = [text("Nguồn: ", { size: 14, bold: true })];
  sources.forEach((source, index) => {
    if (index) children.push(text(" | ", { size: 14, color: "666666" }));
    if (source.url && /^https?:\/\//i.test(source.url)) {
      children.push(new ExternalHyperlink({
        link: source.url,
        children: [new TextRun({ text: source.label || source.url, style: "Hyperlink", font: "Arial", size: 14 })],
      }));
    } else {
      children.push(text(source.label || "Nguồn nội bộ", { size: 14, color: "245B84" }));
    }
  });
  return paragraph(children, { after: 0, line: 210 });
};

export async function buildHsReviewWord({ rows = [], summary = "", generatedAt = new Date() } = {}) {
  const changeCount = rows.filter((row) => row.result === "ĐỔI MÃ").length;
  const keepCount = rows.filter((row) => row.result === "GIỮ MÃ").length;
  const pendingCount = rows.filter((row) => row.result === "CHƯA CHỐT").length;
  const quickConclusion = summary || [
    changeCount ? `đề xuất đổi ${changeCount} dòng` : "không có dòng đề xuất đổi",
    keepCount ? `giữ ${keepCount} dòng` : "không có dòng giữ nguyên",
    pendingCount ? `${pendingCount} dòng cần bổ sung thông tin` : "không có dòng chờ bổ sung",
  ].join("; ") + ".";

  const header = new TableRow({
    tableHeader: true,
    cantSplit: true,
    children: [
      ["DÒNG", 6],
      ["TÊN HÀNG / MODEL", 22],
      ["MÃ HS HIỆN TẠI", 12],
      ["ĐỀ XUẤT / KẾT QUẢ", 16],
      ["NHẬN ĐỊNH, LÝ DO VÀ ĐƯỜNG DẪN NGUỒN", 44],
    ].map(([label, width]) => cell(
      [paragraph([text(label, { size: 14, bold: true, color: "FFFFFF" })], { alignment: AlignmentType.CENTER, after: 0 })],
      width,
      { fill: blue },
    )),
  });
  const bodyRows = rows.map((row, index) => new TableRow({
    cantSplit: true,
    children: [
      cell([paragraph([text(row.line || String(index + 1), { size: 15, bold: true })], { alignment: AlignmentType.CENTER, after: 0 })], 6, { fill: index % 2 ? paleBlue : undefined }),
      cell([paragraph([text(row.description, { size: 15 })], { after: 0 })], 22, { fill: index % 2 ? paleBlue : undefined }),
      cell([paragraph([text(row.currentHs || "-", { size: 15, bold: true })], { alignment: AlignmentType.CENTER, after: 0 })], 12, { fill: index % 2 ? paleBlue : undefined }),
      cell([
        paragraph([text(row.result || "CHƯA CHỐT", { size: 14, bold: true, color: row.result === "ĐỔI MÃ" ? "A61B1B" : "17365D" })], { alignment: AlignmentType.CENTER, after: 20 }),
        paragraph([text(row.proposedHs || "-", { size: 16, bold: true })], { alignment: AlignmentType.CENTER, after: 20 }),
        paragraph([text(`Tin cậy: ${row.confidence || "Trung bình"}`, { size: 13, color: "555555" })], { alignment: AlignmentType.CENTER, after: 0 }),
      ], 16, { fill: index % 2 ? paleBlue : undefined }),
      cell([
        paragraph([text(row.reason || "Chưa có nhận định.", { size: 14 })], { after: 35, line: 215 }),
        sourceParagraph(row.sources),
      ], 44, { fill: index % 2 ? paleBlue : undefined, verticalAlign: VerticalAlign.TOP }),
    ],
  }));

  const doc = new Document({
    styles: {
      default: {
        document: { run: { font: "Arial", size: 18, color: "000000" }, paragraph: { spacing: { after: 80 } } },
      },
      paragraphStyles: [{
        id: "Title",
        name: "Title",
        basedOn: "Normal",
        next: "Normal",
        quickFormat: true,
        run: { font: "Arial", size: 28, bold: true, color: "000000" },
        paragraph: { alignment: AlignmentType.CENTER, spacing: { after: 100 } },
      }],
    },
    sections: [{
      properties: {
        page: {
          size: { orientation: PageOrientation.LANDSCAPE },
          margin: { top: 420, right: 620, bottom: 420, left: 620, header: 200, footer: 200 },
        },
      },
      children: [
        new Paragraph({ text: "BẢNG ĐỐI CHIẾU MÃ HS", heading: HeadingLevel.TITLE }),
        paragraph([text(
          `Tổng số ${rows.length} dòng hàng | Dữ liệu được lấy từ đoạn chat Project kiểm tra HS | Ngày tổng hợp: ${generatedAt.toLocaleDateString("vi-VN")}`,
          { size: 15, color: "444444" },
        )], { alignment: AlignmentType.CENTER, after: 90 }),
        paragraph([text("KẾT LUẬN NHANH ", { size: 15, bold: true }), text(quickConclusion, { size: 15 })], { after: 90, keepNext: true }),
        new Table({
          rows: [header, ...bodyRows],
          width: { size: 100, type: WidthType.PERCENTAGE },
          layout: TableLayoutType.FIXED,
          borders,
        }),
        paragraph([
          text("Lưu ý: ", { size: 13, bold: true }),
          text("Kết quả rà soát mang tính tham khảo theo dữ liệu và nguồn đã nêu; cần kiểm tra catalogue, nameplate và hồ sơ thực tế trước khi khai báo.", { size: 13, color: "555555" }),
        ], { before: 80, after: 0 }),
      ],
    }],
  });
  return Packer.toBuffer(doc);
}
