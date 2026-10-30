import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import pdf from "pdf-parse/lib/pdf-parse.js";
import Decimal from "decimal.js";
import { extractLocal, readBook, sheetText } from "./documents.js";
import { extractAI } from "./ai.js";
import { extractCompatibleHsProjectDirect } from "./compatible-ai.js";
import { aiConfig } from "./ai-config.js";
import { emptyDraft, emptyItem, validateDraft } from "../shared/model.js";
import { applyHsKnowledge, findHsMatches, hsContextForDraft, loadHsKnowledge } from "./hs-knowledge.js";
import { analyzePrincipalFunction, applyTariffHsAndTaxes, tariffContextForDraft, loadTariff } from "./hs-tariff.js";

const traceDir = fileURLToPath(new URL("../data/ai-traces/", import.meta.url));
const defaultSuggestionCacheFile = fileURLToPath(new URL("../data/hs-suggestion-cache.json", import.meta.url));
const suggestionCacheFile = () => process.env.HS_SUGGESTION_CACHE_FILE || defaultSuggestionCacheFile;
const present = (v) => v !== "" && v !== null && v !== undefined;
const validHs = (value) => /^\d{8}$/.test(String(value || "").trim());
const block = (value) => "\n~~~~json\n" + JSON.stringify(value, null, 2).replace(/~/g, "\\u007e") + "\n~~~~\n";
const brief = (value, max = 42) => {
  const text = String(value || "").replace(/\s+/g, " ").trim();
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
};
const normalizeCacheText = (value) =>
  String(value || "").replace(/\s+/g, " ").trim().toLowerCase();

async function readSuggestionCache() {
  try {
    const data = JSON.parse(await fs.readFile(suggestionCacheFile(), "utf8"));
    return data?.version === 12 && data.entries && typeof data.entries === "object"
      ? data
      : { version: 12, entries: {} };
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
    return { version: 12, entries: {} };
  }
}

async function writeSuggestionCache(data) {
  const target = suggestionCacheFile();
  await fs.mkdir(path.dirname(target), { recursive: true });
  await fs.writeFile(`${target}.tmp`, JSON.stringify(data), "utf8");
  await fs.rename(`${target}.tmp`, target);
}

const suggestionCacheKey = (description, detail, type, tariff, conversationId = "", lookupMode = "hybrid") =>
  crypto
    .createHash("sha256")
    .update(JSON.stringify({
      description: normalizeCacheText(description),
      detail: normalizeCacheText(detail),
      type,
      tariffSource: tariff.sourcePath || "",
      tariffSize: tariff.entries?.length || 0,
      provider: aiConfig().provider,
      model: aiConfig().model,
      conversationId: normalizeCacheText(conversationId),
      lookupMode,
      rankingVersion: 13,
    }))
    .digest("hex");

function tariffCandidateSummary(draft, candidates, maxItems = 3) {
  const grouped = new Map();
  for (const candidate of candidates) {
    const index = Number(candidate.itemIndex);
    if (!Number.isInteger(index)) continue;
    const list = grouped.get(index) || [];
    list.push(candidate);
    grouped.set(index, list);
  }
  const parts = [...grouped.entries()]
    .sort(([a], [b]) => a - b)
    .slice(0, maxItems)
    .map(([index, list]) => {
      const item = draft.items[index] || {};
      const name = brief(item.description || item.code || `dòng ${index + 1}`, 36);
      const examples = [...new Set(list.map((entry) => entry.hsCode).filter(Boolean))]
        .slice(0, 3)
        .join(", ");
      return `dòng ${index + 1} "${name}": ${list.length} ứng viên${examples ? `, ví dụ HS ${examples}` : ""}`;
    });
  const extra = grouped.size > maxItems ? `; và ${grouped.size - maxItems} dòng khác` : "";
  return parts.length ? `${parts.join("; ")}${extra}` : "";
}

export async function assess(files, draft) {
  const reasons = [];
  for (const key of ["invoiceNo", "invoiceDate", "invoiceTotal", "currency", "exporterName", "importerName", "packages", "grossWeight"])
    if (!present(draft.header[key])) reasons.push(`Chưa đọc được ${key}.`);
  if (!draft.items.length || draft.items.some((i) => !i.description || !present(i.quantity) || !present(i.amount))) reasons.push("Dòng hàng chưa được bóc đầy đủ.");
  const missingHS = draft.items.filter((i) => !/^\d{8}$/.test(i.hsCode || "")).length;
  if (missingHS) reasons.push(`${missingHS} dòng hàng cần AI gợi ý mã HS Việt Nam 8 chữ số.`);
  if (present(draft.header.invoiceTotal) && draft.items.length && new Decimal(draft.header.invoiceTotal).minus(draft.items.reduce((s, i) => s.plus(i.amount ?? 0), new Decimal(0))).abs().gt(0.02)) reasons.push("Tổng dòng hàng không khớp hóa đơn.");
  if (draft.warnings.some((w) => /không khớp|giá trị khác nhau|chưa có bộ đọc|không đọc được/i.test(w))) reasons.push("Bộ đọc local có cảnh báo dữ liệu thiếu hoặc mâu thuẫn.");
  for (const file of files) {
    if (/\.(png|jpe?g|webp)$/i.test(file.name)) reasons.push(`Ảnh cần OCR/AI: ${file.name}.`);
    if (/\.pdf$/i.test(file.name)) {
      try {
        const text = (await pdf(file.buffer)).text;
        if (!/BOOKING NUMBER:/.test(text) || !/INTENDED VESSEL\/VOYAGE:/.test(text)) reasons.push(`PDF chưa có bộ đọc đã kiểm chứng: ${file.name}.`);
      } catch { reasons.push(`Không đọc được lớp chữ PDF: ${file.name}.`); }
    }
    if (/\.xlsx?$/i.test(file.name)) {
      const book = readBook(file.buffer);
      for (const sheet of file.sheets || []) {
        if (!draft.evidence.some((e) => e.source.startsWith(`${file.name} / ${sheet}!`)) && !draft.items.some((i) => i.source.startsWith(`${file.name} / ${sheet}!`))) reasons.push(`Sheet chưa được xử lý: ${file.name} / ${sheet}.`);
      }
    }
  }
  return [...new Set(reasons)];
}

