import "dotenv/config";
import express from "express";
import multer from "multer";
import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import {
  inspectFile,
  readReference,
  readBook,
  sheetText,
} from "./documents.js";
import { clientDraftSchema } from "./ai.js";
import { askDocuments } from "./ask.js";
import { runPipeline, suggestHsProduct } from "./pipeline.js";
import { reviewHsDirectWithChatgpt } from "./hs-review-chatgpt.js";
import { aiConfig } from "./ai-config.js";
import {
  getRuntimeSettings,
  hsConversationOptions,
  hsDefaultConversationId,
  initRuntimeSettings,
  resolveHsConversationId,
  resolveHsConversationUrl,
  getHsReviewConversationId,
  saveRuntimeSettings,
} from "./settings.js";
import { exportWorkbook } from "./export.js";
import { compare } from "./compare.js";
import { validateDraft } from "../shared/model.js";
import { findHsMatches, loadHsKnowledge, rememberHs } from "./hs-knowledge.js";
import { enrichTariffItem } from "./hs-tariff.js";
import { getAllReferenceDocs, findDocById } from "./reference-docs.js";
import { buildHsReviewWord } from "./hs-review-word.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const app = express();
const csrf = crypto.randomBytes(32).toString("hex");
const files = new Map();
const dataDir = path.join(root, "data");
const conversationIdPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const hsReviewConversationUrl = (conversationId) => {
  const configured = String(
    process.env.HS_REVIEW_CHATGPT_CONVERSATION_URL ||
      "https://chatgpt.com/g/g-p-6ab40922a6988191a09ad3eca7435450-app-ai/c/6acc58a2-a93c-83ec-95f8-a8c19d9044e4",
  ).trim();
  return configured.replace(/\/c\/[0-9a-f-]{36}(?:\/|$)/i, `/c/${conversationId}`);
};
await fs.mkdir(dataDir, { recursive: true });
await initRuntimeSettings(root);
app.disable("x-powered-by");
app.use(express.json({ limit: "3mb" }));
const allowPublicTunnel = process.env.TOKHAI_ALLOW_PUBLIC_TUNNEL === "1";
const allowedTunnelHost = (hostname) =>
  allowPublicTunnel &&
  (/\.ngrok-free\.(app|dev)$/i.test(hostname) || /\.ngrok\.app$/i.test(hostname));
const sameRequestHost = (req) => {
  const origin = req.get("origin");
  if (!origin) return true;
  try {
    const url = new URL(origin);
    return ["http:", "https:"].includes(url.protocol) && url.host === req.get("host");
  } catch {
    return false;
  }
};
const authUsers = [
  {
    user: process.env.TOKHAI_ADMIN_USER || "admin",
    password: process.env.TOKHAI_ADMIN_PASSWORD || "",
    role: "admin",
  },
  {
    user: process.env.TOKHAI_LOGIN_USER || "bichngoc",
    password: process.env.TOKHAI_LOGIN_PASSWORD || "minhodepzai",
    role: "user",
  },
].filter((account, index, rows) =>
  account.user &&
  account.password &&
  rows.findIndex((candidate) => candidate.user === account.user) === index
);
const sessions = new Map();
const parseCookies = (header = "") =>
  Object.fromEntries(
    header
      .split(";")
      .map((part) => part.trim())
      .filter(Boolean)
      .map((part) => {
        const index = part.indexOf("=");
        if (index < 0) return [decodeURIComponent(part), ""];
        return [
          decodeURIComponent(part.slice(0, index)),
          decodeURIComponent(part.slice(index + 1)),
        ];
      }),
  );
