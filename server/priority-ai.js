import { z } from "zod";
import { setTimeout as sleep } from "node:timers/promises";
import { geminiKeys } from "./ai-config.js";
import { extractCompatibleAI } from "./compatible-ai.js";
import { tariffContextForDraft } from "./hs-tariff.js";

const hsPatchSchema = z.object({
  items: z.array(z.object({
    index: z.number().int().nonnegative(),
    hsCode: z.string(),
    hsReason: z.string(),
  })),
  warnings: z.array(z.string()).default([]),
});
const retrievalPlanSchema = z.object({
  items: z.array(z.object({
    index: z.number().int().nonnegative(),
    queries: z.array(z.string()).default([]),
    keywords: z.array(z.string()).default([]),
    synonyms: z.array(z.string()).default([]),
    chapterHints: z.array(z.string()).default([]),
  })),
});

const compact = (item, index) => ({
  index,
  code: item.code || "",
  description: item.description || "",
  model: item.model || "",
  origin: item.origin || "",
});

const jsonText = (value) => {
  const raw = String(value || "").trim();
  const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)```/i)?.[1]?.trim();
  const text = fenced || raw;
  const first = text.indexOf("{");
  const last = text.lastIndexOf("}");
  return JSON.parse(first >= 0 && last > first ? text.slice(first, last + 1) : text);
};

function geminiJsonSchema(schema) {
  const jsonSchema = z.toJSONSchema(schema);
  delete jsonSchema.$schema;
  const simplify = (node) => {
    if (!node || typeof node !== "object") return;
    delete node.maxItems;
    for (const value of Object.values(node)) simplify(value);
  };
  simplify(jsonSchema);
  return jsonSchema;
}

function merge(base, patch, type, transport, schema) {
  const result = structuredClone(base);
  result.type = type;
  result.transport = transport;
  result.mode = "ai";
  for (const entry of patch.items || []) {
    const index = Number(entry.index);
    if (!Number.isInteger(index) || !result.items[index]) continue;
    result.items[index].hsCode = String(entry.hsCode || "").replace(/\D/g, "").slice(0, 8);
    result.items[index].hsReason = String(entry.hsReason || "").trim();
    result.items[index].reviewed = false;
  }
  result.warnings.push(...(patch.warnings || []).map(String));
  return schema.parse(result);
}

const allowedHsText = (hsKnowledge, tariffCandidates) => {
  const manual = [...new Set((hsKnowledge || []).map((entry) => entry.hsCode).filter(Boolean))];
  const tariff = [...new Set((tariffCandidates || []).map((entry) => entry.hsCode).filter(Boolean))];
  return JSON.stringify({ manualPriorityHs: manual, tariffCandidateHs: tariff }, null, 2);
};

async function planTariffRetrieval(missing, base, type, transport, signal, options, keys) {
  const maxItems = Math.max(1, Number(process.env.AI_PRIORITY_RETRIEVAL_MAX_ITEMS || process.env.AI_COMPAT_RETRIEVAL_MAX_ITEMS || 24));
  if (!missing.length || process.env.AI_PRIORITY_RETRIEVAL === "off" || missing.length > maxItems) {
    if (missing.length > maxItems)
      await options.onAttempt?.({
        attempt: 1,
        status: "search-plan-skipped",
        provider: "gemini",
        itemCount: missing.length,
        totalItemCount: base.items.length,
        maxItems,
        at: new Date().toISOString(),
      });
    return null;
  }
  await options.onAttempt?.({
    attempt: 1,
    status: "search-planning",
    provider: "gemini",
    itemCount: missing.length,
    at: new Date().toISOString(),
  });
  const body = {
    systemInstruction: { parts: [{ text: "Bạn là bộ lập kế hoạch tìm mã HS Việt Nam trong file biểu thuế đã cache. Chỉ trả JSON thuần. Không kết luận mã HS ở bước này. Với mỗi dòng hàng, hãy tạo nhiều truy vấn tìm kiếm tiếng Việt và tiếng Anh, từ khóa cốt lõi, từ đồng nghĩa, vật liệu, công dụng, cấu tạo, ngành sử dụng, và gợi ý chương/nhóm HS nếu suy ra được. Tên hàng có thể viết tắt, sai ngôn ngữ hoặc thiếu chi tiết, nên hãy mở rộng truy vấn theo ý nghĩa hàng hóa." }] },
    contents: [{ role: "user", parts: [{ text: [
      `Hồ sơ ${type}; vận tải ${transport}.`,
      "Trả dạng {\"items\":[{\"index\":0,\"queries\":[],\"keywords\":[],\"synonyms\":[],\"chapterHints\":[]}]}.",
      "Không bỏ dòng nào. index là số 0-based.",
      "Dòng hàng cần lập kế hoạch tìm kiếm:\n" + JSON.stringify(missing, null, 2),
      "Ứng viên sơ bộ hiện có chỉ để tham khảo, có thể sai hoặc thiếu:\n" + JSON.stringify((options.tariffCandidates || []).slice(0, 80), null, 2),
      "Kho HS nội bộ liên quan nếu có:\n" + JSON.stringify((options.hsKnowledge || []).slice(0, 40), null, 2),
    ].join("\n\n") }] }],
    generationConfig: {
      responseMimeType: "application/json",
      responseJsonSchema: geminiJsonSchema(retrievalPlanSchema),
      temperature: 0,
      maxOutputTokens: 12000,
    },
  };
  await options.onAttempt?.({
    attempt: 1,
    status: "search-request-sent",
    provider: "gemini",
    itemCount: missing.length,
    at: new Date().toISOString(),
  });
  const data = await requestGeminiPriority(body, signal, options, keys);
  const content = data.candidates?.[0]?.content?.parts?.map((part) => part.text || "").join("") || "";
  const plan = retrievalPlanSchema.parse(jsonText(content));
  const hints = Object.fromEntries(
    plan.items
      .map((entry) => [Number(entry.index), entry])
      .filter(([index]) => Number.isInteger(index) && index >= 0),
  );
  const expanded = await tariffContextForDraft(base, 20, hints);
  await options.onAttempt?.({
    attempt: 1,
    status: "search-planned",
    provider: "gemini",
    candidateCount: expanded.length,
    tariffCandidates: expanded,
    at: new Date().toISOString(),
  });
  return expanded.length ? expanded : null;
}

function geminiError(response, data) {
  const reason = data?.error?.details?.find((entry) => entry?.reason)?.reason;
  const status = data?.error?.status;
  const code = /^[A-Z0-9_]+$/.test(reason || "")
    ? reason
    : /^[A-Z0-9_]+$/.test(status || "")
      ? status
      : "GEMINI_PRIORITY_ERROR";
  const retryAfter = response.headers?.get("retry-after");
  const retryAfterMs = retryAfter
    ? (/^\d+$/.test(retryAfter)
      ? Number(retryAfter) * 1000
      : Math.max(0, Date.parse(retryAfter) - Date.now()))
    : 0;
  return Object.assign(new Error("Gemini từ chối phân loại HS."), {
    status: response.status,
    code,
    retryAfterMs: Number.isFinite(retryAfterMs) ? retryAfterMs : 0,
  });
}

async function requestGeminiPriority(body, signal, options, keys) {
  const combined = signal
    ? AbortSignal.any([signal, AbortSignal.timeout(150000)])
    : AbortSignal.timeout(150000);
  let lastError;
  const fetcher = options.fetcher || fetch;
  for (let keyIndex = 0; keyIndex < keys.length; keyIndex++) {
    const key = keys[keyIndex];
    for (let attempt = 1; attempt <= 3; attempt++) {
      combined.throwIfAborted();
      await options.onAttempt?.({
        attempt,
        keyIndex: keyIndex + 1,
        keyCount: keys.length,
        status: "priority-gemini-request-sent",
        provider: "gemini",
        at: new Date().toISOString(),
      });
      try {
        const response = await fetcher(`https://generativelanguage.googleapis.com/v1beta/models/${process.env.GEMINI_MODEL || "gemini-3.6-flash"}:generateContent`, {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-goog-api-key": key },
          body: JSON.stringify(body),
          signal: combined,
        });
        let data;
        try { data = await response.json(); }
        catch {
          throw Object.assign(new Error("Gemini trả phản hồi không đọc được."), {
            status: response.status,
            code: "INVALID_RESPONSE",
          });
        }
        if (!response.ok) throw geminiError(response, data);
        return data;
      } catch (error) {
        lastError = error;
        const retryCurrentKey = [502, 503, 504].includes(error.status) && attempt < 3 && !combined.aborted;
        const canTryNextKey = [401, 403, 429, 502, 503, 504].includes(error.status) && keyIndex < keys.length - 1 && !combined.aborted;
        await options.onAttempt?.({
          attempt,
          keyIndex: keyIndex + 1,
          keyCount: keys.length,
          status: "priority-gemini-attempt-failed",
          provider: "gemini",
          httpStatus: Number(error.status) || null,
          code: String(error.code || error.name || "GEMINI_PRIORITY_ERROR"),
          retry: retryCurrentKey || canTryNextKey,
          nextKey: !retryCurrentKey && canTryNextKey,
          at: new Date().toISOString(),
        });
        if (retryCurrentKey) {
          await sleep(Math.max(2000 * 2 ** (attempt - 1), error.retryAfterMs || 0), undefined, { signal: combined });
          continue;
        }
        if (canTryNextKey) break;
        throw error;
      }
    }
  }
  throw lastError || Object.assign(new Error("Gemini chưa trả kết quả."), { code: "GEMINI_PRIORITY_ERROR" });
}

