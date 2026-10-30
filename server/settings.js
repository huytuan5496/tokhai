import fs from "node:fs/promises";
import path from "node:path";

const EDITABLE_KEYS = [
  "ASK_CHATGPT_CONVERSATION_ID",
  "HS_REVIEW_CHATGPT_CONVERSATION_ID",
  "ASK_AI_PROVIDER",
  "HS_AI_PROVIDER",
  "HS_CHATGPT_CONVERSATIONS",
  "HS_CHATGPT_DEFAULT_CONVERSATION_ID",
  "GEMINI_API_KEYS",
  "GEMINI_API_KEY",
  "GEMINI_MODEL",
  "AI_COMPAT_BASE_URL",
  "AI_COMPAT_AUTH",
  "AI_COMPAT_USERNAME",
  "AI_COMPAT_API_KEY",
  "AI_COMPAT_MODEL",
  "AI_COMPAT_THINKING_MODE",
  "OPENAI_API_KEY",
  "OPENAI_MODEL",
];

const DEFAULTS = {
  ASK_CHATGPT_CONVERSATION_ID: "6ab1f284-555c-83ec-9195-f119b7a17209",
  HS_REVIEW_CHATGPT_CONVERSATION_ID: "6acc58a2-a93c-83ec-95f8-a8c19d9044e4",
  ASK_AI_PROVIDER: "compatible-first",
  HS_AI_PROVIDER: "priority",
  HS_CHATGPT_CONVERSATIONS: JSON.stringify([
    {
      label: "Kiểm tra chứng từ · Project có tài liệu",
      id: "6ae450c7-e150-83ec-9f1d-7999acfe986d",
      url: "https://chatgpt.com/g/g-p-6a9e1ea63dfc81919aaa98cabbd16f0a-kiem-tra-chung-tu/c/6ae450c7-e150-83ec-9f1d-7999acfe986d",
    },
  ]),
  HS_CHATGPT_DEFAULT_CONVERSATION_ID: "6ae450c7-e150-83ec-9f1d-7999acfe986d",
  GEMINI_API_KEYS: "",
  GEMINI_API_KEY: "",
  GEMINI_MODEL: "gemini-3.6-flash",
  AI_COMPAT_BASE_URL: "http://localhost:3000/v1",
  AI_COMPAT_AUTH: "basic",
  AI_COMPAT_USERNAME: "api",
  AI_COMPAT_API_KEY: "",
  AI_COMPAT_MODEL: "local-chat",
  AI_COMPAT_THINKING_MODE: "instant",
  OPENAI_API_KEY: "",
  OPENAI_MODEL: "gpt-4.1-mini",
};

let settingsFile = "";
let current = { ...DEFAULTS };

const clean = (value) => String(value ?? "").trim();

const normalizeConversationId = (value) => {
  const text = clean(value);
  if (!text) return "";
  // conversation AI trả phí IDs are usually UUID-like, but some shared/project
  // conversations use an opaque WEB:<uuid> form. Preserve that prefix.
  const urlMatch = text.match(/\/c\/((?:WEB:)?[0-9a-f-]{16,})/i);
  const candidate = urlMatch?.[1] || text;
  return /^(?:WEB:)?[0-9a-f-]{16,}$/i.test(candidate) ? candidate : "";
};

const normalizeConversationUrl = (value, conversationId) => {
  const text = clean(value).slice(0, 700);
  if (!text) return "";
  try {
    const url = new URL(text);
    if (url.protocol !== "https:" || url.hostname !== "chatgpt.com") return "";
    if (normalizeConversationId(url.href) !== conversationId) return "";
    return url.href;
  } catch {
    return "";
  }
};

const parseConversationList = (value) => {
  let rows = value;
  if (typeof rows === "string") {
    try { rows = JSON.parse(rows || "[]"); }
    catch { rows = []; }
  }
  if (!Array.isArray(rows)) return [];
  const result = [];
  const seen = new Set();
  for (const raw of rows) {
    const label = clean(raw?.label).slice(0, 120);
    const source = clean(raw?.id || raw?.conversationId || raw?.url).slice(0, 700);
    if (!label && !source) continue;
    const id = normalizeConversationId(source);
    if (!label || !id)
      throw Object.assign(
        new Error("Mỗi conversation AI trả phí cho Tra HS phải có đủ tên mô tả và Conversation ID/URL hợp lệ."),
        { status: 400 },
      );
    if (seen.has(id))
      throw Object.assign(new Error("Danh sách conversation AI trả phí cho Tra HS đang bị trùng ID."), { status: 400 });
    seen.add(id);
    const url = normalizeConversationUrl(raw?.url || source, id);
    result.push({ label, id, ...(url ? { url } : {}) });
  }
  return result.slice(0, 20);
};

export function hsConversationOptions() {
  try { return parseConversationList(current.HS_CHATGPT_CONVERSATIONS || "[]"); }
  catch { return []; }
}

export function getHsReviewConversationId() {
  const configured = normalizeConversationId(current.HS_REVIEW_CHATGPT_CONVERSATION_ID || process.env.HS_REVIEW_CHATGPT_CONVERSATION_ID || "");
  return configured || "6acc58a2-a93c-83ec-95f8-a8c19d9044e4";
}

