import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const settingsFile = path.join(root, "data", "app-settings.json");
const MAX_TEXT = 5000;
const VALID_ASK_PROVIDERS = new Set(["compatible-first", "compatible", "gemini"]);
const VALID_HS_PROVIDERS = new Set(["priority", "gemini", "compatible"]);
const VALID_AUTH = new Set(["basic", "bearer"]);
const VALID_THINKING = new Set(["instant", "medium", "high"]);

const clean = (value, max = MAX_TEXT) => String(value ?? "").trim().slice(0, max);
const int = (value, fallback, min, max) => {
  const parsed = Number.parseInt(String(value ?? ""), 10);
  return Number.isFinite(parsed) ? Math.max(min, Math.min(max, parsed)) : fallback;
};

export function normalizeConversationId(value) {
  const text = clean(value, 500);
  if (!text) return "";
  const urlMatch = text.match(/\/c\/([0-9a-f-]{16,})/i);
  const candidate = urlMatch?.[1] || text;
  return /^[0-9a-f-]{16,}$/i.test(candidate) ? candidate : "";
}

const defaultSettings = () => ({
  askProvider: clean(process.env.ASK_AI_PROVIDER || "compatible-first", 40),
  chatgptConversationId: normalizeConversationId(
    process.env.ASK_CHATGPT_CONVERSATION_ID ||
      "6ab1f284-555c-83ec-9195-f119b7a17209",
  ),
  compatibleBaseUrl: clean(process.env.AI_COMPAT_BASE_URL || "http://localhost:3000/v1", 500),
  compatibleAuth: clean(process.env.AI_COMPAT_AUTH || "basic", 20),
  compatibleUsername: clean(process.env.AI_COMPAT_USERNAME || "api", 200),
  compatibleApiKey: clean(process.env.AI_COMPAT_API_KEY || "", 2000),
  compatibleModel: clean(process.env.AI_COMPAT_MODEL || "local-chat", 200),
  compatibleThinkingMode: clean(process.env.AI_COMPAT_THINKING_MODE || "instant", 40),
  hsProvider: clean(process.env.HS_AI_PROVIDER || "priority", 40),
  geminiKeys: [
    clean(process.env.GEMINI_API_KEYS || "", 12000),
    clean(process.env.GEMINI_API_KEY || "", 4000),
  ].filter(Boolean).join("\n"),
  geminiModel: clean(process.env.GEMINI_MODEL || "gemini-3.6-flash", 200),
  hsMaxConcurrent: int(process.env.HS_MAX_CONCURRENT, 4, 1, 8),
  geminiKeyTimeoutMs: int(process.env.AI_PRIORITY_GEMINI_KEY_TIMEOUT_MS, 18000, 3000, 120000),
  geminiTotalTimeoutMs: int(process.env.AI_PRIORITY_GEMINI_TOTAL_TIMEOUT_MS, 55000, 5000, 300000),
});

let current = defaultSettings();

