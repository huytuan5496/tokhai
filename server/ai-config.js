export function envList(name) {
  return String(process.env[name] || "")
    .split(/[\n,;]+/)
    .map((value) => value.trim())
    .filter(Boolean);
}

export function geminiKeys() {
  return [...envList("GEMINI_API_KEYS"), ...envList("GEMINI_API_KEY")]
    .map((value) => String(value || "").trim())
    .filter(Boolean);
}

const VALID_PROVIDERS = new Set([
  "gemini",
  "openai",
  "compatible",
  "priority",
  "compatible-first",
]);

export function aiConfig(scope = "hs") {
  const isAsk = scope === "ask";
  // Hỏi đáp: ưu tiên ChatGPT gateway (compatible), Gemini dự phòng.
  // HS/pipeline: ưu tiên Gemini, AI local/ChatGPT gateway dự phòng.
  const provider = isAsk
    ? process.env.ASK_AI_PROVIDER || "compatible-first"
    : process.env.HS_AI_PROVIDER || process.env.AI_PROVIDER || "priority";

  if (!VALID_PROVIDERS.has(provider))
    throw new Error(
      isAsk
        ? "Nhà cung cấp AI cho Hỏi đáp không hợp lệ."
        : "Nhà cung cấp AI cho HS không hợp lệ.",
    );

  const geminiCount = geminiKeys().length;
  const compatibleCount = process.env.AI_COMPAT_BASE_URL ? 1 : 0;
  const openaiCount = envList("OPENAI_API_KEYS")
    .concat(process.env.OPENAI_API_KEY || [])
    .filter(Boolean).length;

  const keyCount =
    provider === "gemini"
      ? geminiCount
      : provider === "priority"
        ? geminiCount + compatibleCount
        : provider === "compatible"
          ? compatibleCount
          : provider === "compatible-first"
            ? compatibleCount + geminiCount
            : openaiCount;

  return {
    scope: isAsk ? "ask" : "hs",
    provider,
    providerLabel:
      provider === "gemini"
        ? "AI free"
        : provider === "priority"
          ? "AI free ưu tiên, AI trả phí dự phòng"
          : provider === "compatible-first"
            ? "AI trả phí ưu tiên, AI free dự phòng"
            : provider === "compatible"
              ? "AI trả phí"
              : "AI API",
    model:
      provider === "gemini" || provider === "priority"
        ? process.env.GEMINI_MODEL || "gemini-3.6-flash"
        : provider === "compatible" || provider === "compatible-first"
          ? process.env.AI_COMPAT_MODEL || "local-chat"
          : process.env.OPENAI_MODEL || "gpt-4.1-mini",
    fallbackModel:
      provider === "compatible-first"
        ? process.env.GEMINI_MODEL || "gemini-3.6-flash"
        : provider === "priority"
          ? process.env.AI_COMPAT_MODEL || "local-chat"
          : null,
    aiConfigured: keyCount > 0,
    keyCount,
  };
}