export async function extractPriorityAI(files, type, transport, signal, schema, options = {}) {
  const base = structuredClone(options.localDraft);
  const missing = base.items.map(compact).filter((item) => !/^\d{8}$/.test(base.items[item.index].hsCode || ""));
  if (!missing.length) return base;
  const keys = options.keys || geminiKeys();
  let geminiError;
  let currentDraft = base;
  if (keys.length) {
    try {
      await options.onAttempt?.({ status: "priority-gemini-started", provider: "gemini", at: new Date().toISOString() });
      let plannedTariffCandidates = options.tariffCandidates || [];
      try {
        plannedTariffCandidates =
          (await planTariffRetrieval(missing, base, type, transport, signal, { ...options, tariffCandidates: plannedTariffCandidates }, keys)) ||
          plannedTariffCandidates;
      } catch (error) {
        await options.onAttempt?.({
          attempt: 1,
          status: "search-plan-fallback",
          provider: "gemini",
          code: String(error.code || error.name || "RETRIEVAL_PLAN_FAILED"),
          at: new Date().toISOString(),
        });
      }
      const batchSize = Math.max(1, Number(process.env.AI_PRIORITY_BATCH_SIZE || process.env.AI_COMPAT_BATCH_SIZE || 20));
      const batches = [];
      for (let index = 0; index < missing.length; index += batchSize)
        batches.push(missing.slice(index, index + batchSize));
      for (let batchIndex = 0; batchIndex < batches.length; batchIndex++) {
        const batch = batches[batchIndex];
        const indexes = new Set(batch.map((item) => item.index));
        const tariffCandidates = plannedTariffCandidates.filter((entry) => indexes.has(entry.itemIndex)).slice(0, 120);
        await options.onAttempt?.({
          attempt: batchIndex + 1,
          status: "group-request-sent",
          provider: "gemini",
          group: batchIndex + 1,
          groups: batches.length,
          itemCount: batch.length,
          missingItemCount: missing.length,
          totalItemCount: base.items.length,
          at: new Date().toISOString(),
        });
        const body = {
          systemInstruction: { parts: [{ text: "Bạn hỗ trợ chọn mã HS Việt Nam từ nguồn đã cho. Chỉ trả JSON thuần. Tuyệt đối không tự tra web, không tự nghĩ mã ngoài danh sách. Ưu tiên cao nhất là kho HS nội bộ do người dùng từng sửa; ưu tiên thứ hai là ứng viên từ biểu thuế xlsx đã cache. Hãy so sánh ý nghĩa hàng hóa, không lấy điểm code làm kết luận. hsCode trả về bắt buộc phải nằm trong danh sách mã được phép của prompt; nếu không đủ ứng viên thì để hsCode rỗng và ghi rõ cần mở rộng tìm trong file biểu thuế." }] },
          contents: [{ role: "user", parts: [{ text: [
            `Hồ sơ ${type}; vận tải ${transport}. Nhóm ${batchIndex + 1}/${batches.length}.`,
            "Trả dạng {\"items\":[{\"index\":0,\"hsCode\":\"85412900\",\"hsReason\":\"...\"}],\"warnings\":[]}.",
            "Danh sách mã HS được phép trả về cho nhóm này:\n" + allowedHsText(options.hsKnowledge || [], tariffCandidates),
            "Kho HS nội bộ do người dùng sửa tay (ưu tiên 1):\n" + JSON.stringify((options.hsKnowledge || []).slice(0, 40), null, 2),
            "Ứng viên biểu thuế đã cache JSON cho nhóm này (ưu tiên 2):\n" + JSON.stringify(tariffCandidates, null, 2),
            "Dòng hàng cần phân loại trong nhóm:\n" + JSON.stringify(batch, null, 2),
          ].join("\n\n") }] }],
          generationConfig: {
            responseMimeType: "application/json",
            responseJsonSchema: geminiJsonSchema(hsPatchSchema),
            temperature: 0,
            maxOutputTokens: 12000,
          },
        };
        const data = await requestGeminiPriority(body, signal, options, keys);
        const content = data.candidates?.[0]?.content?.parts?.map((part) => part.text || "").join("") || "";
        const patch = hsPatchSchema.parse(jsonText(content));
        currentDraft = merge(currentDraft, patch, type, transport, schema);
        await options.onAttempt?.({
          attempt: batchIndex + 1,
          status: "group-succeeded",
          provider: "gemini",
          group: batchIndex + 1,
          groups: batches.length,
          itemCount: batch.length,
          missingItemCount: missing.length,
          totalItemCount: base.items.length,
          at: new Date().toISOString(),
        });
      }
      await options.onAttempt?.({ status: "priority-gemini-succeeded", provider: "gemini", at: new Date().toISOString() });
      if (currentDraft.items.every((item) => !item.description || /^\d{8}$/.test(item.hsCode || ""))) return currentDraft;
      await options.onAttempt?.({ status: "priority-gemini-incomplete", provider: "gemini", at: new Date().toISOString() });
      if (options.singleProductLookup) return currentDraft;
      return extractCompatibleAI(files, type, transport, signal, schema, {
        ...options,
        localDraft: currentDraft,
        tariffCandidates: plannedTariffCandidates,
      });
    } catch (error) {
      geminiError = error;
      await options.onAttempt?.({
        status: "priority-gemini-failed",
        provider: "gemini",
        httpStatus: Number(error.status) || null,
        code: String(error.code || error.name || "GEMINI_PRIORITY_ERROR"),
        at: new Date().toISOString(),
      });
    }
  }
  if (!process.env.AI_COMPAT_BASE_URL) throw geminiError || Object.assign(new Error("Chưa cấu hình Gemini cho ưu tiên HS."), { status: 503, code: "MISSING_GEMINI_API_KEY" });
  await options.onAttempt?.({ status: "priority-fallback-started", provider: "compatible", at: new Date().toISOString() });
  return extractCompatibleAI(files, type, transport, signal, schema, {
    ...options,
    localDraft: currentDraft,
    tariffCandidates: options.tariffCandidates,
  });
}
