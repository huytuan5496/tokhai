import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const paths = () => {
  const dataDir = process.env.HS_KNOWLEDGE_DIR || path.join(root, "data");
  return {
    dataDir,
    jsonFile: path.join(dataDir, "hs-knowledge.json"),
    mdFile: path.join(dataDir, "hs-knowledge.md"),
  };
};

const validHs = (value) => /^\d{8}$/.test(String(value || "").trim());
const normalize = (value) =>
  String(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
const tokens = (value) =>
  new Set(
    normalize(value)
      .split(" ")
      .filter((token) => token.length >= 2),
  );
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

export async function loadHsKnowledge() {
  const { jsonFile } = paths();
  try {
    const data = JSON.parse(await fs.readFile(jsonFile, "utf8"));
    return Array.isArray(data.entries) ? data.entries : [];
  } catch (error) {
    if (error.code === "ENOENT") return [];
    throw error;
  }
}

async function save(entries) {
  const { dataDir, jsonFile, mdFile } = paths();
  await fs.mkdir(dataDir, { recursive: true });
  const data = {
    updatedAt: new Date().toISOString(),
    note:
      "Kho HS nội bộ do người dùng sửa tay. Đây là dữ liệu tham khảo, cần soát lại trước khi khai.",
    entries,
  };
  await fs.writeFile(jsonFile + ".tmp", JSON.stringify(data, null, 2), "utf8");
  await fs.rename(jsonFile + ".tmp", jsonFile);
  const md = [
    "# Kho HS nội bộ",
    "",
    "Dữ liệu này được lưu khi người dùng sửa tay mã HS trong giao diện. Chỉ dùng để ưu tiên gợi ý cho mặt hàng tương tự, không phải kết luận pháp lý.",
    "",
    "| Mã HS | Mã hàng | Model | Mô tả | Xuất xứ | Lần dùng | Cập nhật |",
    "| --- | --- | --- | --- | --- | ---: | --- |",
    ...entries.map((entry) =>
      [
        entry.hsCode,
        entry.code || "",
        entry.model || "",
        entry.description || "",
        entry.origin || "",
        entry.uses || 1,
        entry.updatedAt || entry.createdAt || "",
      ]
        .map((cell) => String(cell).replace(/\|/g, "/"))
        .join(" | "),
    ),
    "",
  ].join("\n");
  await fs.writeFile(mdFile + ".tmp", md, "utf8");
  await fs.rename(mdFile + ".tmp", mdFile);
}

export async function rememberHs(item, context = {}) {
  const hsCode = String(item?.hsCode || "").trim();
  if (!validHs(hsCode) || !normalize(textOf(item))) {
    throw Object.assign(
      new Error("Cần mã HS 8 chữ số và thông tin mặt hàng để lưu."),
      { status: 400 },
    );
  }
  const entries = await loadHsKnowledge();
  const id = fingerprint(item, hsCode);
  const now = new Date().toISOString();
  const next = {
    id,
    hsCode,
    code: String(item.code || "").trim(),
    model: String(item.model || "").trim(),
    description: String(item.description || "").trim(),
    origin: String(item.origin || "").trim(),
    tradeTaxCode: String(item.tradeTaxCode || "").trim(),
    taxRate: item.exportTaxRate !== undefined && item.exportTaxRate !== null && item.exportTaxRate !== "" && !isNaN(Number(item.exportTaxRate)) ? Number(item.exportTaxRate) : (item.taxRate != null ? Number(item.taxRate) : null),
    vatRate: item.vatTaxRate !== undefined && item.vatTaxRate !== null && item.vatTaxRate !== "" && !isNaN(Number(item.vatTaxRate)) ? Number(item.vatTaxRate) : (item.vatRate != null ? Number(item.vatRate) : null),
    note: String(context.note || "Người dùng sửa tay mã HS").trim(),
    source: String(context.source || "").trim(),
    createdAt: now,
    updatedAt: now,
    uses: 1,
  };
  const index = entries.findIndex((entry) => entry.id === id);
  if (index >= 0) {
    entries[index] = {
      ...entries[index],
      ...next,
      tradeTaxCode: next.tradeTaxCode || entries[index].tradeTaxCode || "",
      taxRate: next.taxRate != null ? next.taxRate : entries[index].taxRate,
      vatRate: next.vatRate != null ? next.vatRate : entries[index].vatRate,
      createdAt: entries[index].createdAt || now,
      uses: (entries[index].uses || 1) + 1,
    };
  } else {
    entries.unshift(next);
  }
  await save(entries.slice(0, 50000));
  return index >= 0 ? entries[index] : next;
}

export function findHsMatches(item, entries, limit = 5, options = {}) {
  const query = normalize(textOf(item));
  if (!query) return [];
  const queryTokens = tokens(query);
  const queryModel = item.model ? normalize(item.model) : "";
  const queryCode = item.code ? normalize(item.code) : "";
  const queryDesc = item.description ? normalize(item.description) : "";
  return entries
    .map((entry) => {
      if (!entry._tokens) {
        entry._text = normalize([entry.code, entry.model, entry.description, entry.rawSample, entry.origin].filter(Boolean).join(" "));
        entry._tokens = tokens(entry._text);
      }
      const entryTokens = entry._tokens;
      const overlap = [...queryTokens].filter((token) =>
        entryTokens.has(token),
      ).length;
      if (overlap === 0 && !queryModel && !queryCode) return null;
      const union = new Set([...queryTokens, ...entryTokens]).size || 1;
      let score = overlap / union;
      if (queryModel && entry.model && queryModel === (entry._modelNorm ??= normalize(entry.model)))
        score += 0.55;
      if (
        (queryCode && entry.code && queryCode === (entry._codeNorm ??= normalize(entry.code))) ||
        (entry.code && entry.code.length >= 2 && queryTokens.has(entry._codeNorm ??= normalize(entry.code)))
      )
        score += 0.35;
      if (
        queryDesc && entry.description &&
        (queryDesc.includes(entry._descNorm ??= normalize(entry.description)) ||
         (entry._descNorm ??= normalize(entry.description)).includes(queryDesc))
      )
        score += 0.2;
      if (
        queryDesc && entry.rawSample &&
        (queryDesc.includes(entry._rawNorm ??= normalize(entry.rawSample)) ||
         (entry._rawNorm ??= normalize(entry.rawSample)).includes(queryDesc))
      )
        score += 0.3;
      return { ...entry, score: Math.min(1, Number(score.toFixed(3))) };
    })
    .filter((entry) => entry && entry.score >= (options.minScore ?? 0.42))
    .sort((a, b) => b.score - a.score || (b.uses || 0) - (a.uses || 0))
    .slice(0, limit);
}

export async function applyHsKnowledge(draft) {
  const entries = await loadHsKnowledge();
  if (!entries.length || !draft.items?.length) return { draft, matches: [] };
  const matches = [];
  draft.items.forEach((item, index) => {
    if (/^\d{8}$/.test(item.hsCode || "")) return;
    const [match] = findHsMatches(item, entries, 1);
    if (!match) return;
    item.hsCode = match.hsCode;
    item.reviewed = false;
    item.hsReason = `Từng dùng HS này cho mặt hàng tương tự. Khớp ${Math.round(match.score * 100)}% với: ${match.description || match.model || match.code}. Cần soát lại trước khi khai.`;
    if (match.tradeTaxCode && !item.tradeTaxCode) item.tradeTaxCode = match.tradeTaxCode;
    if (match.taxRate != null && item.exportTaxRate == null) item.exportTaxRate = match.taxRate;
    if (match.vatRate != null && item.vatTaxRate == null) item.vatTaxRate = match.vatRate;
    matches.push({ itemIndex: index, hsCode: match.hsCode, score: match.score, id: match.id });
  });
  if (matches.length)
    draft.warnings.push(
      `Đã gợi ý ${matches.length} mã HS từ kho HS nội bộ; cần kiểm tra trước khi khai.`,
    );
  return { draft, matches };
}

export async function hsContextForDraft(draft) {
  const entries = await loadHsKnowledge();
  if (!entries.length) return [];
  const byId = new Map();
  for (const item of draft.items || []) {
    const strong = findHsMatches(item, entries, 3);
    const matches = strong.length
      ? strong
      : findHsMatches(item, entries, 5, { minScore: 0.12 });
    for (const match of matches) byId.set(match.id, match);
  }
  return [...byId.values()].slice(0, 20);
}