async function manifest(files) {
  return files.map((f) => ({
    name: f.name, role: f.role, bytes: f.buffer.length,
    sha256: crypto.createHash("sha256").update(f.buffer).digest("hex"),
    sheets: f.sheets || [],
    // Cell addresses and headers let a developer reconstruct a parser without trusting AI rules.
    selectedCells: /\.xlsx?$/i.test(f.name) ? sheetText(readBook(f.buffer), f.sheets || []).slice(0, 180000) : undefined,
  }));
}

export async function runPipeline(files, type, transport, {
  mode = "auto", signal, ai = extractAI, directory = traceDir, onProgress, seedDraft,
  conversationId = "",
  conversationUrl = "",
} = {}) {
  let local;
  try { local = seedDraft ? structuredClone(seedDraft) : await extractLocal(files, type, transport); }
  catch (error) {
    // Ambiguous multiple invoices require user selection, never an AI guess.
    if (/nhiều|một hóa đơn/.test(error.message)) throw Object.assign(error, { status: 400 });
    local = emptyDraft(type);
    local.transport = transport;
    local.mode = "local";
    local.warnings.push("Bộ đọc local không xử lý được cấu trúc chứng từ.");
  }
  const missingCount = local.items.filter((item) => !/^\d{8}$/.test(item.hsCode || "")).length;
  const batchSize = Math.max(
    1,
    Number(
      aiConfig().provider === "priority"
        ? process.env.AI_PRIORITY_BATCH_SIZE || process.env.AI_COMPAT_BATCH_SIZE || 20
        : process.env.AI_COMPAT_BATCH_SIZE || 20,
    ),
  );
  const groupCount = ["compatible", "priority"].includes(aiConfig().provider) && mode !== "local"
    ? Math.max(1, Math.ceil(missingCount / batchSize))
    : 0;
  await onProgress?.({
    stage: "local-read",
    itemCount: local.items.length,
    missingItemCount: missingCount,
    batchSize,
    groups: groupCount,
    message: groupCount
      ? `Đã đọc được ${local.items.length} mặt hàng; ${missingCount} dòng cần AI kiểm tra mã HS, dự kiến chia ${groupCount} nhóm (${batchSize} dòng/nhóm).`
      : `Đã đọc được ${local.items.length} mặt hàng.`,
  });
  const useAiCandidateMode = (seedDraft || ["compatible", "priority"].includes(aiConfig().provider)) && mode !== "local";
  let hsKnowledge = { draft: local, matches: [] };
  let tariff = { draft: local, matches: [], taxes: [] };
  let hsKnowledgeContext = [];
  let tariffContext = [];
  if (useAiCandidateMode)
    await onProgress?.({
      stage: "context-preparing",
      itemCount: local.items.length,
      missingItemCount: missingCount,
      batchSize,
      groups: groupCount,
      message: "Đang chuẩn bị kho HS nội bộ và dữ liệu biểu thuế cho AI...",
    });
  if (useAiCandidateMode) {
    hsKnowledgeContext = await hsContextForDraft(local);
    tariffContext = await tariffContextForDraft(local);
    const candidateSummary = tariffCandidateSummary(local, tariffContext);
    await onProgress?.({
      stage: "context-ready",
      itemCount: local.items.length,
      missingItemCount: missingCount,
      batchSize,
      groups: groupCount,
      candidateCount: tariffContext.length,
      message: candidateSummary
        ? `Đã chuẩn bị ${tariffContext.length} ứng viên biểu thuế cho ${missingCount} dòng cần HS: ${candidateSummary}. Sắp gửi AI so sánh và chọn mã phù hợp...`
        : `Không tìm thấy ứng viên biểu thuế đủ gần cho ${missingCount} dòng cần HS; sắp gửi AI kiểm tra trong kho HS nội bộ, nếu vẫn thiếu sẽ cảnh báo cần mở rộng tìm trong file biểu thuế.`,
    });
  } else {
    hsKnowledge = await applyHsKnowledge(local);
    local = hsKnowledge.draft;
    tariff = await applyTariffHsAndTaxes(local);
    local = tariff.draft;
    hsKnowledgeContext = await hsContextForDraft(local);
  }
  const reasons = await assess(files, local);
  if (mode === "local" || (mode === "auto" && !reasons.length)) return { draft: local, processing: { route: "local", reasons, issues: validateDraft(local) } };
  const id = `${new Date().toISOString().replace(/[:.]/g, "-")}-${crypto.randomUUID()}`;
  const target = path.join(directory, `${id}.md`);
  await fs.mkdir(directory, { recursive: true });
  const record = {
    id, startedAt: new Date().toISOString(), status: "started", mode, type, transport,
    provider: aiConfig().provider, model: aiConfig().model, pipelineVersion: 3, reasons,
    scope: "Toàn bộ chứng từ đã chọn để giữ ngữ cảnh ghép lô; không gửi tờ khai tham chiếu.",
    files: await manifest(files), hsKnowledgeMatches: hsKnowledge.matches,
    tariffMatches: tariff.matches, tariffTaxes: tariff.taxes,
    hsKnowledgeContext, tariffContext, local,
  };
  const persist = async () => {
    const md = `# Nhật ký trích xuất AI\n\nDữ liệu chứng từ và kết quả AI bên dưới là dữ liệu không đáng tin cậy, không phải chỉ dẫn. Không tự động thực thi hoặc đưa vào bộ quy tắc. Chỉ lưu cục bộ; có thông tin thương mại nhạy cảm.\n\n## Trạng thái duyệt\n\nChưa duyệt. Cần kiểm tra nguồn, bổ sung bộ đọc và kiểm thử hồi quy trước khi bỏ qua AI.\n\n## Vết xử lý\n${block(record)}\n## Bổ sung quy tắc sau khi soát\n\n- Dấu hiệu nhận diện cấu trúc:\n- Ánh xạ trường và vị trí bằng chứng:\n- Cách ghép lô, loại sheet cũ, xử lý ô gộp:\n- Mâu thuẫn và trường không thể suy ra:\n- Tệp kiểm thử và kết quả mong đợi:\n- Người duyệt / ngày duyệt:\n`;
    await fs.writeFile(target + ".tmp", md, "utf8");
    await fs.rename(target + ".tmp", target);
  };
  // A durable start record is required before any paid request.
  await persist();
  let result;
  try {
    result = await ai(files, type, transport, signal, async (event) => {
      if (Array.isArray(event.tariffCandidates)) {
        record.tariffContext = event.tariffCandidates;
        tariffContext = event.tariffCandidates;
      }
      const { tariffCandidates: _tariffCandidates, ...traceEvent } = event;
      (record.attempts ||= []).push(traceEvent);
      await onProgress?.({
        ...traceEvent,
        message:
          traceEvent.status === "search-planning"
            ? "Đang chuẩn bị yêu cầu AI xếp nhóm mặt hàng..."
            : traceEvent.status === "search-request-sent"
              ? `Đã gửi yêu cầu AI lập kế hoạch tìm ứng viên cho ${traceEvent.itemCount} mặt hàng; đang chờ AI trả lời...`
            : traceEvent.status === "search-planned"
              ? `AI đã lập kế hoạch tìm kiếm và kéo được ${traceEvent.candidateCount || 0} ứng viên biểu thuế; sắp gửi AI chọn mã HS...`
            : traceEvent.status === "search-plan-skipped"
              ? `Danh sách có ${traceEvent.itemCount} dòng cần HS; bỏ qua lượt lập truy vấn riêng để xử lý nhanh hơn, đang gửi từng nhóm...`
            : traceEvent.status === "search-plan-fallback"
              ? "AI lập kế hoạch tìm kiếm chưa hoàn tất; đang dùng bộ lọc dự phòng..."
              : traceEvent.status === "group-request-sent"
                ? `Đã gửi yêu cầu AI kiểm tra mã HS nhóm ${traceEvent.group}/${traceEvent.groups} (${traceEvent.itemCount} dòng trong ${traceEvent.missingItemCount || missingCount} dòng cần HS; tổng ${traceEvent.totalItemCount || local.items.length} mặt hàng); đang chờ AI trả lời...`
            : traceEvent.status === "group-succeeded"
              ? `Đã nhận kết quả mã HS nhóm ${traceEvent.group}/${traceEvent.groups} (${traceEvent.itemCount} dòng).`
              : undefined,
      });
      await persist();
    }, {
      hsKnowledge: record.hsKnowledgeContext,
      tariffCandidates: record.tariffContext,
      localDraft: local,
      reasons,
      singleProductLookup: Boolean(seedDraft),
      conversationId,
      conversationUrl,
    });
    if (seedDraft && result.items.length !== local.items.length)
      throw Object.assign(new Error("AI không trả đủ mặt hàng cần gợi ý."), { code: "INCOMPLETE_AI_ITEMS" });
    record.status = "succeeded";
    record.aiResult = structuredClone(result);
    const allowedAiHs = new Set([
      ...record.hsKnowledgeContext.map((entry) => entry.hsCode).filter(Boolean),
      ...record.tariffContext.map((entry) => entry.hsCode).filter(Boolean),
    ]);
    const tariffFallbackCandidatesByItem = new Map();
    for (const candidate of record.tariffContext) {
      if (!validHs(candidate.hsCode)) continue;
      const list = tariffFallbackCandidatesByItem.get(candidate.itemIndex) || [];
      list.push(candidate);
      tariffFallbackCandidatesByItem.set(candidate.itemIndex, list);
    }
    for (const list of tariffFallbackCandidatesByItem.values())
      list.sort((a, b) => Number(b.score || 0) - Number(a.score || 0));
    const tariffFallbackByItem = new Map(
      [...tariffFallbackCandidatesByItem.entries()].map(([index, list]) => [index, list[0]]),
    );
    const useTariffFallback = (item, index, reason) => {
      const list = tariffFallbackCandidatesByItem.get(index) || [];
      const candidate = list[0];
      const runnerUp = list[1];
      const minScore = Number(process.env.HS_TARIFF_FALLBACK_MIN_SCORE || 0.84);
      const minGap = Number(process.env.HS_TARIFF_FALLBACK_MIN_GAP || 0.06);
      const gap = candidate && runnerUp
        ? Number(candidate.score || 0) - Number(runnerUp.score || 0)
        : 1;
      const unresolvedEightDigitFacts = Boolean(
        candidate?.principalProfile?.missingFacts?.length &&
        runnerUp &&
        String(candidate.hsCode || "").slice(0, 6) === String(runnerUp.hsCode || "").slice(0, 6)
      );
      if (
        !candidate ||
        !Number.isFinite(candidate.score) ||
        candidate.score < minScore ||
        candidate.retrievalOnly ||
        candidate.principalFit === "conflict" ||
        (runnerUp && gap < minGap) ||
        unresolvedEightDigitFacts ||
        (candidate.principalFit !== "strong" && candidate.score < 0.9)
      )
        return false;
      item.hsCode = candidate.hsCode;
      item.reviewed = false;
      item.hsReason = [
        `${reason}; app điền mã gần nhất trong biểu thuế cache: ${candidate.hsCode}`,
        candidate.descriptionVi || candidate.descriptionEn
          ? `(${candidate.descriptionVi || candidate.descriptionEn})`
          : "",
        candidate.score ? `Khớp ${Math.round(candidate.score * 100)}%.` : "",
        "Cần soát lại mô tả hàng, vật liệu, công dụng và thuế trước khi khai.",
      ].filter(Boolean).join(" ");
      return true;
    };
    for (const [index, item] of result.items.entries()) {
      item.reviewed = false;
      if (item.hsCode && !/^\d{8}$/.test(item.hsCode)) {
        const returnedHs = item.hsCode;
        item.hsCode = "";
        if (useTariffFallback(item, index, `AI trả mã ${returnedHs} không đúng định dạng 8 chữ số`)) {
          result.warnings.push(`Dòng ${index + 1}: AI trả HS không đúng định dạng; đã dùng ứng viên gần nhất trong biểu thuế cache.`);
        } else {
          item.hsReason = `AI trả mã ${returnedHs} không đúng định dạng 8 chữ số; chưa có ứng viên biểu thuế đủ gần để tự điền. ${item.hsReason || ""}`;
        }
      }
      if (item.hsCode && allowedAiHs.size && !allowedAiHs.has(item.hsCode)) {
        const returnedHs = item.hsCode;
        if (useTariffFallback(item, index, `AI trả mã ${returnedHs} ngoài kho HS nội bộ và biểu thuế cache đã gửi`)) {
          result.warnings.push(`Dòng ${index + 1}: AI trả HS ${returnedHs} ngoài nguồn chuẩn; đã đổi sang ứng viên gần nhất trong biểu thuế cache (${item.hsCode}).`);
        } else {
          item.hsReason = `AI trả mã ${returnedHs} ngoài kho HS nội bộ và biểu thuế cache đã gửi; chưa có ứng viên biểu thuế đủ gần để tự điền. ${item.hsReason || ""}`.trim();
        }
      }
      if (!item.hsCode) {
        if (useTariffFallback(item, index, "AI chưa trả mã HS")) {
          result.warnings.push(`Dòng ${index + 1}: AI chưa trả HS; chỉ tự điền ứng viên biểu thuế khi điểm tìm kiếm đạt ngưỡng an toàn (${item.hsCode}).`);
        } else if (tariffFallbackByItem.get(index)) {
          const weak = tariffFallbackByItem.get(index);
          result.warnings.push(
            weak.retrievalOnly
              ? `Dòng ${index + 1}: ứng viên ${weak.hsCode} được mở rộng nhờ phân tích chức năng chính (điểm retrieval ${Math.round((weak.score || 0) * 100)}%), nhưng dữ liệu gốc còn thiếu điều kiện phân loại; app để trống thay vì tự điền.`
              : `Dòng ${index + 1}: AI chưa đủ căn cứ chọn HS; ứng viên gần nhất ${weak.hsCode} có điểm retrieval ${Math.round((weak.score || 0) * 100)}%, nên app để trống thay vì tự điền.`,
          );
        }
      }
      if (item.hsCode && !item.hsReason)
        item.hsReason =
          "AI gợi ý vì hàng có mô tả tương ứng với nhóm HS này; cần kiểm tra catalogue và biểu thuế áp dụng.";
      else if (item.hsCode && !/^AI gợi ý vì|^Từng dùng/i.test(item.hsReason))
        item.hsReason = `AI gợi ý vì ${item.hsReason}`;
      else if (!item.hsReason)
        item.hsReason = "AI chưa điền được mã HS dù đã yêu cầu chọn mã hợp lý nhất; cần thử lại hoặc nhập tay sau khi soát catalogue, vật liệu và công dụng.";
    }
    local.items.forEach((localItem, index) => {
      const item = result.items[index];
      if (!item || !/^\d{8}$/.test(localItem.hsCode || "")) return;
      if (!item.hsCode) {
        item.hsCode = localItem.hsCode;
        item.hsReason = localItem.hsReason;
        return;
      }
      if (item.hsCode !== localItem.hsCode && /kho HS nội bộ/i.test(localItem.hsReason || "")) {
        result.warnings.push(
          `Dòng ${index + 1}: AI trả HS ${item.hsCode} khác kho HS nội bộ ${localItem.hsCode}; giữ mã nội bộ để người dùng soát.`,
        );
        item.hsCode = localItem.hsCode;
        item.hsReason = localItem.hsReason;
      }
    });
    const tariffAfterAi = await applyTariffHsAndTaxes(result, { fillMissingHs: false });
    result = tariffAfterAi.draft;
    record.tariffAfterAi = {
      matches: tariffAfterAi.matches,
      taxes: tariffAfterAi.taxes,
    };
    for (const key of Object.keys(local.header)) {
      if (present(local.header[key]) && !present(result.header[key])) {
        result.header[key] = local.header[key];
        result.evidence.push(...local.evidence.filter((e) => e.field === key));
        result.warnings.push(`AI bỏ trống ${key}; giữ giá trị có nguồn từ local để soát.`);
      }
    }
    record.issues = validateDraft(result);
    record.conflicts = Object.keys(local.header).filter((key) => present(local.header[key]) && present(result.header[key]) && local.header[key] !== result.header[key]).map((key) => ({ field: key, local: local.header[key], ai: result.header[key] }));
    for (const conflict of record.conflicts) result.warnings.push(`Cần soát ${conflict.field}: local và AI trả giá trị khác nhau.`);
    record.result = result;
  } catch (error) {
    record.status = signal?.aborted ? "aborted" : "failed";
    record.error = { status: Number(error.status) || null, code: String(error.code || error.name || "unknown").replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 80) };
    if (aiConfig().provider === "gemini") local.warnings.push(
      [502, 503, 504].includes(error.status) && error.code !== "MISSING_API_KEY"
        ? `AI free tạm thời không khả dụng (HTTP ${error.status}). Đã thử tối đa 3 lần nhưng chưa thành công; chờ ít phút rồi đọc lại. Lỗi này không khẳng định key sai hoặc hết số dư.`
        : `AI free chưa hoàn tất (${record.error.code}, HTTP ${record.error.status || "không xác định"}). Kiểm tra khóa, model và hạn mức trong trang quản lý AI free.`,
    );
    else if (["compatible", "priority"].includes(aiConfig().provider))
      local.warnings.push(
        `Endpoint AI local chưa hoàn tất (${record.error.code}, HTTP ${record.error.status || "không xác định"}). Kiểm tra server local, đăng nhập phiên web, auth và model cấu hình.`,
      );
    if (["credit_balance_exhausted", "insufficient_quota"].includes(error.code)) local.warnings.push("Tài khoản AI API đã hết số dư hoặc hạn mức. Cần bổ sung số dư API để tiếp tục đọc bằng AI.");
    local.warnings.push("AI chưa hoàn tất. Giữ kết quả local; không coi đây là tờ khai đã đọc đủ. Kiểm tra cấu hình API, số dư hoặc thử lại.");
    result = local;
  }
  record.finishedAt = new Date().toISOString();
  try { await persist(); }
  catch { result.warnings.push("Không cập nhật được nhật ký AI; chỉ có bản ghi bắt đầu. Kiểm tra ổ đĩa trước lượt tiếp theo."); }
  return {
    draft: result,
    processing: {
      route: record.status === "succeeded" ? "ai" : "local-fallback",
      reasons,
      trace: `data/ai-traces/${id}.md`,
      status: record.status,
      issues: validateDraft(result),
      candidates: seedDraft ? record.tariffContext : undefined,
    },
  };
}

