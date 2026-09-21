import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import XLSX from "xlsx";
import Decimal from "decimal.js";
import { totals } from "../shared/model.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const cacheVersion = 2;
const resolveLocalPath = (value) => {
  const text = String(value || "").trim();
  if (!text) return "";
  return path.isAbsolute(text) ? text : path.join(root, text);
};
const tariffPath = () => resolveLocalPath(process.env.TARIFF_XLSX_PATH);
const cacheFile = () =>
  resolveLocalPath(process.env.TARIFF_CACHE_FILE) ||
  path.join(root, "data", "tariff-cache.json");

const clean = (value) => String(value ?? "").replace(/\s+/g, " ").trim();
const validHs = (value) => /^\d{8}$/.test(String(value || "").trim());
const stripHs = (value) => {
  const digits = String(value ?? "").replace(/\D/g, "");
  return digits.length === 8 ? digits : "";
};
const parseRate = (value) => {
  const text = clean(value);
  if (!text || text === "-" || text === "*") return null;
  const match = text.match(/\d+(?:[,.]\d+)?/);
  return match ? Number(match[0].replace(",", ".")) : null;
};
const parseRateOptions = (value) => {
  const text = clean(value);
  if (!text || text === "-" || text === "*") return [];
  return [
    ...new Set(
      [...text.matchAll(/\d+(?:[,.]\d+)?/g)]
        .map((match) => Number(match[0].replace(",", ".")))
        .filter((rate) => Number.isFinite(rate)),
    ),
  ];
};
const chooseRate = (value, { preferHighest = false } = {}) => {
  const options = parseRateOptions(value);
  if (!options.length) return null;
  return preferHighest ? Math.max(...options) : options[0];
};
const normalize = (value) =>
  clean(value)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
const stopwords = new Set([
  "the",
  "and",
  "for",
  "with",
  "other",
  "loai",
  "khac",
  "hang",
  "hoa",
  "cac",
  "cua",
  "cho",
  "bang",
  "chiec",
  "unit",
]);
const tokens = (value) =>
  new Set(
    normalize(value)
      .split(" ")
      .flatMap((token) => {
        if (token.endsWith("ies") && token.length > 4)
          return [token, `${token.slice(0, -3)}y`];
        if (token.endsWith("s") && token.length > 4) return [token, token.slice(0, -1)];
        return [token];
      })
      .filter((token) => token.length >= 3 && !stopwords.has(token)),
  );
const itemText = (item) =>
  [item?.code, item?.model, item?.description].filter(Boolean).join(" ");
const hasAny = (text, patterns) => patterns.some((pattern) => pattern.test(text));
const preferredPrefixes = (text) => {
  const normalized = normalize(text);
  const prefixes = [];
  const mentionsRubber = /\b(cao su|rubber)\b/.test(normalized);
  const mentionsPlastic = /\b(nhua|plastic|plastics)\b/.test(normalized);
  if (hasAny(normalized, [/\b(inverter|nghich luu|bien doi dien|bo bien doi)\b/]))
    prefixes.push("8504");
  if (hasAny(normalized, [/\b(semiconductor|transistor|tranzito|ban dan)\b/]))
    prefixes.push("8541");
  if (hasAny(normalized, [/\b(day dien|cap dien|day dan dien|electrical wire|electric wire|cable)\b/]))
    prefixes.push("8544");
  if (hasAny(normalized, [/\b(thiet bi dien|mach dien|dien tu|electrical|electric|electronic)\b/]))
    prefixes.push("85");
  if (mentionsRubber) prefixes.push("40");
  if (mentionsPlastic) prefixes.push("39");
  return [...new Set(prefixes)];
};
const materialPenalty = (query, hsCode) => {
  const text = normalize(query);
  if (hsCode.startsWith("40") && !/\b(cao su|rubber)\b/.test(text)) return 0.45;
  if (hsCode.startsWith("39") && !/\b(nhua|plastic|plastics)\b/.test(text)) return 0.3;
  return 0;
};
const semanticBoost = (query, entryText) => {
  const text = normalize(query);
  let boost = 0;
  if (/\b(inverter|nghich luu)\b/.test(text) && /\b(inverter|nghich luu)\b/.test(entryText))
    boost += 0.6;
  if (/\b(semiconductor|transistor|tranzito|ban dan)\b/.test(text) && /\b(semiconductor|transistor|tranzito|ban dan)\b/.test(entryText))
    boost += 0.35;
  if (/\b(day dien|cap dien|electrical wire|electric wire|cable)\b/.test(text) && /\b(day dan dien|day dien|cap|cable)\b/.test(entryText))
    boost += 0.25;
  return boost;
};
const stripDashes = (value) => clean(value).replace(/^[-–—\s]+/, "").trim();
const isOtherDescription = (value) =>
  /^(?:loại\s+khác|other|others)$/i.test(stripDashes(value));