function normalizeSettings(input = {}, base = current) {
  const next = {
    askProvider: VALID_ASK_PROVIDERS.has(input.askProvider)
      ? input.askProvider
      : base.askProvider,
    chatgptConversationId:
      input.chatgptConversationId === undefined
        ? base.chatgptConversationId
        : normalizeConversationId(input.chatgptConversationId),
    compatibleBaseUrl: clean(
      input.compatibleBaseUrl === undefined ? base.compatibleBaseUrl : input.compatibleBaseUrl,
      500,
    ),
    compatibleAuth: VALID_AUTH.has(input.compatibleAuth)
      ? input.compatibleAuth
      : base.compatibleAuth,
    compatibleUsername: clean(
      input.compatibleUsername === undefined ? base.compatibleUsername : input.compatibleUsername,
      200,
    ),
    compatibleApiKey: clean(
      input.compatibleApiKey === undefined ? base.compatibleApiKey : input.compatibleApiKey,
      2000,
    ),
    compatibleModel: clean(
      input.compatibleModel === undefined ? base.compatibleModel : input.compatibleModel,
      200,
    ),
    compatibleThinkingMode: VALID_THINKING.has(input.compatibleThinkingMode)
      ? input.compatibleThinkingMode
      : base.compatibleThinkingMode,
    hsProvider: VALID_HS_PROVIDERS.has(input.hsProvider)
      ? input.hsProvider
      : base.hsProvider,
    geminiKeys: clean(
      input.geminiKeys === undefined ? base.geminiKeys : input.geminiKeys,
      12000,
    ),
    geminiModel: clean(
      input.geminiModel === undefined ? base.geminiModel : input.geminiModel,
      200,
    ),
    hsMaxConcurrent: int(
      input.hsMaxConcurrent === undefined ? base.hsMaxConcurrent : input.hsMaxConcurrent,
      base.hsMaxConcurrent,
      1,
      8,
    ),
    geminiKeyTimeoutMs: int(
      input.geminiKeyTimeoutMs === undefined ? base.geminiKeyTimeoutMs : input.geminiKeyTimeoutMs,
      base.geminiKeyTimeoutMs,
      3000,
      120000,
    ),
    geminiTotalTimeoutMs: int(
      input.geminiTotalTimeoutMs === undefined ? base.geminiTotalTimeoutMs : input.geminiTotalTimeoutMs,
      base.geminiTotalTimeoutMs,
      5000,
      300000,
    ),
  };

  if (next.chatgptConversationId === "" && clean(input.chatgptConversationId)) {
    throw Object.assign(
      new Error("Conversation ID/URL chat không hợp lệ. Hãy dán URL chat có /c/<id> hoặc ID conversation."),
      { status: 400 },
    );
  }
  if (!/^https?:\/\//i.test(next.compatibleBaseUrl)) {
    throw Object.assign(new Error("Gateway URL phải bắt đầu bằng http:// hoặc https://."), { status: 400 });
  }
  if (!next.compatibleModel) {
    throw Object.assign(new Error("Thiếu model cho AI trả phí."), { status: 400 });
  }
  if (!next.geminiModel) {
    throw Object.assign(new Error("Thiếu Gemini model."), { status: 400 });
  }
  return next;
}

function applyToEnv(settings) {
  process.env.ASK_AI_PROVIDER = settings.askProvider;
  process.env.ASK_CHATGPT_CONVERSATION_ID = settings.chatgptConversationId;
  process.env.AI_COMPAT_BASE_URL = settings.compatibleBaseUrl;
  process.env.AI_COMPAT_AUTH = settings.compatibleAuth;
  process.env.AI_COMPAT_USERNAME = settings.compatibleUsername;
  process.env.AI_COMPAT_API_KEY = settings.compatibleApiKey;
  process.env.AI_COMPAT_MODEL = settings.compatibleModel;
  process.env.AI_COMPAT_THINKING_MODE = settings.compatibleThinkingMode;
  process.env.HS_AI_PROVIDER = settings.hsProvider;
  process.env.GEMINI_API_KEYS = settings.geminiKeys;
  process.env.GEMINI_API_KEY = "";
  process.env.GEMINI_MODEL = settings.geminiModel;
  process.env.HS_MAX_CONCURRENT = String(settings.hsMaxConcurrent);
  process.env.AI_PRIORITY_GEMINI_KEY_TIMEOUT_MS = String(settings.geminiKeyTimeoutMs);
  process.env.AI_PRIORITY_GEMINI_TOTAL_TIMEOUT_MS = String(settings.geminiTotalTimeoutMs);
}

export async function loadAppSettings() {
  await fs.mkdir(path.dirname(settingsFile), { recursive: true });
  try {
    const saved = JSON.parse(await fs.readFile(settingsFile, "utf8"));
    current = normalizeSettings(saved, defaultSettings());
  } catch (error) {
    if (error?.code !== "ENOENT" && !(error instanceof SyntaxError)) throw error;
    current = defaultSettings();
  }
  applyToEnv(current);
  return { ...current };
}

export function getAppSettings() {
  return { ...current };
}

export async function updateAppSettings(input) {
  current = normalizeSettings(input, current);
  applyToEnv(current);
  const temp = settingsFile + ".tmp";
  await fs.writeFile(temp, JSON.stringify(current, null, 2) + "\n", "utf8");
  await fs.rename(temp, settingsFile);
  return { ...current };
}

export function currentConversationId() {
  return normalizeConversationId(process.env.ASK_CHATGPT_CONVERSATION_ID || current.chatgptConversationId);
}

export function currentHsMaxConcurrent() {
  return int(process.env.HS_MAX_CONCURRENT, current.hsMaxConcurrent || 4, 1, 8);
}

export function gatewayLoginUrl() {
  const raw = clean(process.env.AI_COMPAT_BASE_URL || current.compatibleBaseUrl, 500);
  try {
    const url = new URL(raw);
    url.pathname = "/login";
    url.search = "";
    url.hash = "";
    return url.toString();
  } catch {
    return "http://localhost:3000/login";
  }
}
