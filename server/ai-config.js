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

export function aiConfig() {
  const provider = process.env.AI_PROVIDER || "gemini";
  if (!["gemini", "openai", "compatible", "priority"].includes(provider))
    throw new Error("Nhà cung cấp AI không hợp lệ.");
  const keyCount =
    provider === "gemini" || provider === "priority"
      ? geminiKeys().length
      : provider === "compatible"
        ? process.env.AI_COMPAT_BASE_URL
          ? 1
          : 0
        : envList("OPENAI_API_KEYS")
            .concat(process.env.OPENAI_API_KEY || [])
            .filter(Boolean).length;
  return {
    provider,
    providerLabel:
      provider === "gemini"
        ? "Google Gemini"
        : provider === "priority"
          ? "Gemini ưu tiên, AI local dự phòng"
        : provider === "compatible"
          ? "AI endpoint local"
          : "OpenAI",
    model:
      provider === "gemini" || provider === "priority"
        ? process.env.GEMINI_MODEL || "gemini-3.6-flash"
        : provider === "compatible"
          ? process.env.AI_COMPAT_MODEL || "local-chat"
          : process.env.OPENAI_MODEL || "gpt-4.1-mini",
    aiConfigured: keyCount > 0,
    keyCount,
  };
}
