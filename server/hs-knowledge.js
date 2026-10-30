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

// Từ quá phổ biến không được dùng làm bằng chứng chính cho "mặt hàng tương tự".
// Đặc biệt tránh các va chạm kiểu mã nội bộ "AP" với chữ "áp" trong "điện áp".
const genericDescriptionTokens = new Set([
  "hang", "hoa", "loai", "khac", "moi", "san", "xuat", "nhap",
  "thiet", "bi", "dien", "dien-tu", "bo", "tu", "dung", "cho", "cua",
  "voi", "bang", "trong", "theo", "model", "cong", "suat", "dong",
  "chiec", "unit", "pcs", "pce", "100",
]);
const meaningfulTokens = (value) =>
  new Set(
    normalize(value)
      .split(" ")
      .filter((token) =>
        token.length >= 3 &&
        !genericDescriptionTokens.has(token) &&
        !/^\d{1,2}$/.test(token),
      ),
  );
const overlapCount = (a, b) => [...a].filter((token) => b.has(token)).length;
const similarity = (a, b) => {
  if (!a.size || !b.size) return { overlap: 0, dice: 0, containment: 0, score: 0 };
  const overlap = overlapCount(a, b);
  const dice = (2 * overlap) / (a.size + b.size);
  const containment = overlap / Math.min(a.size, b.size);
  // Containment giúp các mô tả dài vẫn nhận ra một lịch sử ngắn nhưng cùng hàng,
  // Dice ngăn vài từ chung trong hai mô tả rất khác nhau tạo điểm cao.
  return {
    overlap,
    dice,
    containment,
    score: 0.65 * dice + 0.35 * containment,
  };
};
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
  const queryText = normalize(textOf(item));
  if (!queryText) return [];

  const queryModel = normalize(item?.model || "");
  const queryCode = normalize(item?.code || "");
  const primaryDescription = String(item?.primaryDescription || item?.description || "").trim();
  const supplementalDescription = String(item?.supplementalDescription || "").trim();
  const queryDesc = normalize(primaryDescription);
  const queryOrigin = normalize(item?.origin || "");
  const queryDescTokens = meaningfulTokens(primaryDescription);
  const querySupplementalTokens = meaningfulTokens(supplementalDescription);
  const primaryInformative = queryDescTokens.size >= 2;

  const minScore = options.minScore ?? 0.45;
  const reliableOnly = options.reliableOnly === true;

  return entries
    .map((entry) => {
      const entryModel = normalize(entry.model || "");
      const entryCode = normalize(entry.code || "");
      const entryDesc = normalize(entry.description || entry.rawSample || "");
      const entryOrigin = normalize(entry.origin || "");
      const entryDescTokens = meaningfulTokens(
        [entry.description, entry.rawSample].filter(Boolean).join(" "),
      );

      const exactCode = Boolean(queryCode && entryCode && queryCode === entryCode);
      const exactModel = Boolean(queryModel && entryModel && queryModel === entryModel);
      const exactDescription = Boolean(
        queryDesc &&
        entryDesc &&
        Math.min(queryDesc.length, entryDesc.length) >= 12 &&
        (queryDesc.includes(entryDesc) || entryDesc.includes(queryDesc)),
      );

      const desc = similarity(queryDescTokens, entryDescTokens);
      const supplemental = similarity(querySupplementalTokens, entryDescTokens);
      const supplementalWeight = primaryInformative ? 0.12 : 0.35;
      const descriptionScore = Math.min(1, desc.score + supplemental.score * supplementalWeight);
      // Mô tả bổ sung chỉ được cộng thêm điểm, không được làm giảm core match của tên hàng.
      // Mã rất ngắn (AP, PC, AC...) chỉ đáng tin khi còn có model hoặc mô tả hỗ trợ.
      // Điều này tránh va chạm mã nội bộ phổ biến giữa các doanh nghiệp/sản phẩm.
      const trustedExactCode =
        exactCode &&
        (queryCode.length >= 4 || exactModel || descriptionScore >= 0.45);

      let score = descriptionScore;
      let matchKind = "description";

      if (trustedExactCode && exactModel) {
        score = Math.max(score, 1);
        matchKind = "exact-code-model";
      } else if (exactModel) {
        score = Math.max(score, 0.94);
        matchKind = "exact-model";
      } else if (trustedExactCode) {
        score = Math.max(score, 0.9);
        matchKind = "exact-code";
      } else if (exactCode) {
        score = Math.max(score, 0.58);
        matchKind = "short-code-only";
      } else if (exactDescription) {
        score = Math.max(score, 0.86);
        matchKind = "description-phrase";
      }

      // Nếu cả hai bên đều có model/mã hàng nhưng khác nhau, không để vài từ mô tả
      // chung đẩy lịch sử này lên mức "đáng tin".
      if (!exactModel && queryModel && entryModel) score *= 0.72;
      if (!exactCode && queryCode && entryCode) score *= 0.78;

      if (queryOrigin && entryOrigin && queryOrigin === entryOrigin && score >= 0.45)
        score += 0.03;

      score = Math.min(1, Number(score.toFixed(3)));

      // Chỉ lịch sử có bằng chứng mạnh mới được phép tự ưu tiên hoặc gửi cho AI
      // dưới nhãn "kho nội bộ ưu tiên".
      const strongPrimaryDescription =
        desc.overlap >= 2 &&
        (desc.score >= 0.7 || (desc.containment >= 0.8 && desc.dice >= 0.55));
      const strongSupplementalDescription =
        !primaryInformative &&
        supplemental.overlap >= 3 &&
        (supplemental.score >= 0.72 ||
          (supplemental.containment >= 0.85 && supplemental.dice >= 0.6));
      const strongDescription = strongPrimaryDescription || strongSupplementalDescription;
      const strongMatch =
        trustedExactCode ||
        exactModel ||
        exactDescription ||
        strongDescription;

      if (reliableOnly && !strongMatch) return null;
      if (!strongMatch && score < minScore) return null;

      const matchReason =
        matchKind === "exact-code-model"
          ? "Trùng chính xác mã hàng và model"
          : matchKind === "short-code-only"
            ? "Chỉ trùng mã hàng ngắn; chưa đủ căn cứ nếu mô tả/model không khớp"
          : matchKind === "exact-model"
            ? "Trùng chính xác model"
            : matchKind === "exact-code"
              ? "Trùng chính xác mã hàng"
              : matchKind === "description-phrase"
                ? "Mô tả chứa gần như nguyên cụm của lịch sử đã khai"
                : supplemental.score > 0
                  ? `Tên hàng tương đồng ${Math.round(desc.score * 100)}% với ${desc.overlap} từ khóa đặc trưng; mô tả bổ sung hỗ trợ ${Math.round(supplemental.score * 100)}%`
                  : `Tên hàng tương đồng ${Math.round(desc.score * 100)}% với ${desc.overlap} từ khóa đặc trưng`;

      return {
        ...entry,
        score,
        strongMatch,
        matchKind,
        matchReason,
        descriptionScore: Number(descriptionScore.toFixed(3)),
        coreDescriptionScore: Number(desc.score.toFixed(3)),
        supplementalDescriptionScore: Number(supplemental.score.toFixed(3)),
        descriptionOverlap: desc.overlap,
        exactCode,
        trustedExactCode,
        exactModel,
      };
    })
    .filter(Boolean)
    .sort((a, b) =>
      Number(b.strongMatch) - Number(a.strongMatch) ||
      b.score - a.score ||
      (b.uses || 0) - (a.uses || 0),
    )
    .slice(0, limit);
}


