import { z } from "zod";
import { geminiKeys } from "./ai-config.js";
import { extractCompatibleAI } from "./compatible-ai.js";
import { analyzePrincipalFunction, tariffContextForDraft } from "./hs-tariff.js";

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
    principalFunctions: z.array(z.string()).default([]),
    competingHeadings: z.array(z.string()).default([]),
    missingFacts: z.array(z.string()).default([]),
  })),
});

const compact = (item, index) => ({
  index,
  code: item.code || "",
  description: item.primaryDescription || item.description || "",
  supplementalDescription: item.supplementalDescription || "",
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
    systemInstruction: { parts: [{ text: "Bạn là bộ lập kế hoạch retrieval mã HS Việt Nam trong file biểu thuế đã cache. Chỉ trả JSON thuần và KHÔNG kết luận mã HS ở bước này. Trước khi tạo truy vấn, hãy phân tích chức năng chính có thể có của hàng, tách hình dạng/tên thương mại khỏi chức năng thực tế, và nêu các nhóm HS cạnh tranh nếu hàng đa chức năng hoặc thông tin còn thiếu. Không được neo vào từ như 'tủ', 'cabinet', 'storage' nếu hàng có thể là máy công nghiệp chuyên dụng. Với mỗi dòng, tạo truy vấn tiếng Việt/Anh, từ khóa, từ đồng nghĩa, principalFunctions, competingHeadings và missingFacts. Nếu thấy nhiều hướng hợp lý, phải giữ ít nhất 2 hướng cạnh tranh để retrieval mở rộng thay vì chọn sớm một hướng." }] },
    contents: [{ role: "user", parts: [{ text: [
      `Hồ sơ ${type}; vận tải ${transport}.`,
      "Trả dạng {\"items\":[{\"index\":0,\"queries\":[],\"keywords\":[],\"synonyms\":[],\"chapterHints\":[],\"principalFunctions\":[],\"competingHeadings\":[],\"missingFacts\":[]}]}.",
      "Không bỏ dòng nào. index là số 0-based.",
      "description là tên hàng chính; supplementalDescription chỉ là thuộc tính bổ sung. Không để thuộc tính phụ như màu sắc, bánh xe, khung, tay cầm làm thay đổi bản chất hàng nếu không có điều kiện phân nhóm tương ứng.",
      "Dòng hàng cần lập kế hoạch tìm kiếm:\n" + JSON.stringify(missing, null, 2),
      "Phân tích chức năng sơ bộ từ dữ liệu người dùng (đây là bằng chứng deterministic; planner không được tự thêm chức năng chưa có vào đây):\n" +
        JSON.stringify(
          missing.map((row) => ({
            index: row.index,
            principal: analyzePrincipalFunction(base.items[row.index]),
          })),
          null,
          2,
        ),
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

const boundedMs = (value, fallback, min, max) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? Math.min(max, Math.max(min, parsed)) : fallback;
};

async function requestGeminiPriority(body, signal, options, keys) {
  // HS cần phản hồi nhanh: mỗi key có deadline riêng và key lỗi bị bỏ qua
  // cho các request Gemini còn lại trong cùng một lượt xử lý.
  const keyTimeoutMs = boundedMs(
    process.env.AI_PRIORITY_GEMINI_KEY_TIMEOUT_MS,
    18000,
    5000,
    60000,
  );
  const totalTimeoutMs = boundedMs(
    process.env.AI_PRIORITY_GEMINI_TOTAL_TIMEOUT_MS,
    55000,
    keyTimeoutMs,
    120000,
  );
  const combined = signal
    ? AbortSignal.any([signal, AbortSignal.timeout(totalTimeoutMs)])
    : AbortSignal.timeout(totalTimeoutMs);
  const badKeys = options.geminiBadKeys instanceof Set
    ? options.geminiBadKeys
    : new Set();
  const fetcher = options.fetcher || fetch;
  let lastError;

  for (let keyIndex = 0; keyIndex < keys.length; keyIndex++) {
    if (badKeys.has(keyIndex)) continue;
    const key = keys[keyIndex];
    combined.throwIfAborted();

    await options.onAttempt?.({
      attempt: 1,
      keyIndex: keyIndex + 1,
      keyCount: keys.length,
      status: "priority-gemini-request-sent",
      provider: "gemini",
      keyTimeoutMs,
      at: new Date().toISOString(),
    });

    try {
      const requestSignal = AbortSignal.any([
        combined,
        AbortSignal.timeout(keyTimeoutMs),
      ]);
      const response = await fetcher(`https://generativelanguage.googleapis.com/v1beta/models/${process.env.GEMINI_MODEL || "gemini-3.6-flash"}:generateContent`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": key },
        body: JSON.stringify(body),
        signal: requestSignal,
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
    } catch (rawError) {
      if (signal?.aborted) throw rawError;

      const timedOut =
        rawError?.name === "TimeoutError" ||
        rawError?.code === 23;
      const error = timedOut
        ? Object.assign(new Error("Gemini key phản hồi quá thời gian."), {
            status: 504,
            code: "GEMINI_KEY_TIMEOUT",
          })
        : rawError;
      lastError = error;

      const rotateKey =
        timedOut ||
        [401, 403, 429, 502, 503, 504].includes(Number(error.status));
      if (rotateKey) badKeys.add(keyIndex);

      const canTryNextKey =
        rotateKey &&
        keys.some((_, index) => index > keyIndex && !badKeys.has(index)) &&
        !combined.aborted;

      await options.onAttempt?.({
        attempt: 1,
        keyIndex: keyIndex + 1,
        keyCount: keys.length,
        status: "priority-gemini-attempt-failed",
        provider: "gemini",
        httpStatus: Number(error.status) || null,
        code: String(error.code || error.name || "GEMINI_PRIORITY_ERROR"),
        retry: canTryNextKey,
        nextKey: canTryNextKey,
        skippedForRun: rotateKey,
        at: new Date().toISOString(),
      });

      // Không sleep theo Retry-After trong luồng HS. 429/5xx/timeout chuyển
      // ngay sang key kế tiếp; nếu hết key thì fallback GPT/local.
      if (canTryNextKey) continue;
      throw error;
    }
  }

  throw lastError || Object.assign(
    new Error("Không còn Gemini key khả dụng trong lượt này."),
    { status: 503, code: "NO_GEMINI_KEY_AVAILABLE" },
  );
}

export async function extractPriorityAI(files, type, transport, signal, schema, options = {}) {
  const base = structuredClone(options.localDraft);
  const missing = base.items.map(compact).filter((item) => !/^\d{8}$/.test(base.items[item.index].hsCode || ""));
  if (!missing.length) return base;
  const keys = options.keys || geminiKeys();
  const geminiRequestOptions = {
    ...options,
    // Key lỗi ở bước lập kế hoạch sẽ không bị thử lại ở bước chọn HS.
    geminiBadKeys: new Set(),
  };
  let geminiError;
  let currentDraft = base;
  if (keys.length) {
    try {
      await options.onAttempt?.({ status: "priority-gemini-started", provider: "gemini", at: new Date().toISOString() });
      let plannedTariffCandidates = options.tariffCandidates || [];
      const strongKnowledgeSeed = (options.hsKnowledge || []).some(
        (entry) => entry.strongMatch && Number(entry.score || 0) >= 0.8,
      );
      const strongTariffSeed = plannedTariffCandidates.some(
        (entry) =>
          entry.principalFit === "strong" &&
          !entry.retrievalOnly &&
          Number(entry.score || 0) >= 0.65,
      );
      const skipRetrievalPlanner =
        options.singleProductLookup &&
        (strongKnowledgeSeed || strongTariffSeed);

      if (skipRetrievalPlanner) {
        await options.onAttempt?.({
          attempt: 1,
          status: "search-plan-skipped-strong-seed",
          provider: "gemini",
          reason: strongKnowledgeSeed ? "strong-history" : "strong-tariff",
          candidateCount: plannedTariffCandidates.length,
          at: new Date().toISOString(),
        });
      } else {
        try {
          plannedTariffCandidates =
            (await planTariffRetrieval(missing, base, type, transport, signal, { ...geminiRequestOptions, tariffCandidates: plannedTariffCandidates }, keys)) ||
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
          systemInstruction: { parts: [{ text: "Bạn hỗ trợ chọn mã HS Việt Nam từ nguồn đã cho. Chỉ trả JSON thuần. Tuyệt đối không tự tra web, không tự nghĩ mã ngoài danh sách. Kho HS nội bộ chỉ được xem là ưu tiên khi thật sự cùng mặt hàng/model/công dụng; không chọn chỉ vì vài từ chung, mã nội bộ ngắn, điện áp hoặc con số giống nhau. Ứng viên biểu thuế là danh sách tìm kiếm, không phải kết luận. Hãy so sánh bản chất hàng hóa, chức năng chính, cấu tạo/vật liệu và điều kiện phân nhóm. Nếu không có ứng viên nào đủ phù hợp thì để hsCode rỗng và nêu rõ thông tin còn thiếu; tuyệt đối không chọn mã gần nhất chỉ để có kết quả. hsCode trả về bắt buộc phải nằm trong danh sách mã được phép của prompt." }] },
          contents: [{ role: "user", parts: [{ text: [
            `Hồ sơ ${type}; vận tải ${transport}. Nhóm ${batchIndex + 1}/${batches.length}.`,
            "Trả dạng {\"items\":[{\"index\":0,\"hsCode\":\"85412900\",\"hsReason\":\"...\"}],\"warnings\":[]}.",
            "Danh sách mã HS được phép trả về cho nhóm này:\n" + allowedHsText(options.hsKnowledge || [], tariffCandidates),
            "Kho HS nội bộ do người dùng sửa tay (ưu tiên 1):\n" + JSON.stringify((options.hsKnowledge || []).slice(0, 40), null, 2),
            "Ứng viên biểu thuế đã cache JSON cho nhóm này. score chỉ là điểm xếp hạng retrieval, không phải xác suất đúng. retrievalOnly=true nghĩa là ứng viên được mở rộng để AI so sánh và không được chọn chỉ vì score cao; phải có lập luận chức năng chính phù hợp:\n" + JSON.stringify(tariffCandidates, null, 2),
            "Phân tích chức năng chính từ dữ liệu người dùng cho nhóm này:\n" +
              JSON.stringify(
                batch.map((row) => ({
                  index: row.index,
                  principal: analyzePrincipalFunction(base.items[row.index]),
                })),
                null,
                2,
              ),
            "Dòng hàng cần phân loại trong nhóm:\n" + JSON.stringify(batch, null, 2),
          ].join("\n\n") }] }],
          generationConfig: {
            responseMimeType: "application/json",
            responseJsonSchema: geminiJsonSchema(hsPatchSchema),
            temperature: 0,
            maxOutputTokens: 12000,
          },
        };
        const data = await requestGeminiPriority(body, signal, geminiRequestOptions, keys);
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
