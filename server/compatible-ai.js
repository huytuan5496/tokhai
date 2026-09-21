import pdf from "pdf-parse/lib/pdf-parse.js";
import { readBook, sheetText } from "./documents.js";
import { geminiInstruction } from "./gemini.js";
import { emptyDraft } from "../shared/model.js";
import { tariffContextForDraft } from "./hs-tariff.js";

const cleanUrl = (value) => String(value || "").replace(/\/+$/, "");

function authHeader() {
  const mode = String(process.env.AI_COMPAT_AUTH || "basic").toLowerCase();
  const key = process.env.AI_COMPAT_API_KEY || "";
  if (mode === "none" || !key) return {};
  if (mode === "bearer") return { Authorization: `Bearer ${key}` };
  const username = process.env.AI_COMPAT_USERNAME || "api";
  return {
    Authorization: `Basic ${Buffer.from(`${username}:${key}`).toString("base64")}`,
  };
}

function jsonFromText(text) {
  const raw = String(text || "").trim();
  const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)```/i)?.[1]?.trim();
  if (fenced) return JSON.parse(fenced);
  const first = raw.indexOf("{");
  const last = raw.lastIndexOf("}");
  if (first >= 0 && last > first) return JSON.parse(raw.slice(first, last + 1));
  return JSON.parse(raw);
}

function normalizeFetchError(error, message) {
  if (["AbortError", "TimeoutError"].includes(error?.name) || error?.code === 23)
    return Object.assign(new Error(message), {
      status: 504,
      code: "AI_TIMEOUT",
    });
  return error;
}

const compactItem = (item, index) => ({
  index,
  code: item.code || "",
  description: item.description || "",
  model: item.model || "",
  hsCode: item.hsCode || "",
  hsReason: item.hsReason || "",
  origin: item.origin || "",
  quantity: item.quantity ?? null,
  unit: item.unit || "",
  unitPrice: item.unitPrice ?? null,
  amount: item.amount ?? null,
});

const compactHeader = (header = {}) => ({
  declarationCode: header.declarationCode || "",
  customsOffice: header.customsOffice || "",
  importerName: header.importerName || "",
  exporterName: header.exporterName || "",
  invoiceNo: header.invoiceNo || "",
  invoiceDate: header.invoiceDate || "",
  incoterm: header.incoterm || "",
  currency: header.currency || "",
  invoiceTotal: header.invoiceTotal ?? null,
});

const allowedHsText = (hsKnowledge, tariffCandidates) => {
  const manual = [...new Set((hsKnowledge || []).map((entry) => entry.hsCode).filter(Boolean))];
  const tariff = [...new Set((tariffCandidates || []).map((entry) => entry.hsCode).filter(Boolean))];
  return JSON.stringify({ manualPriorityHs: manual, tariffCandidateHs: tariff }, null, 2);
};

function mergeHsPatch(baseDraft, patch, type, transport, schema) {
  const draft = structuredClone(baseDraft || emptyDraft(type));
  draft.type = type;
  draft.transport = transport;
  draft.mode = "ai";
  const patchItems = Array.isArray(patch?.items) ? patch.items : [];
  for (const entry of patchItems) {
    const index = Number(entry.index);
    if (!Number.isInteger(index) || index < 0 || index >= draft.items.length) continue;
    const target = draft.items[index];
    if (typeof entry.hsCode === "string") target.hsCode = entry.hsCode.replace(/\D/g, "").slice(0, 8);
    if (typeof entry.hsReason === "string") target.hsReason = entry.hsReason.trim();
    for (const key of [
      "tradeTaxCode",
      "exportTaxRate",
      "exportTaxAmount",
      "taxableUnitPrice",
      "taxableAmount",
      "specialTaxCode",
      "specialTaxRate",
      "specialTaxAmount",
      "environmentTaxCode",
      "environmentTaxRate",
      "environmentTaxAmount",
      "vatTaxCode",
      "vatTaxRate",
      "vatTaxAmount",
    ]) {
      if (entry[key] !== undefined && entry[key] !== "") target[key] = entry[key];
    }
    target.reviewed = false;
  }
  if (Array.isArray(patch?.warnings)) {
    draft.warnings.push(...patch.warnings.filter(Boolean).map((value) => String(value)));
  }
  return schema.parse(draft);
}

async function extractCompatibleHsPatch(type, transport, signal, schema, options, fetcher, baseUrl) {
  const draft = structuredClone(options.localDraft);
  const missingItems = draft.items
    .map(compactItem)
    .filter((item) => !/^\d{8}$/.test(item.hsCode || ""));
  let tariffCandidates = options.tariffCandidates || [];
  const retrievalMaxItems = Math.max(1, Number(process.env.AI_COMPAT_RETRIEVAL_MAX_ITEMS || 24));
  if (
    missingItems.length &&
    process.env.AI_COMPAT_RETRIEVAL !== "off" &&
    missingItems.length <= retrievalMaxItems
  ) {
    try {
      await options.onAttempt?.({
        attempt: 1,
        status: "search-planning",
        itemCount: missingItems.length,
        at: new Date().toISOString(),
      });
      const plannerBody = {
        model: process.env.AI_COMPAT_MODEL || "local-chat",
        messages: [
          {
            role: "system",
            content:
              "Bạn là bộ lập kế hoạch tìm mã HS. Chỉ trả JSON thuần. Với mỗi dòng hàng, tạo nhiều truy vấn tìm kiếm bằng tiếng Việt và tiếng Anh, gồm từ khóa cốt lõi, từ đồng nghĩa, model, vật liệu, công dụng và chương HS nếu suy ra được. Không tự kết luận mã HS.",
          },
          {
            role: "user",
            content:
              "Hãy lập kế hoạch tìm kiếm cho các dòng hàng sau. Không bỏ dòng nào. Trả dạng {\"items\":[{\"index\":0,\"queries\":[],\"keywords\":[],\"synonyms\":[],\"chapterHints\":[]}]}\n\n" +
              JSON.stringify(missingItems.map(({ index, code, description, model, origin }) => ({ index, code, description, model, origin })), null, 2) +
              "\n\nỨng viên sơ bộ hiện có (chỉ để tham khảo):\n" +
              JSON.stringify(tariffCandidates.slice(0, 80), null, 2) +
              "\n\nKho HS nội bộ liên quan (ưu tiên cao nhất):\n" +
              JSON.stringify((options.hsKnowledge || []).slice(0, 40), null, 2),
          },
        ],
        temperature: 0,
        thinking_mode: process.env.AI_COMPAT_THINKING_MODE || "instant",
      };
      await options.onAttempt?.({
        attempt: 1,
        status: "search-request-sent",
        itemCount: missingItems.length,
        at: new Date().toISOString(),
      });
      let plannerResponse;
      try {
        plannerResponse = await fetcher(`${baseUrl}/chat/completions`, {
          method: "POST",
          headers: { "Content-Type": "application/json", ...authHeader() },
          body: JSON.stringify(plannerBody),
          signal: signal
            ? AbortSignal.any([signal, AbortSignal.timeout(120000)])
            : AbortSignal.timeout(120000),
        });
      } catch (error) {
        throw normalizeFetchError(error, "AI lập kế hoạch tìm kiếm quá lâu.");
      }
      if (!plannerResponse.ok) throw new Error("AI lập kế hoạch tìm kiếm không phản hồi thành công.");
      const plannerData = await plannerResponse.json();
      const plannerText = plannerData.choices?.[0]?.message?.content || plannerData.output_text || "";
      const plan = jsonFromText(plannerText);
      const hints = Object.fromEntries(
        (Array.isArray(plan.items) ? plan.items : [])
          .map((entry) => [Number(entry.index), entry])
          .filter(([index]) => Number.isInteger(index) && index >= 0),
      );
      const expanded = await tariffContextForDraft(draft, 20, hints);
      if (expanded.length) tariffCandidates = expanded;
      await options.onAttempt?.({
        attempt: 1,
        status: "search-planned",
        at: new Date().toISOString(),
        candidateCount: tariffCandidates.length,
      });
    } catch (error) {
      await options.onAttempt?.({
        attempt: 1,
        status: "search-plan-fallback",
        at: new Date().toISOString(),
        code: String(error.code || "RETRIEVAL_PLAN_FAILED"),
      });
    }
  } else if (missingItems.length > retrievalMaxItems) {
    await options.onAttempt?.({
      attempt: 1,
      status: "search-plan-skipped",
      itemCount: missingItems.length,
      totalItemCount: draft.items.length,
      maxItems: retrievalMaxItems,
      at: new Date().toISOString(),
    });
  }
  const batchSize = Math.max(1, Number(process.env.AI_COMPAT_BATCH_SIZE || 20));
  const batches = [];
  for (let index = 0; index < missingItems.length; index += batchSize)
    batches.push(missingItems.slice(index, index + batchSize));
  if (!batches.length) batches.push([]);
  let result = structuredClone(draft);
  result.mode = "ai";
  for (let batchIndex = 0; batchIndex < batches.length; batchIndex++) {
      const batch = batches[batchIndex];
    const indexes = new Set(batch.map((item) => item.index));
    const candidates = tariffCandidates.filter((entry) => indexes.has(entry.itemIndex));
    const body = {
      model: process.env.AI_COMPAT_MODEL || "local-chat",
      messages: [
        {
          role: "system",
          content:
            "Bạn hỗ trợ chọn mã HS Việt Nam 8 chữ số cho tờ khai hải quan từ nguồn đã cho. Chỉ trả JSON thuần, không markdown. Không xác nhận thông quan. Tuyệt đối không tự tra web và không tự nghĩ mã ngoài danh sách được phép. hsCode trả về bắt buộc thuộc kho HS nội bộ hoặc ứng viên biểu thuế xlsx/cache trong prompt; nếu thiếu ứng viên thì để hsCode rỗng và cảnh báo cần mở rộng tìm trong file biểu thuế.",
        },
        {
          role: "user",
          content: [
            `Hồ sơ ${type}; vận tải ${transport}. Đây là nhóm ${batchIndex + 1}/${batches.length}.`,
            "Nhiệm vụ: dựa trên draft local đã bóc và kho HS nội bộ nếu có, gợi ý mã HS cho từng dòng hàng thiếu HS. Không đọc lại raw chứng từ.",
            "Thứ tự ưu tiên: kho HS nội bộ nếu mặt hàng tương tự; sau đó ứng viên biểu thuế xlsx/cache. Không có ưu tiên tự do ngoài hai nguồn này.",
            "Trả JSON theo dạng: {\"items\":[{\"index\":0,\"hsCode\":\"85412900\",\"hsReason\":\"AI gợi ý vì...\"}],\"warnings\":[]}. index là số 0-based từ danh sách dưới đây. Phải trả đủ mọi index trong nhóm; hsCode chỉ được rỗng khi không có mã nào trong danh sách được phép đủ căn cứ.",
            "Danh sách mã HS được phép trả về cho nhóm này:\n" + allowedHsText(options.hsKnowledge || [], candidates),
            "Header tóm tắt:\n" + JSON.stringify(compactHeader(draft.header), null, 2),
            options.reasons?.length ? "Lý do cần AI:\n" + JSON.stringify(options.reasons, null, 2) : "",
            options.hsKnowledge?.length
              ? "Kho HS nội bộ liên quan, ưu tiên cao nhất:\n" + JSON.stringify(options.hsKnowledge.slice(0, 40), null, 2)
              : "",
            candidates.length
              ? "Ứng viên từ file biểu thuế đã cache JSON:\n" + JSON.stringify(candidates, null, 2)
              : "Không có ứng viên đủ mạnh từ biểu thuế trong context hiện tại; không được tự bịa mã, hãy để hsCode rỗng và cảnh báo cần mở rộng tìm trong file biểu thuế.",
            "Dòng hàng trong nhóm:\n" + JSON.stringify(batch, null, 2),
          ]
            .filter(Boolean)
            .join("\n\n"),
        },
      ],
      temperature: 0,
      thinking_mode: process.env.AI_COMPAT_THINKING_MODE || "instant",
    };
    await options.onAttempt?.({
      attempt: batchIndex + 1,
      status: "group-request-sent",
      group: batchIndex + 1,
      groups: batches.length,
      itemCount: batch.length,
      missingItemCount: missingItems.length,
      totalItemCount: draft.items.length,
      at: new Date().toISOString(),
    });
    const timeoutMs = Number(process.env.AI_COMPAT_TIMEOUT_MS || 240000);
    let response;
    try {
      response = await fetcher(`${baseUrl}/chat/completions`, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...authHeader() },
        body: JSON.stringify(body),
        signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(timeoutMs)]) : AbortSignal.timeout(timeoutMs),
      });
    } catch (error) {
      throw normalizeFetchError(error, `AI kiểm tra mã HS nhóm ${batchIndex + 1}/${batches.length} quá lâu.`);
    }
    let data;
    try {
      data = await response.json();
    } catch {
      throw Object.assign(new Error("Endpoint local trả phản hồi không đọc được."), {
        status: response.status,
        code: "INVALID_RESPONSE",
      });
    }
    if (!response.ok) {
      const code = String(data.error?.code || data.error?.type || "COMPAT_ERROR")
        .replace(/[^a-zA-Z0-9_-]/g, "")
        .slice(0, 80);
      await options.onAttempt?.({ attempt: batchIndex + 1, status: "failed", group: batchIndex + 1, groups: batches.length, httpStatus: response.status || null, code, retry: false });
      throw Object.assign(new Error("Endpoint local từ chối yêu cầu."), { status: response.status, code });
    }
    const content = data.choices?.[0]?.message?.content || data.output_text || "";
    let patch;
    try {
      patch = jsonFromText(content);
    } catch {
      await options.onAttempt?.({ attempt: batchIndex + 1, status: "failed", group: batchIndex + 1, groups: batches.length, httpStatus: null, code: "INVALID_AI_OUTPUT", retry: false });
      throw Object.assign(new Error("Endpoint local chưa trả JSON patch mã HS."), { code: "INVALID_AI_OUTPUT" });
    }
    result = mergeHsPatch(result, patch, type, transport, schema);
    await options.onAttempt?.({
      attempt: batchIndex + 1,
      status: "group-succeeded",
      group: batchIndex + 1,
      groups: batches.length,
      itemCount: batch.length,
      missingItemCount: missingItems.length,
      totalItemCount: draft.items.length,
      at: new Date().toISOString(),
    });
  }
  result.items.forEach((item) => { item.reviewed = false; });
  return result;
}

async function filesAsText(files) {
  let chars = 0;
  const chunks = [];
  for (const file of files) {
    if (["ignore", "reference"].includes(file.role) || /tokhai/i.test(file.name))
      throw new Error("Không gửi tờ khai tham chiếu hoặc tệp bỏ qua đến AI.");
    chunks.push(`Tệp: ${file.name}. Vai trò: ${file.role}.`);
    if (/\.xlsx?$/i.test(file.name)) {
      const book = readBook(file.buffer);
      if (book.Sheets.TKX || book.Sheets.TKN)
        throw new Error("Không gửi workbook tờ khai đến AI.");
      if (!file.sheets?.length) throw new Error("Chưa chọn sheet đầu vào.");
      chunks.push(sheetText(book, file.sheets));
    } else if (/\.pdf$/i.test(file.name)) {
      const text = (await pdf(file.buffer)).text;
      chunks.push(text || "PDF không có lớp chữ đọc được.");
    } else {
      chunks.push("Tệp ảnh không được gửi qua endpoint chat text; dùng Gemini hoặc nhập tay dữ liệu ảnh.");
    }
    chars = chunks.join("\n\n").length;
    if (chars > 180000)
      throw Object.assign(new Error("Quá nhiều nội dung để gửi endpoint local. Chọn ít chứng từ hơn."), {
        code: "INPUT_TOO_LARGE",
        status: 400,
      });
  }
  return chunks.join("\n\n");
}

export async function extractCompatibleAI(files, type, transport, signal, schema, options = {}) {
  const baseUrl = cleanUrl(process.env.AI_COMPAT_BASE_URL);
  if (!baseUrl)
    throw Object.assign(new Error("Chưa cấu hình AI_COMPAT_BASE_URL trong .env."), {
      status: 503,
      code: "MISSING_COMPAT_ENDPOINT",
    });
  const fetcher = options.fetcher || fetch;
  await options.onAttempt?.({ attempt: 1, status: "started", at: new Date().toISOString() });
  if (options.localDraft?.items?.length)
    return extractCompatibleHsPatch(type, transport, signal, schema, options, fetcher, baseUrl);
  const userText = [
    `Hồ sơ ${type}; vận tải ${transport}.`,
    "Trả duy nhất JSON đúng schema tờ khai. Không bọc markdown nếu có thể.",
    options.hsKnowledge?.length
      ? "Kho HS nội bộ liên quan:\n" + JSON.stringify(options.hsKnowledge.slice(0, 20), null, 2)
      : "",
    await filesAsText(files),
  ]
    .filter(Boolean)
    .join("\n\n");
  const body = {
    model: process.env.AI_COMPAT_MODEL || "local-chat",
    messages: [
      { role: "system", content: geminiInstruction },
      { role: "user", content: userText },
    ],
    temperature: 0,
    thinking_mode: process.env.AI_COMPAT_THINKING_MODE || "instant",
  };
  let response;
  try {
    response = await fetcher(`${baseUrl}/chat/completions`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...authHeader() },
      body: JSON.stringify(body),
      signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(180000)]) : AbortSignal.timeout(180000),
    });
  } catch (error) {
    throw normalizeFetchError(error, "Endpoint local xử lý quá lâu.");
  }
  let data;
  try {
    data = await response.json();
  } catch {
    throw Object.assign(new Error("Endpoint local trả phản hồi không đọc được."), {
      status: response.status,
      code: "INVALID_RESPONSE",
    });
  }
  if (!response.ok) {
    const code = String(data.error?.code || data.error?.type || "COMPAT_ERROR")
      .replace(/[^a-zA-Z0-9_-]/g, "")
      .slice(0, 80);
    await options.onAttempt?.({ attempt: 1, status: "failed", httpStatus: response.status || null, code, retry: false });
    throw Object.assign(new Error("Endpoint local từ chối yêu cầu."), {
      status: response.status,
      code,
    });
  }
  const content = data.choices?.[0]?.message?.content || data.output_text || "";
  let result;
  try {
    result = schema.parse(jsonFromText(content));
  } catch {
    await options.onAttempt?.({ attempt: 1, status: "failed", httpStatus: null, code: "INVALID_AI_OUTPUT", retry: false });
    throw Object.assign(new Error("Endpoint local chưa trả JSON đúng cấu trúc tờ khai."), {
      code: "INVALID_AI_OUTPUT",
    });
  }
  result.type = type;
  result.transport = transport;
  result.mode = "ai";
  result.items.forEach((item) => {
    item.reviewed = false;
  });
  await options.onAttempt?.({ attempt: 1, status: "succeeded", at: new Date().toISOString() });
  return result;
}