const buildDisplayDescription = (description, context, language = "vi") => {
  const current = stripDashes(description);
  if (!current) return "";
  if (!isOtherDescription(current)) return description;
  const parent = [...context]
    .reverse()
    .map((line) => stripDashes(line))
    .find((line) => line && !isOtherDescription(line) && !/^\d{4,8}\b/.test(line));
  if (!parent) return description;
  return language === "en"
    ? `${description} of ${parent}`
    : `${description} của ${parent}`;
};
const likelyVietnamese = (value) =>
  /[àáảãạăằắẳẵặâầấẩẫậèéẻẽẹêềếểễệìíỉĩịòóỏõọôồốổỗộơờớởỡợùúủũụưừứửữựỳýỷỹỵđ]/i.test(value) ||
  /\b(loại|bằng|dùng|nắp|nút|túi|bình|chai|ống|suốt|chỉ|sợi|hàng|khác|nhựa|plastic)\b/i.test(value);
const contextFromSearchText = (searchText, description) => {
  const current = stripDashes(description);
  const parts = String(searchText || "")
    .split(/\s+-+\s+/)
    .map((part) => stripDashes(part).replace(/:$/, "").trim())
    .filter(Boolean)
    .filter((part) => !isOtherDescription(part))
    .filter((part) => stripDashes(part) !== current)
    .filter((part) => likelyVietnamese(part));
  return [...new Set(parts)].slice(-2);
};

function parseBt2026(rows) {
  const entries = [];
  const contextVi = [];
  const contextEn = [];
  for (const row of rows) {
    const hsCode = stripHs(row[5]);
    const descriptionVi = clean(row[6]);
    const descriptionEn = clean(row[7]);
    const displayDescriptionVi = buildDisplayDescription(descriptionVi, contextVi, "vi");
    const displayDescriptionEn = buildDisplayDescription(descriptionEn, contextEn, "en");
    const line = clean([descriptionVi, descriptionEn].filter(Boolean).join(" "));
    if (line) {
      if (descriptionVi) contextVi.push(descriptionVi);
      if (descriptionEn) contextEn.push(descriptionEn);
      if (contextVi.length > 16) contextVi.shift();
      if (contextEn.length > 16) contextEn.shift();
    }
    if (!hsCode) continue;
    entries.push({
      hsCode,
      descriptionVi,
      descriptionEn,
      displayDescriptionVi,
      displayDescriptionEn,
      searchText: [...contextVi, ...contextEn, descriptionVi, descriptionEn].join(" "),
      unit: clean(row[8]),
      importRate: chooseRate(row[13]),
      vatRate: chooseRate(row[16], { preferHighest: true }),
      vatRateRaw: clean(row[16]),
      vatRateOptions: parseRateOptions(row[16]),
      exportRate: chooseRate(row[87]),
      source: "BT2026",
    });
  }
  return entries;
}

function parseExportRates(rows) {
  const rates = new Map();
  for (const row of rows) {
    const hsCode = stripHs(row[5] || row[6] || row[1] || row[4]);
    if (!hsCode) continue;
    const rate = chooseRate(row[8]);
    if (rate !== null) rates.set(hsCode, rate);
  }
  return rates;
}

