import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import XLSX from "xlsx";
import { loadHsKnowledge } from "../server/hs-knowledge.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dataDir = path.join(root, "data");
const jsonFile = path.join(dataDir, "hs-knowledge.json");
const mdFile = path.join(dataDir, "hs-knowledge.md");

const reportFiles = [
  {
    path: process.env.BAOCAO_GRW_XLS || "",
    sourceName: "Báo cáo XNK GRW (0202177200)",
  },
  {
    path: process.env.BAOCAO_HANAM_XLS || "",
    sourceName: "Báo cáo XNK 2024 Hà Nam (0700828159)",
  },
].filter((file) => file.path);

const clean = (s) => String(s || "").replace(/\s+/g, " ").trim();
const validHs = (s) => /^\d{8}$/.test(String(s || "").trim());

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
  console.log("=== Bắt đầu nạp tri thức HS từ 2 file Báo cáo chi tiết hàng hóa ===");

  const existingEntries = await loadHsKnowledge();
  console.log(`- Đang có sẵn: ${existingEntries.length} mặt hàng trong kho HS.`);

  const entryMap = new Map();
  for (const entry of existingEntries) {
    entryMap.set(entry.id, entry);
  }

  let totalRowsRead = 0;
  let newAdded = 0;
  let updated = 0;

  for (const rep of reportFiles) {
    if (!fs.existsSync(rep.path)) {
      console.warn(`Không tìm thấy file: ${rep.path}`);
      continue;
    }
    console.log(`\nĐang đọc file: ${path.basename(rep.path)}...`);
    const buf = fs.readFileSync(rep.path);
    const book = XLSX.read(buf);
    const sheet = book.Sheets["Sheet1"] || book.Sheets[book.SheetNames[0]];
    const range = XLSX.utils.decode_range(sheet["!ref"] || "A1:A1");

    console.log(`- Đọc được ${range.e.r - 9} dòng hàng... Đang xử lý bóc tách...`);

    for (let r = 10; r <= range.e.r; r++) {
      const hs = clean(sheet[XLSX.utils.encode_cell({ r, c: 21 })]?.v).replace(/\D/g, "");
      const rawDesc = clean(sheet[XLSX.utils.encode_cell({ r, c: 22 })]?.v);
      const rawCode = clean(sheet[XLSX.utils.encode_cell({ r, c: 20 })]?.v);
      const origin = clean(sheet[XLSX.utils.encode_cell({ r, c: 23 })]?.v);
      const toKhai = clean(sheet[XLSX.utils.encode_cell({ r, c: 1 })]?.v);
      const loaiHinh = clean(sheet[XLSX.utils.encode_cell({ r, c: 3 })]?.v);
      const bieuThue = clean(sheet[XLSX.utils.encode_cell({ r, c: 32 })]?.v);

      if (!validHs(hs) || !rawDesc) continue;
      totalRowsRead++;

      const desc = rawDesc.replace(/^[.#&]+/, "").trim();
      const code = rawCode === "." ? "" : rawCode;

      const item = {
        code,
        model: "",
        description: desc,
        origin: origin || "CN",
      };

      const id = fingerprint(item, hs);
      const now = new Date().toISOString();

      if (entryMap.has(id)) {
        const existing = entryMap.get(id);
        existing.uses = (existing.uses || 1) + 1;
        existing.updatedAt = now;
        updated++;
      } else {
        const entry = {
          id,
          hsCode: hs,
          code,
          model: "",
          description: desc,
          origin: origin || "CN",
          note: `Loại hình: ${loaiHinh || "XNK"}, Biểu thuế: ${bieuThue || "B30"} | TK: ${toKhai}`,
          source: rep.sourceName,
          createdAt: now,
          updatedAt: now,
          uses: 1,
        };
        entryMap.set(id, entry);
        newAdded++;
      }
    }
    console.log(`- Đã xử lý xong file ${path.basename(rep.path)}.`);
  }

  console.log(`\nTổng số dòng đã duyệt: ${totalRowsRead}`);
  console.log(`Số mặt hàng thêm mới: ${newAdded}`);
  console.log(`Số mặt hàng cập nhật tần suất (uses): ${updated}`);
  console.log(`Tổng kho HS sau khi gộp: ${entryMap.size} mặt hàng.`);

  const sortedEntries = [...entryMap.values()].sort((a, b) => (b.uses || 0) - (a.uses || 0));

  const data = {
    updatedAt: new Date().toISOString(),
    note: "Kho HS nội bộ tổng hợp từ các bộ tờ khai và báo cáo chi tiết hàng hóa xuất nhập khẩu đã thông quan.",
    entries: sortedEntries,
  };

  console.log(`\nĐang ghi file: ${jsonFile}...`);
  await fs.promises.writeFile(jsonFile + ".tmp", JSON.stringify(data, null, 2), "utf8");
  await fs.promises.rename(jsonFile + ".tmp", jsonFile);

  console.log(`Đang ghi file Markdown tra cứu: ${mdFile}...`);
  const mdEntries = sortedEntries.slice(0, 2500);
  const md = [
    "# Kho HS nội bộ",
    "",
    `Dữ liệu tổng hợp từ các bộ tờ khai và báo cáo hàng hóa chi tiết thực tế (Tổng cộng ${sortedEntries.length.toLocaleString("vi-VN")} mặt hàng). Bảng dưới đây hiển thị top ${mdEntries.length.toLocaleString("vi-VN")} mặt hàng có tần suất sử dụng cao nhất.`,
    "",
    "| Mã HS | Mã hàng | Model | Mô tả | Xuất xứ | Lần dùng | Nguồn |",
    "| --- | --- | --- | --- | --- | ---: | --- |",
    ...mdEntries.map((entry) =>
      [
        entry.hsCode,
        entry.code || "",
        entry.model || "",
        (entry.description || "").slice(0, 80),
        entry.origin || "",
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

  console.log("===> Hoàn tất nạp tri thức HS thành công!");
}

main().catch((err) => {
  console.error("Lỗi:", err);
  process.exit(1);
});