export function hsDefaultConversationId() {
  const list = hsConversationOptions();
  const configured = normalizeConversationId(current.HS_CHATGPT_DEFAULT_CONVERSATION_ID || "");
  return list.some((row) => row.id === configured)
    ? configured
    : (list[0]?.id || "");
}

export function resolveHsConversationId(value) {
  const list = hsConversationOptions();
  if (!list.length) return "";
  const requested = normalizeConversationId(value);
  if (!requested) return hsDefaultConversationId();
  if (!list.some((row) => row.id === requested))
    throw Object.assign(new Error("Conversation Tra HS đã chọn không còn trong danh sách cấu hình."), { status: 400 });
  return requested;
}

export function resolveHsConversationUrl(value) {
  const id = resolveHsConversationId(value);
  return hsConversationOptions().find((row) => row.id === id)?.url || "";
}

export async function initRuntimeSettings(root) {
  settingsFile = path.join(root, "data", "app-settings.json");
  let saved = {};
  try {
    saved = JSON.parse(await fs.readFile(settingsFile, "utf8"));
  } catch {}
  current = { ...DEFAULTS };
  for (const key of EDITABLE_KEYS) {
    const savedValue = saved?.[key];
    if (savedValue !== undefined && savedValue !== null) current[key] = String(savedValue);
    else if (process.env[key] !== undefined) current[key] = String(process.env[key]);
  }
  applyRuntimeSettings(current);
  return getRuntimeSettings();
}

export function applyRuntimeSettings(values = {}) {
  for (const key of EDITABLE_KEYS) {
    if (!(key in values)) continue;
    const value = String(values[key] ?? "");
    current[key] = value;
    if (value) process.env[key] = value;
    else delete process.env[key];
  }
}

export function getRuntimeSettings() {
  return {
    ...Object.fromEntries(EDITABLE_KEYS.map((key) => [key, current[key] ?? ""])),
    hsChatgptConversations: hsConversationOptions(),
    hsChatgptDefaultConversationId: hsDefaultConversationId(),
  };
}

export async function saveRuntimeSettings(values = {}) {
  const next = { ...current };
  for (const key of EDITABLE_KEYS) {
    if (key in values) next[key] = String(values[key] ?? "");
  }

  const askProvider = clean(next.ASK_AI_PROVIDER);
  if (!["compatible-first", "compatible", "gemini", "openai"].includes(askProvider))
    throw Object.assign(new Error("Nhà cung cấp Hỏi đáp không hợp lệ."), { status: 400 });

  const hsProvider = clean(next.HS_AI_PROVIDER);
  if (!["priority", "compatible-first", "gemini", "compatible", "openai"].includes(hsProvider))
    throw Object.assign(new Error("Nhà cung cấp Tra HS không hợp lệ."), { status: 400 });

  const conversationInput =
    values.hsChatgptConversations !== undefined
      ? values.hsChatgptConversations
      : next.HS_CHATGPT_CONVERSATIONS;
  const hsConversations = parseConversationList(conversationInput);
  next.HS_CHATGPT_CONVERSATIONS = JSON.stringify(hsConversations);
  const requestedDefault = normalizeConversationId(
    values.hsChatgptDefaultConversationId !== undefined
      ? values.hsChatgptDefaultConversationId
      : next.HS_CHATGPT_DEFAULT_CONVERSATION_ID,
  );
  next.HS_CHATGPT_DEFAULT_CONVERSATION_ID =
    hsConversations.some((row) => row.id === requestedDefault)
      ? requestedDefault
      : (hsConversations[0]?.id || "");

  const auth = clean(next.AI_COMPAT_AUTH).toLowerCase();
  if (!["basic", "bearer"].includes(auth))
    throw Object.assign(new Error("Kiểu xác thực gateway phải là basic hoặc bearer."), { status: 400 });

  next.AI_COMPAT_AUTH = auth;

  const conversationRaw = clean(next.ASK_CHATGPT_CONVERSATION_ID);
  const normalizedAskConversation = normalizeConversationId(conversationRaw);
  if (conversationRaw && !normalizedAskConversation)
    throw Object.assign(new Error("Conversation ID/URL Hỏi đáp AI trả phí không hợp lệ."), { status: 400 });
  next.ASK_CHATGPT_CONVERSATION_ID = normalizedAskConversation;

  const hsReviewRaw = clean(next.HS_REVIEW_CHATGPT_CONVERSATION_ID);
  const normalizedHsReview = normalizeConversationId(hsReviewRaw);
  if (hsReviewRaw && !normalizedHsReview)
    throw Object.assign(new Error("Conversation ID/URL Đối chiếu HS không hợp lệ."), { status: 400 });
  next.HS_REVIEW_CHATGPT_CONVERSATION_ID = normalizedHsReview;

  await fs.mkdir(path.dirname(settingsFile), { recursive: true });
  const tmp = settingsFile + ".tmp";
  await fs.writeFile(tmp, JSON.stringify(next, null, 2) + "\n", "utf8");
  await fs.rename(tmp, settingsFile);
  current = next;
  applyRuntimeSettings(current);
  return getRuntimeSettings();
}