let explanatoryNotesCache = null;
export async function loadExplanatoryNotes() {
  if (explanatoryNotesCache) return explanatoryNotesCache;
  const notesPath = path.join(root, "data", "hs-explanatory-notes.json");
  try {
    const raw = await fs.readFile(notesPath, "utf8");
    explanatoryNotesCache = JSON.parse(raw);
    return explanatoryNotesCache;
  } catch {
    return { headings: {} };
  }
}

function hydrate(entries, notes = null) {
  const headingAnalysis = new Map();
  for (const entry of entries) {
    const h4 = entry.hsCode ? entry.hsCode.slice(0, 4) : "";
    if (!h4) continue;
    if (!headingAnalysis.has(h4)) {
      headingAnalysis.set(h4, {
        totalItems: 0,
        senItems: [],
        vatRates: new Set(),
      });
    }
    const info = headingAnalysis.get(h4);
    info.totalItems++;
    if (entry.descriptionVi?.includes("(SEN)") || entry.searchText?.includes("(SEN)")) {
      info.senItems.push({
        hsCode: entry.hsCode,
        descriptionVi: entry.descriptionVi,
      });
    }
    if (entry.vatRateOptions?.length) {
      entry.vatRateOptions.forEach((r) => info.vatRates.add(r));
    } else if (entry.vatRate != null) {
      info.vatRates.add(entry.vatRate);
    }
  }

  const enriched = [];
  let lastVi = "";
  let lastEn = "";
  const headings = notes?.headings || {};
  for (const entry of entries) {
    const next = { ...entry };
    const h4 = next.hsCode ? next.hsCode.slice(0, 4) : "";
    const note = headings[h4];
    if (note) {
      const analysis = headingAnalysis.get(h4) || { totalItems: 0, senItems: [], vatRates: new Set() };
      next.explanatoryNote = {
        heading: note.heading,
        headingCode: note.headingCode,
        chapter: note.chapter,
        title: note.title,
        page: note.page,
        sourceFile: note.sourceFile,
        officialDispatch: note.officialDispatch,
        vatReference: note.vatReference,
        vatNote: note.vatNote,
        excerpt: note.excerpt,
        sources: note.sources || [],
        subheadings: note.subheadings || {},
        totalItemsInHeading: analysis.totalItems,
        senCount: analysis.senItems.length,
        senItems: analysis.senItems.slice(0, 20),
        vatRatesInHeading: [...analysis.vatRates].sort((a, b) => a - b),
      };
      if (note.title && !next.searchText.includes(note.title)) {
        const snippet = note.excerpt ? note.excerpt.slice(0, 500) : "";
        next.searchText = `${next.searchText} ${note.title} ${snippet}`;
      }
    }
    if (!next.displayDescriptionVi) {
      const context = contextFromSearchText(next.searchText, next.descriptionVi);
      next.displayDescriptionVi =
        isOtherDescription(next.descriptionVi) && context.length
          ? `${next.descriptionVi} trong nhóm ${context.join("; ")}`
          : buildDisplayDescription(next.descriptionVi, lastVi ? [lastVi] : [], "vi");
    }
    if (!next.displayDescriptionEn)
      next.displayDescriptionEn = buildDisplayDescription(next.descriptionEn, lastEn ? [lastEn] : [], "en");
    if (next.descriptionVi && !isOtherDescription(next.descriptionVi)) lastVi = next.descriptionVi;
    if (next.descriptionEn && !isOtherDescription(next.descriptionEn)) lastEn = next.descriptionEn;
    enriched.push(next);
  }
  return {
    entries: enriched,
    byHs: new Map(enriched.map((entry) => [entry.hsCode, entry])),
  };
}

