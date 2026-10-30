const cleanUrl = (value) => String(value || "").replace(/\/+$/, "");

function authHeader() {
  const mode = String(process.env.AI_COMPAT_AUTH || "basic").toLowerCase();
  const key = process.env.AI_COMPAT_API_KEY || "";
  if (mode === "none" || !key) return {};
  if (mode === "bearer") return { Authorization: `Bearer ${key}` };
  const username = process.env.AI_COMPAT_USERNAME || "api";
  return { Authorization: `Basic ${Buffer.from(`${username}:${key}`).toString("base64")}` };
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

const normalizeSource = (value) => {
  if (value && typeof value === "object") {
    const label = String(value.label || value.title || value.name || value.url || "").trim().slice(0, 240);
    const candidateUrl = String(value.url || value.href || "").trim();
    const url = /^https?:\/\//i.test(candidateUrl) ? candidateUrl.slice(0, 1800) : "";
    return label || url ? { label: label || url, url } : null;
  }
  const sourceText = String(value || "").trim();
  if (!sourceText) return null;
  const markdown = sourceText.match(/^\[([^\]]+)\]\((https?:\/\/[^)]+)\)$/i);
  if (markdown) return { label: markdown[1].trim().slice(0, 240), url: markdown[2].trim().slice(0, 1800) };
  const urlMatch = sourceText.match(/https?:\/\/\S+/i);
  const url = urlMatch ? urlMatch[0].replace(/[),.;]+$/, "").slice(0, 1800) : "";
  const label = (url ? sourceText.replace(urlMatch[0], "").replace(/[|–—:-]+$/g, "").trim() : sourceText).slice(0, 240);
  return { label: label || url, url };
};

const normalizeConfidence = (value) => {
  const confidence = String(value || "").trim().toLowerCase();
  if (/^cao$/.test(confidence)) return "Cao";
  if (/khá/.test(confidence) && /cao/.test(confidence)) return "Khá cao";
  if (/thấp/.test(confidence)) return "Thấp";
  return "Trung bình";
};

const directPrompt = ({ inputRows, type }) => [
  "Hãy rà soát mã HS Việt Nam 8 chữ số cho các dòng hàng dưới đây.",
  "",
  "Yêu cầu về nguồn và cách làm:",
  "- Chỉ sử dụng tài liệu nội bộ có trong Project của chính cuộc trò chuyện này và lịch sử đã xác nhận trong cuộc trò chuyện.",
  "- Dữ liệu bên dưới được chuyển nguyên văn từ màn hình local vào ChatGPT. Yêu cầu này không đi qua Gemini, không có ứng viên do code local xếp hạng và không có kết luận tiền xử lý.",
  "- Mã HS hiện tại chỉ là dữ liệu để đối chiếu, không phải đáp án. Hãy đánh giá độc lập từ tên hàng, model, vật liệu, cấu tạo, công dụng và tài liệu Project.",
  "- Phải kiểm tra mã đề xuất thực sự tồn tại trong Biểu thuế XNK mới nhất của Project. Nếu thiếu căn cứ thì để proposedHs rỗng và nêu rõ thông tin còn thiếu.",
  "- Không tự dựng nguồn hoặc URL. Nguồn nội bộ không có URL công khai thì để url rỗng.",
  "- Không xác nhận thông quan.",
  "",
  `Loại hồ sơ: ${type === "export" ? "xuất khẩu" : "nhập khẩu"}.`,
  "Dữ liệu dòng hàng:",
  JSON.stringify(inputRows, null, 2),
  "",
  "Trả JSON thuần, không markdown, đúng cấu trúc sau:",
  '{"rows":[{"index":0,"proposedHs":"12345678","result":"GIỮ MÃ|ĐỔI MÃ|CHƯA CHỐT","confidence":"Cao|Khá cao|Trung bình|Thấp","reason":"...","sources":[{"label":"...","url":"https://..."}]}],"summary":"...","warnings":[]}',
  "Trả đủ mỗi index đúng một lần và không thêm nội dung ngoài JSON.",
].join("\n");