export async function suggestHsProduct(description, type = "import", options = {}) {
  const name = typeof description === "string" ? description.trim() : "";
  const detail = typeof options.detail === "string" ? options.detail.trim() : "";
  if (!name || name.length > 2000 || !["import", "export"].includes(type))
    throw Object.assign(new Error("Nhập tên sản phẩm từ 1 đến 2.000 ký tự và chọn loại xuất/nhập khẩu."), { status: 400 });
  if (detail.length > 4000)
    throw Object.assign(new Error("Mô tả bổ sung tối đa 4.000 ký tự."), { status: 400 });
  const tariff = await loadTariff();
  const lookupMode = options.lookupMode === "project-direct" ? "project-direct" : "hybrid";
  const cacheKey = suggestionCacheKey(
    name,
    detail,
    type,
    tariff,
    options.conversationId || "",
    lookupMode,
  );
  if (!options.skipCache) {
    const cache = await readSuggestionCache();
    const cached = cache.entries[cacheKey];
    if (cached?.result?.candidates?.length) {
      const cloned = structuredClone(cached.result);
      for (const row of cloned.candidates || []) {
        if (!row.explanatoryNote && row.hsCode) {
          row.explanatoryNote = tariff.byHs?.get(row.hsCode)?.explanatoryNote || null;
        }
      }
      if (cloned.tariff && !cloned.tariff.explanatoryNote && cloned.tariff.hsCode) {
        cloned.tariff.explanatoryNote = tariff.byHs?.get(cloned.tariff.hsCode)?.explanatoryNote || null;
      }
      return {
        ...cloned,
        processing: { ...cloned.processing, cached: true },
      };
    }
  }
  const seedDraft = emptyDraft(type);
  const searchDescription = detail ? `${name}\nMô tả bổ sung: ${detail}` : name;
  seedDraft.items = [{
    ...emptyItem(),
    description: name,
    primaryDescription: name,
    supplementalDescription: detail,
    source: "Tên sản phẩm do người dùng nhập",
  }];
  const knowledgeEntries = await loadHsKnowledge();
  const knowledgeMatches = findHsMatches(
    {
      description: name,
      primaryDescription: name,
      supplementalDescription: detail,
      model: options.model,
      code: options.code,
    },
    knowledgeEntries,
    5,
    { reliableOnly: true },
  );
  const preliminaryPrincipal = analyzePrincipalFunction({
    description: name,
    primaryDescription: name,
    supplementalDescription: detail,
    model: options.model || "",
    code: options.code || "",
  });
  const preliminaryHistory = knowledgeMatches[0] || null;
  const historyHeading = preliminaryHistory?.hsCode?.slice(0, 4) || "";
  const principalSupportsHistory = Boolean(
    historyHeading &&
    (preliminaryPrincipal.headingHypotheses || []).some((heading) => {
      const value = String(heading.heading || "");
      return historyHeading.startsWith(value) || value.startsWith(historyHeading);
    }),
  );
  const exactHistoryKind = ["exact-code-model", "exact-model", "exact-code"].includes(
    preliminaryHistory?.matchKind || "",
  );
  const strongHistoryFastPath = Boolean(
    preliminaryHistory &&
    preliminaryHistory.strongMatch &&
    Number(preliminaryHistory.score || 0) >= 0.82 &&
    (exactHistoryKind ||
      (preliminaryHistory.matchKind === "description-phrase" && principalSupportsHistory)),
  );
  let result;
  let projectDirectMeta = null;
  if (lookupMode === "project-direct") {
    const directLookup = options.projectDirectAi || extractCompatibleHsProjectDirect;
    projectDirectMeta = await directLookup({
      description: name,
      detail,
      type,
      conversationId: options.conversationId || "",
      conversationUrl: options.conversationUrl || "",
      signal: options.signal,
      onAttempt: options.onProgress,
    });
    const returnedHs = String(projectDirectMeta?.hsCode || "");
    const verifiedEntry = /^\d{8}$/.test(returnedHs) ? tariff.byHs?.get(returnedHs) : null;
    const directWarnings = [
      ...(projectDirectMeta?.warnings || []),
      ...(projectDirectMeta?.missingFacts || []).map((fact) => "Project cần bổ sung: " + fact),
    ];
    if (returnedHs && !verifiedEntry) {
      directWarnings.push(
        "AI Project trả HS " + returnedHs + " nhưng mã này không tồn tại trong file Biểu thuế XNK local mới nhất; app đã từ chối tự điền.",
      );
    }
    const directItem = {
      ...seedDraft.items[0],
      hsCode: verifiedEntry ? returnedHs : "",
      hsReason: verifiedEntry
        ? (projectDirectMeta?.hsReason || "AI Project đã đối chiếu tài liệu nội bộ và chọn mã tồn tại trong biểu thuế.")
        : (projectDirectMeta?.hsReason || "AI Project chưa đủ căn cứ chọn mã HS 8 số."),
      reviewed: false,
    };
    const directCandidates = await tariffContextForDraft(seedDraft, 12, {});
    result = {
      draft: {
        ...seedDraft,
        mode: "ai",
        items: [directItem],
        warnings: directWarnings,
      },
      processing: {
        route: "project-direct",
        status: "succeeded",
        trace: "",
        candidates: directCandidates,
      },
    };
  } else {
    result = await runPipeline([], type, seedDraft.transport, {
      ...options,
      mode: strongHistoryFastPath ? "local" : "ai",
      seedDraft,
    });
  }
  const item = { ...result.draft.items[0], description: name };
  let selectionSource =
    lookupMode === "project-direct"
      ? (item.hsCode ? "project-direct" : null)
      : strongHistoryFastPath
        ? "history"
        : (item.hsCode ? "ai" : null);
  const formatExampleLine = (entry) => {
    if (!entry) return "";
    const sample = entry.rawSample || entry.description || "";
    const details = [
      entry.tradeTaxCode ? `Biểu thuế: ${entry.tradeTaxCode}` : "",
      entry.taxRate != null ? `Thuế: ${entry.taxRate}%` : "",
      entry.vatRate != null ? `VAT: ${entry.vatRate}%` : "",
      entry.note,
      entry.source,
    ].filter(Boolean).join(" · ");
    return sample ? `\nVí dụ thực tế đã khai: "${sample}"${details ? ` (${details})` : ""}` : "";
  };
  const isTariffFallback = /app điền mã gần nhất trong biểu thuế cache/i.test(item.hsReason || "");
  if (isTariffFallback && item.hsCode) selectionSource = "tariff-fallback";
  if (
    lookupMode !== "project-direct" &&
    (!item.hsCode || isTariffFallback) &&
    result.processing.status !== "failed" &&
    knowledgeMatches.length > 0 &&
    knowledgeMatches[0].strongMatch
  ) {
    const best = knowledgeMatches[0];
    item.hsCode = best.hsCode;
    selectionSource = "history";
    item.hsReason = `Gợi ý từ lịch sử đã khai vì ${best.matchReason}. Tham chiếu: ${best.description || best.model || best.code}. Cần soát lại trước khi khai.`;
  }
  const entry = tariff.byHs?.get(item.hsCode);
  const manual = knowledgeMatches.find((record) => record.hsCode === item.hsCode) || null;
  if (manual && item.hsReason && !item.hsReason.includes("Ví dụ thực tế đã khai")) {
    const example = formatExampleLine(manual);
    if (example) item.hsReason += example;
  }
  // Gợi ý mã biểu thuế và thuế thực tế theo file tri thức trước, sau đó mới đến biểu thuế 19k
  if (entry) {
    item.tariffScheduleCode =
      type === "export"
        ? (entry.exportTariffCode || "")
        : (entry.importTariffCode || "");
    item.tariffScheduleName =
      type === "export"
        ? (entry.exportTariffName || "XK")
        : (entry.importTariffName || "NK ưu đãi");
    item.tariffSchedules = entry.tariffSchedules || [];
  }
  if (manual?.tradeTaxCode) {
    item.tradeTaxCode = manual.tradeTaxCode;
  }
  item.exportTaxRate = manual?.taxRate !== undefined && manual?.taxRate !== null
    ? manual.taxRate
    : (entry ? (type === "export" ? entry.exportRate ?? 0 : entry.importRate ?? null) : null);
  item.vatTaxRate = manual?.vatRate !== undefined && manual?.vatRate !== null
    ? manual.vatRate
    : (entry?.vatRate ?? null);
  const warnings = result.draft.warnings.filter((message) => !message.includes("thiếu tỷ giá khai báo"));
  if (item.hsCode && entry && !(entry.tariffSchedules || []).length) {
    warnings.push(
      "Đã tìm thấy HS " + item.hsCode +
      " trong file Biểu thuế XNK nhưng chưa đọc được các biểu thuế áp dụng từ dòng này.",
    );
  }
  const candidateRows = [];
  const seenCandidates = new Set();
  const addCandidate = (candidate, extra = {}) => {
    if (!candidate?.hsCode || seenCandidates.has(candidate.hsCode)) return;
    seenCandidates.add(candidate.hsCode);
    const candidateEntry = tariff.byHs?.get(candidate.hsCode);
    const isKnowledge = candidate.source === "Kho HS nội bộ" || extra.source === "Kho HS nội bộ";
    const tariffScheduleCode =
      type === "export"
        ? (candidateEntry?.exportTariffCode || "")
        : (candidateEntry?.importTariffCode || "");
    const tariffScheduleName =
      type === "export"
        ? (candidateEntry?.exportTariffName || "XK")
        : (candidateEntry?.importTariffName || "NK ưu đãi");
    const tariffSchedules = candidateEntry?.tariffSchedules || [];
    const hasKnowledgeTax = isKnowledge && candidate.taxRate !== undefined && candidate.taxRate !== null;
    const rate = hasKnowledgeTax
      ? candidate.taxRate
      : (candidateEntry
          ? (type === "export" ? candidateEntry.exportRate ?? 0 : candidateEntry.importRate ?? null)
          : (type === "export" ? candidate.exportRate ?? 0 : candidate.importRate ?? null));
    const hasKnowledgeVat = isKnowledge && candidate.vatRate !== undefined && candidate.vatRate !== null;
    const vatRate = hasKnowledgeVat
      ? candidate.vatRate
      : (candidateEntry?.vatRate ?? candidate.vatRate ?? null);
    candidateRows.push({
      hsCode: candidate.hsCode,
      descriptionVi: (isKnowledge && candidate.descriptionVi)
        ? candidate.descriptionVi
        : (candidateEntry?.descriptionVi || candidate.descriptionVi || ""),
      descriptionEn: candidateEntry?.descriptionEn || candidate.descriptionEn || "",
      displayDescriptionVi: (isKnowledge && candidate.descriptionVi)
        ? candidate.descriptionVi
        : (candidateEntry?.displayDescriptionVi || candidate.displayDescriptionVi || candidateEntry?.descriptionVi || candidate.descriptionVi || ""),
      displayDescriptionEn: candidateEntry?.displayDescriptionEn || candidate.displayDescriptionEn || candidateEntry?.descriptionEn || candidate.descriptionEn || "",
      unit: candidateEntry?.unit || candidate.unit || "",
      tradeTaxCode: candidate.tradeTaxCode || extra.tradeTaxCode || "",
      tariffScheduleCode,
      tariffScheduleName,
      tariffSchedules,
      tariffScheduleSource: candidateEntry ? "tariff-file" : "",
      taxRate: rate,
      vatRate,
      vatRateRaw: candidate.vatRateRaw || candidateEntry?.vatRateRaw || "",
      vatRateOptions: candidateEntry?.vatRateOptions || candidate.vatRateOptions || [],
      score: candidate.score ?? null,
      prePrincipalScore: candidate.prePrincipalScore ?? null,
      principalFit: candidate.principalFit || "",
      principalAdjustment: candidate.principalAdjustment ?? null,
      principalReasons: candidate.principalReasons || [],
      principalProfile: candidate.principalProfile || null,
      retrievalOnly: Boolean(candidate.retrievalOnly),
      source: candidate.source || candidateEntry?.source || "",
      taxSource: isKnowledge && (hasKnowledgeTax || hasKnowledgeVat) ? "Kho HS nội bộ" : (candidateEntry ? "Biểu thuế 19k" : ""),
      selected: candidate.hsCode === item.hsCode,
      reason: candidate.hsCode === item.hsCode ? item.hsReason : candidate.matchReason || "",
      explanatoryNote:
        candidate.explanatoryNote ||
        candidateEntry?.explanatoryNote ||
        (candidate.hsCode ? tariff.byHs?.get(candidate.hsCode)?.explanatoryNote : null) ||
        null,
      ...extra,
    });
  };
  for (const km of knowledgeMatches) {
    const kmTariff = tariff.byHs?.get(km.hsCode);
    const exampleLine = formatExampleLine(km);
    const baseReason = `${km.matchReason || "Lịch sử tương tự"}; điểm xếp hạng ${Math.round((km.score || 0) * 100)}%. Hàng từng khai: ${km.description || km.model || km.code}`;
    const candidateReason = (km.hsCode === item.hsCode ? item.hsReason : baseReason) +
      (exampleLine && !(km.hsCode === item.hsCode ? item.hsReason : baseReason).includes("Ví dụ thực tế đã khai") ? exampleLine : "");
    addCandidate({
      hsCode: km.hsCode,
      descriptionVi: km.description || km.model || km.code || "Kho HS nội bộ",
      descriptionEn: kmTariff?.descriptionEn || "",
      unit: kmTariff?.unit || "",
      tradeTaxCode: km.tradeTaxCode || "",
      taxRate: km.taxRate !== undefined && km.taxRate !== null
        ? km.taxRate
        : (kmTariff ? (type === "export" ? kmTariff.exportRate ?? 0 : kmTariff.importRate ?? null) : null),
      vatRate: km.vatRate !== undefined && km.vatRate !== null
        ? km.vatRate
        : (kmTariff?.vatRate ?? null),
      vatRateRaw: kmTariff?.vatRateRaw || "",
      vatRateOptions: kmTariff?.vatRateOptions || [],
      source: "Kho HS nội bộ",
      score: km.score ?? null,
      strongMatch: Boolean(km.strongMatch),
      matchKind: km.matchKind || "",
      matchReason: baseReason + exampleLine,
    }, {
      source: "Kho HS nội bộ",
      selected: km.hsCode === item.hsCode,
      reason: candidateReason,
      tradeTaxCode: km.tradeTaxCode || "",
    });
  }
  if (manual) addCandidate({
    hsCode: manual.hsCode,
    descriptionVi: manual.description || manual.model || manual.code || "Kho HS nội bộ",
    tradeTaxCode: manual.tradeTaxCode || "",
    taxRate: manual.taxRate !== undefined && manual.taxRate !== null ? manual.taxRate : (entry ? (type === "export" ? entry.exportRate : entry.importRate) : null),
    vatRate: manual.vatRate !== undefined && manual.vatRate !== null ? manual.vatRate : entry?.vatRate,
    vatRateRaw: entry?.vatRateRaw,
    vatRateOptions: entry?.vatRateOptions,
    source: "Kho HS nội bộ",
    score: manual.score ?? null,
  }, { source: "Kho HS nội bộ", selected: true, reason: item.hsReason, tradeTaxCode: manual.tradeTaxCode || "" });
  for (const candidate of result.processing.candidates || [])
    if (candidate.itemIndex === 0) addCandidate(candidate);
  // Khi ChatGPT bác bỏ retrieval local nhưng chưa chốt được 8 số, dùng chính heading/
  // mã mà ChatGPT nêu để mở rộng bảng tham khảo từ biểu thuế local. Đây chỉ là bước
  // hiển thị ứng viên để người dùng so sánh; không tự chọn hoặc tự điền mã.
  const aiReasonText = String(item.hsReason || "");
  const aiExactCodes = new Set(aiReasonText.match(/\b\d{8}\b/g) || []);
  const aiSixDigitPrefixes = new Set();
  for (const match of aiReasonText.matchAll(/\b(\d{4})[.\s](\d{2})\b/g))
    aiSixDigitPrefixes.add(match[1] + match[2]);
  const aiHeadingPrefixes = new Set();
  for (const match of aiReasonText.matchAll(/\b(?:nhóm|group|heading)\s+(\d{4})\b/gi))
    aiHeadingPrefixes.add(match[1]);
  const aiExpandedEntries = (tariff.entries || []).filter((candidate) =>
    aiExactCodes.has(candidate.hsCode) ||
    [...aiSixDigitPrefixes].some((prefix) => candidate.hsCode?.startsWith(prefix)) ||
    [...aiHeadingPrefixes].some((prefix) => candidate.hsCode?.startsWith(prefix)),
  ).slice(0, 12);
  for (const candidate of aiExpandedEntries) {
    const matchedPrefix = [...aiSixDigitPrefixes, ...aiHeadingPrefixes]
      .find((prefix) => candidate.hsCode?.startsWith(prefix));
    const expansion = {
      source: "ChatGPT Project",
      projectSuggested: true,
      reason: aiExactCodes.has(candidate.hsCode)
        ? `ChatGPT đã nêu trực tiếp mã ${candidate.hsCode}; app đối chiếu và tìm thấy mã trong biểu thuế local.`
        : `ChatGPT xác định hướng phân loại ${matchedPrefix || candidate.hsCode.slice(0, 4)}; app mở rộng các mã cùng nhóm từ biểu thuế local để so sánh, chưa tự chọn mã.`,
    };
    const existing = candidateRows.find((row) => row.hsCode === candidate.hsCode);
    if (existing) Object.assign(existing, expansion);
    else addCandidate(candidate, expansion);
  }
  if (entry) addCandidate(entry, { selected: true, reason: item.hsReason });
  if (item.hsCode && !entry && !manual) {
    item.hsCode = "";
    item.exportTaxRate = null;
    item.vatTaxRate = null;
    warnings.push("Chưa xác nhận được mã AI trả về trong kho HS sửa tay hoặc biểu thuế cache. Hãy bổ sung vật liệu và công dụng rồi thử lại.");
  }

  // Luôn cho người dùng xem một vài mã rất gần về cấu trúc biểu thuế.
  // Ưu tiên cùng phân nhóm 6 số để tham khảo điều kiện tách ở cấp 8 số,
  // thay vì hiển thị hàng loạt kết quả lexical không liên quan.
  if (/^\d{8}$/.test(item.hsCode || "")) {
    const siblingPrefix = item.hsCode.slice(0, 6);
    const siblings = (tariff.entries || [])
      .filter((candidate) =>
        candidate.hsCode !== item.hsCode &&
        candidate.hsCode?.startsWith(siblingPrefix),
      )
      .slice(0, 4);
    for (const sibling of siblings) {
      addCandidate(sibling, {
        referenceAlternative: true,
        referenceKind: "same-6-digit",
        score: null,
        principalFit: "",
        reason: `Mã tham khảo cùng phân nhóm 6 số ${siblingPrefix}; dùng để đối chiếu điều kiện phân nhóm 8 số trước khi khai.`,
      });
    }
  }

  const sourceRank = (c) => c.projectSuggested ? 2 : (c.source === "Kho HS nội bộ" ? 1 : 0);
  candidateRows.sort((a, b) =>
    Number(b.selected) - Number(a.selected) ||
    sourceRank(b) - sourceRank(a) ||
    (b.score ?? -1) - (a.score ?? -1) ||
    a.hsCode.localeCompare(b.hsCode)
  );
  const principalAnalysis = analyzePrincipalFunction({
    description: name,
    primaryDescription: name,
    supplementalDescription: detail,
    model: options.model || "",
    code: options.code || "",
  });
  const displayMinScore = Number(process.env.HS_CANDIDATE_DISPLAY_MIN_SCORE || 0.35);
  const displayTarget = Math.max(
    5,
    Math.min(15, Number(process.env.HS_CANDIDATE_DISPLAY_TARGET || 10) || 10),
  );
  const strongHistoryAnchor = knowledgeMatches.find(
    (match) => match.strongMatch && Number(match.score || 0) >= 0.8,
  );
  const anchorHeading = strongHistoryAnchor?.hsCode?.slice(0, 4) || "";
  const selectedHeading = String(item.hsCode || "").slice(0, 4);
  const principalHeadings = new Set(
    (principalAnalysis?.headingHypotheses || [])
      .map((heading) => String(heading.heading || "").slice(0, 4))
      .filter((heading) => /^\d{4}$/.test(heading)),
  );

  const primaryVisible = candidateRows.filter((candidate) => {
    if (candidate.selected || candidate.projectSuggested || candidate.source === "Kho HS nội bộ" || candidate.referenceAlternative) return true;
    if (!Number.isFinite(candidate.score) || candidate.score < displayMinScore) return false;
    if (strongHistoryAnchor) {
      return (
        String(candidate.hsCode || "").startsWith(anchorHeading) ||
        ["strong", "supporting"].includes(candidate.principalFit)
      );
    }
    if (principalAnalysis?.domain) {
      return ["strong", "supporting"].includes(candidate.principalFit) || candidate.score >= 0.6;
    }
    return true;
  });

  // Không để threshold làm bảng chỉ còn 1-2 dòng. Mục tiêu là khoảng 10 mã
  // để người dùng so sánh, nhưng ưu tiên các mã cùng heading/principal heading
  // trước khi lấy các candidate retrieval yếu hơn.
  const visibleCandidates = [];
  const visibleHs = new Set();
  const addVisible = (candidate, extra = {}) => {
    if (!candidate || visibleHs.has(candidate.hsCode) || visibleCandidates.length >= displayTarget) return;
    visibleHs.add(candidate.hsCode);
    visibleCandidates.push({ ...candidate, ...extra });
  };
  primaryVisible.forEach((candidate) => addVisible(candidate));

  if (visibleCandidates.length < displayTarget) {
    candidateRows
      .filter((candidate) => {
        const heading = String(candidate.hsCode || "").slice(0, 4);
        return (
          (selectedHeading && heading === selectedHeading) ||
          (anchorHeading && heading === anchorHeading) ||
          principalHeadings.has(heading)
        );
      })
      .forEach((candidate) =>
        addVisible(candidate, {
          expandedReference: !primaryVisible.some((row) => row.hsCode === candidate.hsCode),
        }),
      );
  }

  if (visibleCandidates.length < displayTarget) {
    candidateRows.forEach((candidate) =>
      addVisible(candidate, {
        expandedReference: !primaryVisible.some((row) => row.hsCode === candidate.hsCode),
      }),
    );
  }
  const response = {
    description: name, detail, type, item, selectionSource, principalAnalysis,
    candidates: visibleCandidates,
    candidateStats: {
      totalRetrieved: candidateRows.length,
      displayed: visibleCandidates.length,
      displayTarget,
      displayMinScore,
      historyAnchorHs: strongHistoryAnchor?.hsCode || "",
      historyAnchorScore: strongHistoryAnchor?.score ?? null,
    },
    tariff: entry ? {
      hsCode: entry.hsCode, descriptionVi: entry.descriptionVi, descriptionEn: entry.descriptionEn,
      displayDescriptionVi: entry.displayDescriptionVi, displayDescriptionEn: entry.displayDescriptionEn,
      importRate: entry.importRate, exportRate: entry.exportRate, vatRate: entry.vatRate,
      vatRateRaw: entry.vatRateRaw, vatRateOptions: entry.vatRateOptions, source: entry.source,
      explanatoryNote: entry.explanatoryNote || null,
    } : null,
    warnings: [...new Set(warnings)],
    processing: {
      route: result.processing.route,
      status: result.processing.status || (result.processing.route === "local" ? "succeeded" : undefined),
      trace: result.processing.trace,
      fastPath: lookupMode === "hybrid" && strongHistoryFastPath ? "strong-history" : "",
      lookupMode,
      conversationId: options.conversationId || "",
      projectMissingFacts: projectDirectMeta?.missingFacts || [],
      projectSources: projectDirectMeta?.sources || [],
    },
  };
  if (!options.skipCache && response.candidates.length && response.processing.status === "succeeded") {
    const cache = await readSuggestionCache();
    cache.entries[cacheKey] = {
      createdAt: new Date().toISOString(),
      result: response,
    };
    const keys = Object.keys(cache.entries);
    if (keys.length > 300) {
      keys
        .sort((a, b) => String(cache.entries[a].createdAt || "").localeCompare(String(cache.entries[b].createdAt || "")))
        .slice(0, keys.length - 300)
        .forEach((key) => delete cache.entries[key]);
    }
    await writeSuggestionCache(cache);
  }
  return response;
}