const sessionCookie = (value, options = {}) => {
  const parts = [
    `tokhai_session=${encodeURIComponent(value)}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
  ];
  if (options.maxAge) parts.push(`Max-Age=${options.maxAge}`);
  if (options.clear) parts.push("Max-Age=0");
  return parts.join("; ");
};
const requireAdmin = (req, res, next) => {
  if (req.authUser?.role === "admin") return next();
  return res.status(403).json({ error: "Bạn không có quyền." });
};
app.use((req, res, next) => {
  if (
    !["127.0.0.1", "localhost", "[::1]"].includes(req.hostname) &&
    !allowedTunnelHost(req.hostname)
  )
    return res.status(403).json({ error: "Chỉ cho phép truy cập local." });
  res.set({
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
    "Cache-Control": "no-store",
    "Content-Security-Policy":
      "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; connect-src 'self'; frame-src 'self' blob:; object-src 'self'; base-uri 'self'; frame-ancestors 'self'",
  });
  const cookies = parseCookies(req.get("cookie") || "");
  const session =
    cookies.tokhai_session && sessions.get(cookies.tokhai_session);
  req.authUser = session || null;
  const publicAuthApi =
    req.path === "/api/login" ||
    req.path === "/api/logout" ||
    req.path === "/api/session";
  if (req.path.startsWith("/api/") && !publicAuthApi && !req.authUser)
    return res
      .status(401)
      .json({ error: "Bạn cần đăng nhập để dùng ứng dụng." });
  if (
    !["GET", "HEAD"].includes(req.method) &&
    !publicAuthApi &&
    (req.get("x-local-token") !== csrf || !sameRequestHost(req))
  )
    return res
      .status(403)
      .json({ error: "Phiên local không hợp lệ. Tải lại trang." });
  next();
});
const uploader = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 12 * 1024 * 1024, files: 12 },
  fileFilter(req, file, cb) {
    cb(null, /\.(pdf|xlsx?|png|jpe?g|webp)$/i.test(file.originalname));
  },
});
const publicFile = (f) => inspectFile(f);
const localPath = (value) => {
  const text = String(value || "").trim();
  if (!text) return "";
  return path.isAbsolute(text) ? text : path.join(root, text);
};
async function register(buffer, name) {
  if (
    files.size >= 60 ||
    [...files.values()].reduce((s, f) => s + f.buffer.length, 0) +
      buffer.length >
      80 * 1024 * 1024
  )
    throw Object.assign(
      new Error(
        "Đã đạt giới hạn 80 MB / 60 tệp của phiên. Khởi động lại ứng dụng để xóa bộ nhớ tệp.",
      ),
      { status: 400 },
    );
  const f = { id: crypto.randomUUID(), name: path.basename(name), buffer };
  const info = publicFile(f);
  files.set(f.id, f);
  return info;
}
app.get("/api/session", (req, res) => {
  res.json({
    authenticated: !!req.authUser,
    user: req.authUser?.user || "",
    role: req.authUser?.role || "",
    canManageSettings: req.authUser?.role === "admin",
  });
});
app.post("/api/login", (req, res) => {
  const username = String(req.body?.username || "").trim();
  const password = String(req.body?.password || "");
  const account = authUsers.find(
    (candidate) => candidate.user === username && candidate.password === password,
  );
  if (!account)
    return res.status(401).json({ error: "Sai tài khoản hoặc mật khẩu." });
  const sessionId = crypto.randomBytes(32).toString("hex");
  sessions.set(sessionId, {
    user: account.user,
    role: account.role,
    createdAt: Date.now(),
  });
  res.setHeader(
    "Set-Cookie",
    sessionCookie(sessionId, { maxAge: 60 * 60 * 24 * 7 }),
  );
  res.json({
    authenticated: true,
    user: account.user,
    role: account.role,
    canManageSettings: account.role === "admin",
  });
});
app.post("/api/logout", (req, res) => {
  const cookies = parseCookies(req.get("cookie") || "");
  if (cookies.tokhai_session) sessions.delete(cookies.tokhai_session);
  res.setHeader("Set-Cookie", sessionCookie("", { clear: true }));
  res.json({ authenticated: false });
});
app.get("/api/config", (req, res) => {
  const hsAi = aiConfig("hs");
  const askAi = aiConfig("ask");
  const hsReviewConversationId = getHsReviewConversationId();
  res.json({
    csrf,
    ...hsAi,
    hsAi,
    askAi,
    hsConversations: hsConversationOptions(),
    hsDefaultConversationId: hsDefaultConversationId(),
    hsReviewConversationConfigured: Boolean(hsReviewConversationId),
    hsReviewConversationId,
  });
});

app.get("/api/settings", requireAdmin, (req, res) => {
  res.json({
    settings: getRuntimeSettings(),
    hsConversations: hsConversationOptions(),
    hsDefaultConversationId: hsDefaultConversationId(),
    chatgptLoginUrl: String(process.env.AI_COMPAT_BASE_URL || "http://localhost:3000/v1")
      .replace(/\/v1\/?$/i, "")
      .replace(/\/$/, "") + "/login",
  });
});
app.post("/api/settings", requireAdmin, async (req, res) => {
  if (!req.body || typeof req.body !== "object")
    return res.status(400).json({ error: "Thiếu cấu hình cần lưu." });
  const settings = await saveRuntimeSettings(req.body.settings || req.body);
  const hsAi = aiConfig("hs");
  const askAi = aiConfig("ask");
  res.json({
    settings,
    hsAi,
    askAi,
    hsConversations: hsConversationOptions(),
    hsDefaultConversationId: hsDefaultConversationId(),
    chatgptLoginUrl: String(process.env.AI_COMPAT_BASE_URL || "http://localhost:3000/v1")
      .replace(/\/v1\/?$/i, "")
      .replace(/\/$/, "") + "/login",
  });
});
app.post("/api/sample", async (req, res) => {
  const dir = localPath(process.env.SAMPLE_DIR);
  if (!dir)
    throw Object.assign(new Error("Chưa cấu hình SAMPLE_DIR trong .env."), {
      status: 400,
    });
  const names = (await fs.readdir(dir)).filter((n) =>
    /\.(pdf|xlsx?|jpe?g|png|webp)$/i.test(n) && !/tokhai/i.test(n),
  );
  const result = [];
  for (const name of names) {
    const existing = [...files.values()].find(
      (f) => f.samplePath === path.join(dir, name),
    );
    if (existing) {
      result.push(publicFile(existing));
      continue;
    }
    const info = await register(await fs.readFile(path.join(dir, name)), name);
    files.get(info.id).samplePath = path.join(dir, name);
    result.push(info);
  }
  res.json({ files: result });
});
app.post("/api/upload", uploader.array("files"), async (req, res) => {
  if (!req.files?.length)
    throw Object.assign(new Error("Chọn PDF, Excel hoặc ảnh JPG/PNG/WebP."), {
      status: 400,
    });
  const result = [];
  for (const f of req.files) {
    const decoded = Buffer.from(f.originalname, "latin1").toString("utf8");
    result.push(
      await register(
        f.buffer,
        decoded.includes("\uFFFD") ? f.originalname : decoded,
      ),
    );
  }
  res.json({ files: result });
});
app.get("/api/files/:id", (req, res) => {
  const f = files.get(req.params.id);
  if (!f) return res.sendStatus(404);
  if (/\.xlsx?$/i.test(f.name)) {
    const book = readBook(f.buffer);
    const sheet = req.query.sheet || book.SheetNames[0];
    return res.json({ text: sheetText(book, [sheet]) });
  }
  const ext = path.extname(f.name).toLowerCase();
  res
    .type(
      ext === ".pdf"
        ? "application/pdf"
        : ext === ".png"
          ? "image/png"
          : ext === ".webp"
            ? "image/webp"
            : "image/jpeg",
    )
    .send(f.buffer);
});
function getInput(body) {
  if (
    !["export", "import"].includes(body.type) ||
    !["sea-fcl", "sea-lcl", "air"].includes(body.transport)
  )
    throw Object.assign(new Error("Loại tờ khai hoặc vận tải không hợp lệ."), {
      status: 400,
    });
  if (
    !Array.isArray(body.files) ||
    !body.files.length ||
    body.files.length > 12
  )
    throw Object.assign(new Error("Chọn từ 1 đến 12 chứng từ đầu vào."), {
      status: 400,
    });
  const seen = new Set();
  return body.files
    .filter((f) => f.role !== "reference" && f.role !== "ignore")
    .map((selection) => {
      const f = files.get(selection.id);
      if (!f || seen.has(f.id))
        throw Object.assign(
          new Error("Tệp không tồn tại hoặc bị chọn trùng. Nạp lại chứng từ."),
          { status: 400 },
        );
      seen.add(f.id);
      if (f.id === body.referenceId || /tokhai/i.test(f.name))
        throw Object.assign(
          new Error(
            "Tờ khai hoàn thiện chỉ được dùng để đối chiếu, không dùng làm đầu vào AI.",
          ),
          { status: 400 },
        );
      if (
        !["invoice", "booking", "container", "seal", "other"].includes(
          selection.role,
        )
      )
        throw Object.assign(new Error("Vai trò chứng từ không hợp lệ."), {
          status: 400,
        });
      if (/\.xlsx?$/i.test(f.name)) {
        const book = readBook(f.buffer);
        if (
          !Array.isArray(selection.sheets) ||
          !selection.sheets.length ||
          selection.sheets.some((s) => typeof s !== "string" || !book.Sheets[s])
        )
          throw Object.assign(new Error(`Chọn sheet đầu vào cho ${f.name}.`), {
            status: 400,
          });
        if (book.Sheets.TKX || book.Sheets.TKN)
          throw Object.assign(
            new Error(
              "Workbook tờ khai Hải quan không được dùng làm nguồn trích xuất.",
            ),
            { status: 400 },
          );
      }
      return { ...f, role: selection.role, sheets: selection.sheets };
    });
}
let extractBusy = false;
let askBusy = false;
let hsActive = 0;
const hsConversationBusy = new Set();
const HS_MAX_CONCURRENT = Math.max(
  1,
  Math.min(8, Number(process.env.HS_MAX_CONCURRENT || 4) || 4),
);
const extractProgress = new Map();
app.get("/api/extract-progress/:id", (req, res) => {
  res.json(extractProgress.get(req.params.id) || { stage: "unknown", message: "Đang chờ trạng thái xử lý..." });
});
app.post("/api/extract", async (req, res) => {
  const input = getInput(req.body);
  if (!input.length)
    throw Object.assign(new Error("Chưa chọn chứng từ đầu vào."), {
      status: 400,
    });
  if (!["local", "auto", "ai"].includes(req.body.mode))
    throw Object.assign(new Error("Chế độ đọc không hợp lệ."), { status: 400 });
  if (extractBusy)
    throw Object.assign(
      new Error("Đang xử lý một bộ chứng từ. Chờ hoàn tất trước khi đọc bộ tiếp theo."),
      { status: 409 },
    );
  extractBusy = true;
  const progressId = typeof req.body.progressId === "string" ? req.body.progressId : "";
  const updateProgress = (event) => {
    if (!progressId) return;
    const current = extractProgress.get(progressId) || {};
    extractProgress.set(progressId, {
      ...current,
      ...event,
      updatedAt: new Date().toISOString(),
    });
  };
  updateProgress({ stage: "started", message: "Đang đọc chứng từ..." });
  const controller = new AbortController();
  res.on("close", () => {
    if (!res.writableEnded) controller.abort();
  });
  try {
    res.json(await runPipeline(input, req.body.type, req.body.transport, {
      mode: req.body.mode, signal: controller.signal, onProgress: updateProgress,
    }));
    updateProgress({ stage: "completed", message: "Đã hoàn tất xử lý AI." });
  } finally {
    extractBusy = false;
    if (progressId) setTimeout(() => extractProgress.delete(progressId), 10 * 60 * 1000).unref?.();
  }
});
app.post("/api/hs-suggest", async (req, res) => {
  const {
    description,
    detail = "",
    type = "import",
    progressId = "",
    conversationId: requestedConversationId = "",
    lookupMode = "project-direct",
  } = req.body;
  if (typeof description !== "string" || !description.trim() || description.trim().length > 2000 || !["import", "export"].includes(type))
    return res.status(400).json({ error: "Nhập tên sản phẩm từ 1 đến 2.000 ký tự và chọn loại xuất/nhập khẩu." });
  if (typeof detail !== "string" || detail.length > 4000)
    return res.status(400).json({ error: "Mô tả bổ sung tối đa 4.000 ký tự." });
  if (typeof progressId !== "string" || progressId.length > 100)
    return res.status(400).json({ error: "Mã tiến độ không hợp lệ." });
  if (!["hybrid", "project-direct"].includes(lookupMode))
    return res.status(400).json({ error: "Cách tra cứu HS không hợp lệ." });
  const conversationId = resolveHsConversationId(requestedConversationId);
  const conversationUrl = resolveHsConversationUrl(conversationId);
  if (lookupMode === "project-direct" && !conversationId)
    return res.status(400).json({ error: "Chế độ hỏi trực tiếp Project cần chọn một conversation AI trả phí." });
  const hsProvider = aiConfig("hs").provider;
  const usesChatgptConversation =
    Boolean(conversationId) &&
    (lookupMode === "project-direct" || ["compatible", "compatible-first"].includes(hsProvider));
  if (usesChatgptConversation && hsConversationBusy.has(conversationId))
    return res.status(409).json({
      error: "Conversation AI trả phí này đang được một tab Tra HS khác sử dụng. Chọn conversation khác hoặc chờ lượt hiện tại hoàn tất.",
    });
  if (hsActive >= HS_MAX_CONCURRENT)
    return res.status(429).json({
      error: `Đang có ${hsActive} lượt tra HS chạy song song. Tối đa ${HS_MAX_CONCURRENT} lượt; chờ một lượt hoàn tất rồi thử lại.`,
    });
  hsActive += 1;
  if (usesChatgptConversation) hsConversationBusy.add(conversationId);
  const controller = new AbortController();
  res.on("close", () => { if (!res.writableEnded) controller.abort(); });
  const onProgress = (event) => {
    if (!progressId) return;
    const current = extractProgress.get(progressId) || {};
    extractProgress.set(progressId, { ...current, ...event,
      message: event.message || (
        event.status === "project-direct-request-sent"
          ? "Đã gửi tên hàng và mô tả trực tiếp vào Project; đang chờ AI kiểm tra tài liệu nội bộ..."
          : event.status === "search-plan-skipped-local"
            ? "Local đã xác định đủ hướng phân loại; bỏ qua lượt lập kế hoạch AI và chuyển thẳng sang kiểm tra mã HS..."
            : ["started", "priority-gemini-request-sent"].includes(event.status)
              ? "Đã gửi yêu cầu kiểm tra mã HS; đang chờ AI trả lời..."
              : current.message || "Đang chờ AI trả lời..."
      ), updatedAt: new Date().toISOString() });
  };
  try {
    onProgress({ stage: "started", message: "Đang chuẩn bị dữ liệu để gợi ý mã HS và thuế..." });
    const result = await suggestHsProduct(description, type, {
      detail,
      signal: controller.signal,
      onProgress,
      conversationId,
      conversationUrl,
      lookupMode,
    });
    res.json(result);
    onProgress({ stage: "completed", message: result.processing.status === "succeeded" ? "Đã nhận kết quả gợi ý." : "AI chưa hoàn tất gợi ý." });
  } finally {
    hsActive = Math.max(0, hsActive - 1);
    if (usesChatgptConversation) hsConversationBusy.delete(conversationId);
    if (progressId) setTimeout(() => extractProgress.delete(progressId), 10 * 60 * 1000).unref?.();
  }
});
const normalizeHsReviewItems = (value) => {
  if (!Array.isArray(value) || !value.length || value.length > 20)
    throw Object.assign(new Error("Bảng kiểm tra HS cần từ 1 đến 20 dòng hàng."), { status: 400 });
  return value.map((item, index) => {
    const description = String(item?.description || "").trim();
    if (!description || description.length > 4000)
      throw Object.assign(new Error(`Dòng ${index + 1} cần tên hàng từ 1 đến 4.000 ký tự.`), { status: 400 });
    const currentHs = String(item?.currentHs || "").replace(/\D/g, "").slice(0, 8);
    if (currentHs && !/^\d{8}$/.test(currentHs))
      throw Object.assign(new Error(`Mã HS hiện tại ở dòng ${index + 1} phải có 8 chữ số.`), { status: 400 });
    return {
      line: String(item?.line || index + 1).trim().slice(0, 30),
      description,
      currentHs,
    };
  });
};

app.post("/api/hs-review", async (req, res) => {
  const items = normalizeHsReviewItems(req.body?.items);
  const type = req.body?.type === "export" ? "export" : "import";
  const conversationId = String(req.body?.conversationId || getHsReviewConversationId()).trim().toLowerCase();
  if (!conversationId)
    return res.status(503).json({ error: "Chưa cấu hình đoạn chat dùng cho bảng kiểm tra HS." });
  if (!conversationIdPattern.test(conversationId))
    return res.status(400).json({ error: "Conversation ID phải là UUID hợp lệ." });
  if (hsConversationBusy.has(conversationId))
    return res.status(409).json({
      error: "Đoạn chat kiểm tra HS đang xử lý một yêu cầu khác. Chờ lượt hiện tại hoàn tất rồi thử lại.",
    });
  hsConversationBusy.add(conversationId);
  const controller = new AbortController();
  res.on("close", () => { if (!res.writableEnded) controller.abort(); });
  try {
    const result = await reviewHsDirectWithChatgpt({
      items,
      type,
      conversationId,
      conversationUrl: hsReviewConversationUrl(conversationId),
      signal: controller.signal,
    });
    res.json({ ...result, generatedAt: new Date().toISOString() });
  } finally {
    hsConversationBusy.delete(conversationId);
  }
});

app.post("/api/hs-review/word", async (req, res) => {
  const inputRows = Array.isArray(req.body?.rows) ? req.body.rows : [];
  if (!inputRows.length || inputRows.length > 20)
    return res.status(400).json({ error: "Chưa có dữ liệu bảng kiểm tra HS để xuất Word." });
  const rows = inputRows.map((row, index) => ({
    line: String(row?.line || index + 1).trim().slice(0, 30),
    description: String(row?.description || "").trim().slice(0, 4000),
    currentHs: /^\d{8}$/.test(String(row?.currentHs || "")) ? String(row.currentHs) : "",
    proposedHs: /^\d{8}$/.test(String(row?.proposedHs || "")) ? String(row.proposedHs) : "",
    result: ["GIỮ MÃ", "ĐỔI MÃ", "ĐỀ XUẤT", "CHƯA CHỐT"].includes(String(row?.result || ""))
      ? String(row.result)
      : "CHƯA CHỐT",
    confidence: ["Cao", "Khá cao", "Trung bình", "Thấp"].includes(String(row?.confidence || ""))
      ? String(row.confidence)
      : "Trung bình",
    reason: String(row?.reason || "").trim().slice(0, 8000),
    sources: (Array.isArray(row?.sources) ? row.sources : []).slice(0, 10).map((source) => ({
      label: String(source?.label || source?.url || "Nguồn tham khảo").trim().slice(0, 240),
      url: /^https?:\/\//i.test(String(source?.url || "")) ? String(source.url).slice(0, 1800) : "",
    })),
  }));
  if (rows.some((row) => !row.description))
    return res.status(400).json({ error: "Bảng kiểm tra HS có dòng thiếu tên hàng." });
  const generatedAt = req.body?.generatedAt && !Number.isNaN(Date.parse(req.body.generatedAt))
    ? new Date(req.body.generatedAt)
    : new Date();
  const buffer = await buildHsReviewWord({
    rows,
    summary: String(req.body?.summary || "").trim().slice(0, 3000),
    generatedAt,
  });
  const filename = `Bang_kiem_tra_HS_${generatedAt.toISOString().slice(0, 10)}.docx`;
  res.set({
    "Content-Type": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    "Content-Length": String(buffer.length),
    "Content-Disposition": `attachment; filename="${filename}"; filename*=UTF-8''${encodeURIComponent(filename)}`,
  });
  res.send(buffer);
});
app.post("/api/ask", async (req, res) => {
  const { question } = req.body;
  if (typeof question !== "string" || !question.trim() || question.trim().length > 2000)
    return res.status(400).json({ error: "Nhập câu hỏi từ 1 đến 2.000 ký tự." });
  if (askBusy)
    return res.status(409).json({
      error: "Hỏi đáp đang xử lý một câu hỏi khác trên conversation AI trả phí dùng chung. Chờ lượt đó hoàn tất rồi hỏi tiếp.",
    });
  askBusy = true;
  const controller = new AbortController();
  res.on("close", () => { if (!res.writableEnded) controller.abort(); });
  try {
    res.json(await askDocuments(question, { signal: controller.signal }));
  } finally {
    askBusy = false;
  }
});
function ref(id) {
  if (!id) return null;
  const file = files.get(id);
  if (!file)
    throw Object.assign(new Error("Nạp lại tờ khai mẫu để đối chiếu."), {
      status: 400,
    });
  return readReference(file);
}
app.post("/api/compare", (req, res) => {
  const draft = clientDraftSchema.parse(req.body.draft);
  const reference = ref(req.body.referenceId);
  res.json({
    reference,
    rows: compare(draft, reference),
    issues: validateDraft(draft),
  });
});
app.post("/api/export", async (req, res) => {
  const draft = clientDraftSchema.parse(req.body.draft);
  const reference = ref(req.body.referenceId);
  const buffer = await exportWorkbook(draft, reference);
  res
    .set(
      "Content-Disposition",
      `attachment; filename="To_khai_nhap_${String(draft.header.invoiceNo || "moi").replace(/[^a-zA-Z0-9_-]/g, "_")}.xlsx"`,
    )
    .type("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")
    .send(Buffer.from(buffer));
});
app.get("/api/hs-knowledge", async (req, res) => {
  const entries = await loadHsKnowledge();
  const query = String(req.query.query || "").trim();
  res.json({
    entries: query
      ? findHsMatches({ description: query }, entries, 20)
      : entries.slice(0, 100),
  });
});
app.post("/api/hs-knowledge", async (req, res) => {
  const item = req.body?.item;
  if (!item || typeof item !== "object")
    throw Object.assign(new Error("Thiếu thông tin mặt hàng để lưu HS."), {
      status: 400,
    });
  const before = await loadHsKnowledge();
  const entry = await rememberHs(item, {
    source: req.body?.source,
    note: req.body?.note,
  });
  res.json({
    entry,
    duplicate: before.some((existing) => existing.id === entry.id),
  });
});
app.post("/api/tariff-item", async (req, res) => {
  const draft = clientDraftSchema.parse(req.body?.draft);
  const index = Number(req.body?.index);
  if (!Number.isInteger(index) || index < 0 || index >= draft.items.length)
    throw Object.assign(new Error("Dòng hàng không hợp lệ."), { status: 400 });
  res.json(await enrichTariffItem(draft, index));
});
app.get("/api/drafts", async (req, res) => {
  const names = (await fs.readdir(dataDir)).filter((n) =>
    /^draft-[a-f0-9-]+\.json$/.test(n),
  );
  const drafts = [];
  for (const name of names) {
    try {
      const saved = JSON.parse(
        await fs.readFile(path.join(dataDir, name), "utf8"),
      );
      drafts.push({
        id: saved.id,
        updatedAt: saved.updatedAt,
        invoiceNo: saved.draft.header.invoiceNo,
        type: saved.draft.type,
      });
    } catch {
      /* Skip an externally damaged draft without blocking the list. */
    }
  }
  res.json({
    drafts: drafts.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
  });
});
app.get("/api/drafts/:id", async (req, res) => {
  if (!/^[a-f0-9-]{36}$/.test(req.params.id)) return res.sendStatus(400);
  res
    .type("json")
    .send(
      await fs.readFile(
        path.join(dataDir, `draft-${req.params.id}.json`),
        "utf8",
      ),
    );
});
app.post("/api/drafts", async (req, res) => {
  const draft = clientDraftSchema.parse(req.body.draft);
  const id = crypto.randomUUID();
  const saved = { id, updatedAt: new Date().toISOString(), draft };
  const target = path.join(dataDir, `draft-${id}.json`);
  const temp = target + ".tmp";
  await fs.writeFile(temp, JSON.stringify(saved, null, 2), "utf8");
  await fs.rename(temp, target);
  res.json(saved);
});
app.get("/api/reference-docs", (req, res) => {
  const docs = getAllReferenceDocs();
  res.json({ docs });
});
app.get("/api/reference-docs/download", async (req, res) => {
  const id = String(req.query.id || "");
  const doc = findDocById(id);
  if (!doc || !doc.fullPath) return res.status(404).json({ error: "Không tìm thấy tài liệu." });
  try {
    await fs.access(doc.fullPath);
  } catch {
    return res.status(404).json({ error: "Tệp tài liệu không tồn tại trên máy." });
  }
  const filename = doc.name;
  res.download(doc.fullPath, filename);
});
app.get("/api/reference-docs/view", async (req, res) => {
  const id = String(req.query.id || "");
  const doc = findDocById(id);
  if (!doc || !doc.fullPath) return res.status(404).json({ error: "Không tìm thấy tài liệu." });
  try {
    await fs.access(doc.fullPath);
  } catch {
    return res.status(404).json({ error: "Tệp tài liệu không tồn tại trên máy." });
  }
  const ext = path.extname(doc.fullPath).toLowerCase();
  if (ext === ".pdf") {
    res.set({
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="${encodeURIComponent(doc.name)}"`,
    });
    return res.sendFile(path.resolve(doc.fullPath));
  } else if (ext === ".md" || ext === ".json") {
    const text = await fs.readFile(doc.fullPath, "utf8");
    res.type(ext === ".json" ? "application/json" : "text/plain; charset=utf-8").send(text);
  } else if (ext === ".xlsx" || ext === ".xls") {
    const buffer = await fs.readFile(doc.fullPath);
    const book = readBook(buffer);
    const sheet = req.query.sheet || book.SheetNames[0];
    res.json({
      name: doc.name,
      sheets: book.SheetNames.map((s) => ({ name: s })),
      selectedSheet: sheet,
      text: sheetText(book, [sheet]),
    });
  } else {
    res.sendFile(path.resolve(doc.fullPath));
  }
});
app.use("/api", (req, res) =>
  res.status(404).json({ error: "Không tìm thấy API." }),
);
app.use(
  express.static(path.join(root, "dist"), {
    dotfiles: "deny",
    index: "index.html",
  }),
);
app.use((req, res, next) => {
  if (req.method !== "GET" || !req.accepts("html")) return next();
  res.sendFile(path.join(root, "dist", "index.html"));
});
app.use((error, req, res, next) => {
  if (res.headersSent) return next(error);
  const status =
    error.name === "ZodError"
      ? 400
      : error instanceof multer.MulterError
        ? 400
        : error.status >= 400 && error.status < 600
          ? error.status
          : 500;
  const messages = {
    401: "API key không hợp lệ hoặc đã bị thu hồi. Cập nhật .env rồi khởi động lại.",
    429: "AI từ chối vì hạn mức hoặc tốc độ gọi. Kiểm tra billing API; bạn vẫn có thể dùng Đọc local.",
    403: "Không có quyền truy cập model hoặc API.",
    502: "Không kết nối được nhà cung cấp AI.",
  };
  const safe =
    status === 500
      ? "Không xử lý được yêu cầu. Kiểm tra cấu trúc chứng từ hoặc thử lại."
      : error.name === "ZodError"
        ? "Dữ liệu tờ khai không đúng cấu trúc. Kiểm tra các trường số và dòng hàng."
        : error.message;
  console.error(
    `Yêu cầu thất bại (${status}, ${error.code || error.name || "Error"}).`,
  );
  const quotaError = [
    "credit_balance_exhausted",
    "insufficient_quota",
  ].includes(error.code);
  res.status(status).json({
    error: quotaError
      ? "Tài khoản API đã hết số dư / hạn mức (credit_balance_exhausted). Nạp số dư trong trang quản lý AI API để dùng AI. Đọc local vẫn hoạt động."
      : messages[status] || safe,
  });
});
let port = Number(process.env.PORT) || 4173;
function listen() {
  const server = app.listen(port, "127.0.0.1", async () => {
    await fs.writeFile(
      path.join(dataDir, "runtime.json"),
      JSON.stringify({ port, pid: process.pid }),
    );
    console.log(`Tờ khai local đang chạy tại http://127.0.0.1:${port}`);
  });
  server.on("error", (error) => {
    if (error.code === "EADDRINUSE" && port < 4200) {
      port++;
      listen();
    } else {
      console.error("Không khởi động được máy chủ local.");
      process.exit(1);
    }
  });
}
listen();