async function readCache(sourcePath, stat) {
  try {
    const data = JSON.parse(await fs.readFile(cacheFile(), "utf8"));
    if (
      data.version === cacheVersion &&
      data.sourcePath === sourcePath &&
      data.sourceMtimeMs === stat.mtimeMs &&
      data.sourceSize === stat.size &&
      Array.isArray(data.entries)
    ) {
      const notes = await loadExplanatoryNotes();
      return hydrate(data.entries, notes);
    }
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
  return null;
}

async function readPortableCache() {
  try {
    const data = JSON.parse(await fs.readFile(cacheFile(), "utf8"));
    if (data.version === cacheVersion && Array.isArray(data.entries)) {
      const notes = await loadExplanatoryNotes();
      return hydrate(data.entries, notes);
    }
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
  return null;
}

async function writeCache(sourcePath, stat, entries) {
  const target = cacheFile();
  await fs.mkdir(path.dirname(target), { recursive: true });
  const data = {
    version: cacheVersion,
    sourcePath,
    sourceMtimeMs: stat.mtimeMs,
    sourceSize: stat.size,
    updatedAt: new Date().toISOString(),
    entries,
  };
  await fs.writeFile(target + ".tmp", JSON.stringify(data), "utf8");
  await fs.rename(target + ".tmp", target);
}

let memoryCache;
export async function loadTariff() {
  const sourcePath = tariffPath();
  if (!sourcePath) {
    const cached = await readPortableCache();
    if (cached) return { available: true, sourcePath: cacheFile(), ...cached };
    return { available: false, sourcePath: cacheFile(), entries: [], byHs: new Map() };
  }
  let stat;
  try {
    stat = await fs.stat(sourcePath);
  } catch (error) {
    if (error.code === "ENOENT") {
      const cached = await readPortableCache();
      if (cached) return { available: true, sourcePath: cacheFile(), ...cached };
      return { available: false, sourcePath, entries: [], byHs: new Map() };
    }
    throw error;
  }
  if (
    memoryCache?.sourcePath === sourcePath &&
    memoryCache?.mtimeMs === stat.mtimeMs &&
    memoryCache?.size === stat.size
  )
    return { available: true, sourcePath, ...memoryCache.data };

  const cached = await readCache(sourcePath, stat);
  if (cached) {
    memoryCache = { sourcePath, mtimeMs: stat.mtimeMs, size: stat.size, data: cached };
    return { available: true, sourcePath, ...cached };
  }

  const book = XLSX.read(await fs.readFile(sourcePath), { cellDates: false });
  const btRows = XLSX.utils.sheet_to_json(book.Sheets.BT2026, {
    header: 1,
    defval: "",
    blankrows: false,
    raw: false,
  });
  const entries = parseBt2026(btRows);
  if (book.Sheets.XK) {
    const xkRows = XLSX.utils.sheet_to_json(book.Sheets.XK, {
      header: 1,
      defval: "",
      blankrows: false,
      raw: false,
    });
    const exportRates = parseExportRates(xkRows);
    entries.forEach((entry) => {
      if (exportRates.has(entry.hsCode)) entry.exportRate = exportRates.get(entry.hsCode);
    });
  }
  await writeCache(sourcePath, stat, entries);
  const notes = await loadExplanatoryNotes();
  const data = hydrate(entries, notes);
  memoryCache = { sourcePath, mtimeMs: stat.mtimeMs, size: stat.size, data };
  return { available: true, sourcePath, ...data };
}

export function findTariffMatches(item, tariff, limit = 5, options = {}) {
  const queryTexts = [itemText(item), ...(options.queryTexts || [])].filter(Boolean);
  const queryText = queryTexts.join(" ");
  const queryTokens = new Set(queryTexts.flatMap((text) => [...tokens(text)]));
  const prefixes = preferredPrefixes(queryText);
  if (!queryTokens.size) return [];
  return tariff.entries
    .map((entry) => {
      const shortTokens = tokens([entry.descriptionVi, entry.descriptionEn].filter(Boolean).join(" "));
      const contextTokens = tokens(entry.searchText);
      const shortOverlap = [...queryTokens].filter((token) => shortTokens.has(token)).length;
      const contextOverlap = [...queryTokens].filter((token) => contextTokens.has(token)).length;
      let score = (shortOverlap / queryTokens.size) * 0.75 + (contextOverlap / queryTokens.size) * 0.25;
      const entryText = normalize(entry.searchText);
      if (queryTexts.some((queryText) => {
        const query = normalize(queryText);
        return query && entryText.includes(query);
      })) score += 0.25;
      if (item.model && entryText.includes(normalize(item.model))) score += 0.2;
      if (prefixes.some((prefix) => entry.hsCode.startsWith(prefix))) score += 0.35;
      else if (prefixes.length) score -= 0.35;
      score += semanticBoost(queryText, entryText);
      score -= materialPenalty(queryText, entry.hsCode);
      return { ...entry, score: Math.max(0, Math.min(1, Number(score.toFixed(3)))) };
    })
    .filter((entry) => entry.score >= (options.minScore ?? 0.15))
    .sort((a, b) => b.score - a.score || a.hsCode.localeCompare(b.hsCode))
    .slice(0, limit);
}

function tariffRateForType(entry, type) {
  if (type === "export") return entry.exportRate ?? 0;
  return entry.importRate;
}

function fillTaxValues(draft, item, entry, overwrite = false) {
  const rate = tariffRateForType(entry, draft.type);
  if (rate === null || rate === undefined) return false;
  const shouldFillExportRate =
    overwrite || item.exportTaxRate === null || item.exportTaxRate === "";
  if (shouldFillExportRate)
    item.exportTaxRate = rate;
  if (entry.vatRate !== null && entry.vatRate !== undefined && (overwrite || item.vatTaxRate === null || item.vatTaxRate === ""))
    item.vatTaxRate = entry.vatRate;
  const sum = new Decimal(
    draft.items.reduce((total, current) => total + Number(current.amount || 0), 0),
  );
  if (!sum.gt(0) || !(Number(item.amount) > 0)) return true;
  const t = totals(draft);
  const baseForeign = new Decimal(t.customs ?? sum.toNumber())
    .mul(Number(item.amount))
    .div(sum);
  const exchangeRate = Number(draft.header.exchangeRate || 0);
  if (!(exchangeRate > 0)) return true;
  const taxableAmount = baseForeign.mul(exchangeRate).toDecimalPlaces(0);
  item.taxableAmount = taxableAmount.toNumber();
  item.taxableUnitPrice =
    Number(item.quantity) > 0
      ? taxableAmount.div(Number(item.quantity)).toDecimalPlaces(6).toNumber()
      : null;
  item.exportTaxAmount = taxableAmount.mul(rate).div(100).toDecimalPlaces(0).toNumber();
  const vatRate = Number(item.vatTaxRate);
  if (vatRate >= 0) {
    item.vatTaxAmount = taxableAmount.mul(vatRate).div(100).toDecimalPlaces(0).toNumber();
  }
  return true;
}

export async function applyTariffHsAndTaxes(draft, { overwrite = false } = {}) {
  const tariff = await loadTariff();
  if (!tariff.available || !draft.items?.length) return { draft, matches: [], taxes: [] };
  const matches = [];
  const taxes = [];
  draft.items.forEach((item, index) => {
    let entry = validHs(item.hsCode) ? tariff.byHs.get(item.hsCode) : null;
    if (!entry) {
      const [match] = findTariffMatches(item, tariff, 1);
      if (match?.score >= 0.62) {
        entry = match;
        item.hsCode = match.hsCode;
        item.reviewed = false;
        item.hsReason = `Tìm trong biểu thuế: mặt hàng gần với mã ${match.hsCode} - ${match.displayDescriptionVi || match.descriptionVi || match.displayDescriptionEn || match.descriptionEn}. Khớp ${Math.round(match.score * 100)}%, cần soát lại trước khi khai.`;
        matches.push({ itemIndex: index, hsCode: match.hsCode, score: match.score, source: match.source });
      }
    }
    if (!entry) return;
    if (fillTaxValues(draft, item, entry, overwrite)) {
      taxes.push({
        itemIndex: index,
        hsCode: entry.hsCode,
        rate: tariffRateForType(entry, draft.type),
        vatRate: entry.vatRate,
        vatRateRaw: entry.vatRateRaw || "",
        vatRateOptions: entry.vatRateOptions || [],
      });
    }
  });
  if (matches.length)
    draft.warnings.push(
      `Đã gợi ý ${matches.length} mã HS từ biểu thuế; cần kiểm tra mô tả hàng trước khi khai.`,
    );
  if (taxes.length && !Number(draft.header.exchangeRate || 0))
    draft.warnings.push(
      "Đã lấy được thuế suất từ biểu thuế nhưng chưa tính tiền thuế vì thiếu tỷ giá khai báo.",
    );
  const multiVat = taxes.filter((tax) => (tax.vatRateOptions || []).length > 1);
  if (multiVat.length)
    draft.warnings.push(
      `Có ${multiVat.length} dòng có VAT nhiều mức (${[...new Set(multiVat.map((tax) => tax.vatRateRaw).filter(Boolean))].join(", ")}); app tạm chọn mức cao nhất để tránh thiếu thuế, cần soát điều kiện giảm VAT trước khi khai.`,
    );
  return { draft, matches, taxes };
}

export async function tariffContextForDraft(draft, limitPerItem = 12, searchHints = {}) {
  const tariff = await loadTariff();
  if (!tariff.available || !draft.items?.length) return [];
  return draft.items
    .flatMap((item, index) => {
      const hints = searchHints[index] || {};
      const queryTexts = [
        ...(hints.queries || []),
        ...(hints.keywords || []),
        ...(hints.synonyms || []),
        ...(hints.chapterHints || []),
      ];
      const hintSummary = [
        ...(hints.queries || []),
        ...(hints.keywords || []),
        ...(hints.synonyms || []),
      ]
        .map((value) => clean(value))
        .filter(Boolean)
        .slice(0, 5);
      const chapterSummary = (hints.chapterHints || [])
        .map((value) => clean(value))
        .filter(Boolean)
        .slice(0, 3);
      const reasonFor = (match) => [
        hintSummary.length
          ? `AI lập truy vấn/từ khóa: ${hintSummary.join("; ")}.`
          : `Đối chiếu tên hàng "${clean(item.description || item.code || item.model)}" với mô tả biểu thuế.`,
        chapterSummary.length ? `Gợi ý nhóm/chương: ${chapterSummary.join("; ")}.` : "",
        `Mô tả biểu thuế gần nhất: ${match.displayDescriptionVi || match.descriptionVi || match.displayDescriptionEn || match.descriptionEn || match.hsCode}.`,
        `Điểm khớp ${Math.round((match.score || 0) * 100)}%.`,
        "Cần soát lại vật liệu, cấu tạo, điện áp/công dụng và chú giải biểu thuế trước khi dùng.",
      ].filter(Boolean).join(" ");
      const matches = findTariffMatches(item, tariff, limitPerItem, {
        queryTexts,
        minScore: 0.05,
      });
      return matches.map((match) => ({
        itemIndex: index,
        itemCode: item.code || "",
        itemDescription: item.description || "",
        itemModel: item.model || "",
        hsCode: match.hsCode,
        descriptionVi: match.descriptionVi || "",
        descriptionEn: match.descriptionEn || "",
        displayDescriptionVi: match.displayDescriptionVi || match.descriptionVi || "",
        displayDescriptionEn: match.displayDescriptionEn || match.descriptionEn || "",
        unit: match.unit || "",
        importRate: match.importRate,
        exportRate: match.exportRate,
        vatRate: match.vatRate,
        vatRateRaw: match.vatRateRaw || "",
        vatRateOptions: match.vatRateOptions || [],
        score: match.score,
        matchReason: reasonFor(match),
        source: match.source,
      }));
    })
    .slice(0, 300);
}

export async function enrichTariffItem(draft, index) {
  const result = await applyTariffHsAndTaxes(
    {
      ...draft,
      items: draft.items.map((item) => ({ ...item })),
      warnings: [...(draft.warnings || [])],
    },
    { overwrite: true },
  );
  return {
    item: result.draft.items[index],
    matches: result.matches.filter((match) => match.itemIndex === index),
    taxes: result.taxes.filter((tax) => tax.itemIndex === index),
    warnings: result.draft.warnings.slice((draft.warnings || []).length),
  };
}