export async function reviewHsDirectWithChatgpt({
  items = [],
  type = "import",
  conversationId,
  conversationUrl,
  signal,
  onAttempt,
  fetcher = fetch,
} = {}) {
  const baseUrl = cleanUrl(process.env.AI_COMPAT_BASE_URL);
  if (!baseUrl)
    throw Object.assign(new Error("Chưa cấu hình gateway ChatGPT."), { status: 503, code: "MISSING_COMPAT_ENDPOINT" });
  if (!conversationId)
    throw Object.assign(new Error("Chưa cấu hình Conversation ID kiểm tra HS."), { status: 503, code: "MISSING_CONVERSATION" });

  const inputRows = items.map((item, index) => ({
    index,
    line: String(item.line || index + 1).trim().slice(0, 30),
    description: String(item.description || "").trim().slice(0, 4000),
    currentHs: String(item.currentHs || "").replace(/\D/g, "").slice(0, 8),
  }));
  const body = {
    model: process.env.AI_COMPAT_MODEL || "local-chat",
    conversation_id: conversationId,
    conversation_url:
      conversationUrl ||
      process.env.HS_REVIEW_CHATGPT_CONVERSATION_URL ||
      `https://chatgpt.com/g/g-p-6ab40922a6988191a09ad3eca7435450-app-ai/c/${conversationId}`,
    messages: [{ role: "user", content: directPrompt({ inputRows, type }) }],
    temperature: 0,
    thinking_mode: String(process.env.HS_AI_COMPAT_THINKING_MODE || "high").trim().toLowerCase() || "high",
  };

  await onAttempt?.({ status: "chatgpt-direct-request-sent", itemCount: inputRows.length, at: new Date().toISOString() });
  let response;
  try {
    const timeoutMs = Number(process.env.HS_REVIEW_TIMEOUT_MS || 600000);
    response = await fetcher(baseUrl + "/chat/completions", {
      method: "POST",
      headers: { "Content-Type": "application/json", ...authHeader() },
      body: JSON.stringify(body),
      signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(timeoutMs)]) : AbortSignal.timeout(timeoutMs),
    });
  } catch (error) {
    if (["AbortError", "TimeoutError"].includes(error?.name) || error?.code === 23)
      throw Object.assign(new Error("ChatGPT xử lý bảng HS quá lâu."), { status: 504, code: "AI_TIMEOUT" });
    throw error;
  }

  const data = await response.json().catch(() => null);
  if (!data)
    throw Object.assign(new Error("ChatGPT trả phản hồi không đọc được."), { status: response.status, code: "INVALID_RESPONSE" });
  if (!response.ok)
    throw Object.assign(new Error("ChatGPT từ chối yêu cầu đối chiếu HS."), {
      status: response.status,
      code: String(data.error?.code || data.error?.type || "CHATGPT_ERROR").replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 80),
    });

  const content = data.choices?.[0]?.message?.content || data.output_text || "";
  let parsed;
  try {
    parsed = jsonFromText(content);
  } catch {
    throw Object.assign(new Error("ChatGPT chưa trả JSON đúng cấu trúc."), { code: "INVALID_AI_OUTPUT" });
  }
  const returned = new Map(
    (Array.isArray(parsed?.rows) ? parsed.rows : [])
      .map((row) => [Number(row?.index), row])
      .filter(([index]) => Number.isInteger(index) && index >= 0 && index < inputRows.length),
  );
  const rows = inputRows.map((input, index) => {
    const row = returned.get(index) || {};
    const proposedRaw = String(row.proposedHs || row.hsCode || "").replace(/\D/g, "").slice(0, 8);
    const proposedHs = /^\d{8}$/.test(proposedRaw) ? proposedRaw : "";
    return {
      ...input,
      proposedHs,
      result: proposedHs
        ? input.currentHs && proposedHs === input.currentHs
          ? "GIỮ MÃ"
          : input.currentHs ? "ĐỔI MÃ" : "ĐỀ XUẤT"
        : "CHƯA CHỐT",
      confidence: normalizeConfidence(row.confidence),
      reason: String(row.reason || row.hsReason || "Chưa có nhận định từ ChatGPT.").trim().slice(0, 8000),
      sources: (Array.isArray(row.sources) ? row.sources : []).map(normalizeSource).filter(Boolean).slice(0, 10),
    };
  });
  await onAttempt?.({ status: "chatgpt-direct-succeeded", itemCount: rows.length, at: new Date().toISOString() });
  return {
    provider: "chatgpt-direct",
    direct: true,
    conversationId,
    rows,
    summary: String(parsed?.summary || "").trim().slice(0, 3000),
    warnings: Array.isArray(parsed?.warnings)
      ? parsed.warnings.filter(Boolean).map((value) => String(value).slice(0, 1000)).slice(0, 20)
      : [],
  };
}