export function inferTradeTaxCodeFromHistory(hsCode, entries, options = {}) {
  const code = String(hsCode || "").trim();
  if (!/^\d{8}$/.test(code) || !Array.isArray(entries) || !entries.length) return null;

  const evaluate = (scope, predicate, minShare, minWeight) => {
    const votes = new Map();
    let totalWeight = 0;
    let records = 0;
    for (const entry of entries) {
      if (!predicate(entry)) continue;
      const tradeTaxCode = String(entry.tradeTaxCode || "").trim();
      if (!tradeTaxCode) continue;
      const weight = Math.max(1, Number(entry.uses || 1));
      votes.set(tradeTaxCode, (votes.get(tradeTaxCode) || 0) + weight);
      totalWeight += weight;
      records += 1;
    }
    if (!totalWeight || !votes.size) return null;
    const ranked = [...votes.entries()].sort((a, b) => b[1] - a[1]);
    const [bestCode, bestWeight] = ranked[0];
    const share = bestWeight / totalWeight;
    if (share < minShare || totalWeight < minWeight) return null;
    return {
      tradeTaxCode: bestCode,
      source: scope,
      share: Number(share.toFixed(4)),
      totalWeight,
      records,
      alternatives: ranked.slice(1, 4).map(([value, weight]) => ({
        tradeTaxCode: value,
        weight,
        share: Number((weight / totalWeight).toFixed(4)),
      })),
    };
  };

  return (
    evaluate(
      "exact-hs-history",
      (entry) => entry.hsCode === code,
      options.exactMinShare ?? 0.75,
      options.exactMinWeight ?? 2,
    ) ||
    evaluate(
      "same-6-digit-history",
      (entry) => String(entry.hsCode || "").startsWith(code.slice(0, 6)),
      options.prefix6MinShare ?? 0.9,
      options.prefix6MinWeight ?? 10,
    )
  );
}

export async function applyHsKnowledge(draft) {
  const entries = await loadHsKnowledge();
  if (!entries.length || !draft.items?.length) return { draft, matches: [] };
  const matches = [];
  draft.items.forEach((item, index) => {
    if (/^\d{8}$/.test(item.hsCode || "")) return;
    const [match] = findHsMatches(item, entries, 1, { reliableOnly: true });
    if (!match) return;
    item.hsCode = match.hsCode;
    item.reviewed = false;
    item.hsReason = `Từng dùng HS này cho mặt hàng tương tự. ${match.matchReason}. Tham chiếu: ${match.description || match.model || match.code}. Cần soát lại trước khi khai.`;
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
    const matches = findHsMatches(item, entries, 5, { reliableOnly: true });
    for (const match of matches) byId.set(match.id, match);
  }
  return [...byId.values()].slice(0, 20);
}
